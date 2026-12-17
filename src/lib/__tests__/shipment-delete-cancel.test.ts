import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  CANCELLED_SHIPMENT_ERROR,
  evaluateShipmentDeleteEligibility,
  isShipmentCancelled,
} from "../shipments/cancelled-guard";
import {
  adminCancelShipmentAction,
  adminDeleteShipmentAction,
} from "../shipments/lifecycle-actions";
import {
  getCustomerShipmentBucket,
  summarizeCustomerShipments,
} from "../shipments/customer-summary";
import type { UserRole } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeMockAdminDb(options: {
  shipment?: {
    id: string;
    reference_number: string;
    status: string;
    company_id: string | null;
    customer_id: string | null;
  } | null;
  counts?: {
    documents?: number;
    completedStages?: number;
    pricing?: number;
    obligations?: number;
    transactions?: number;
  };
  actorProfile?: { full_name: string | null; email: string | null } | null;
}) {
  const deletedTables: string[] = [];
  const insertedAudits: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const updatedShipments: Array<Record<string, unknown>> = [];

  const adminClient = {
    from(table: string) {
      return {
        select(_cols: string, opts?: { count?: string; head?: boolean }) {
          const filters: Record<string, unknown> = {};
          const builder = {
            eq(col: string, val: unknown) {
              filters[col] = val;
              return builder;
            },
            maybeSingle() {
              if (table === "shipments") {
                return Promise.resolve({ data: options.shipment ?? null, error: null });
              }
              if (table === "profiles") {
                return Promise.resolve({ data: options.actorProfile ?? null, error: null });
              }
              return Promise.resolve({ data: null, error: null });
            },
            then(resolve: (value: { count: number; error: null }) => void) {
              let count = 0;
              if (opts?.head) {
                if (table === "documents") count = options.counts?.documents ?? 0;
                if (table === "shipment_customs_stages") {
                  count = options.counts?.completedStages ?? 0;
                }
                if (table === "shipment_pricing") count = options.counts?.pricing ?? 0;
                if (table === "shipment_customs_obligations") {
                  count = options.counts?.obligations ?? 0;
                }
                if (table === "shipment_financial_transactions") {
                  count = options.counts?.transactions ?? 0;
                }
              }
              resolve({ count, error: null });
            },
          };
          return builder;
        },
        delete() {
          return {
            eq() {
              deletedTables.push(table);
              return Promise.resolve({ error: null });
            },
          };
        },
        update(payload: Record<string, unknown>) {
          return {
            eq() {
              if (table === "shipments") {
                updatedShipments.push(payload);
              }
              return Promise.resolve({ error: null });
            },
          };
        },
        insert(payload: Record<string, unknown>) {
          insertedAudits.push({ table, payload });
          return Promise.resolve({ error: null });
        },
      };
    },
  };

  return { adminClient, deletedTables, insertedAudits, updatedShipments };
}

describe("Shipment Delete and Cancel", () => {
  describe("Section 1: Strict Delete Eligibility & Server Action", () => {
    it("allows deletion only when status is draft and all dependency counts are 0", () => {
      const ok = evaluateShipmentDeleteEligibility({
        status: "draft",
        documentsCount: 0,
        completedStagesCount: 0,
        pricingCount: 0,
        obligationsCount: 0,
        transactionsCount: 0,
      });
      assert.equal(ok.eligible, true);
      assert.deepEqual(ok.blockers, []);
    });

    it("rejects non-draft status, documents, completed stages, and pricing/ledger rows with clear Arabic blockers", () => {
      const bad = evaluateShipmentDeleteEligibility({
        status: "awaiting_pricing",
        documentsCount: 2,
        completedStagesCount: 1,
        pricingCount: 1,
        obligationsCount: 1,
        transactionsCount: 1,
      });
      assert.equal(bad.eligible, false);
      assert.equal(bad.blockers.length, 4);
      assert.match(bad.errorMessage || "", /ليست مسودة/);
      assert.match(bad.errorMessage || "", /مستندات/);
      assert.match(bad.errorMessage || "", /مراحل مكتملة/);
      assert.match(bad.errorMessage || "", /سجلات مالية/);
    });

    it("blocks non-admin roles from calling adminDeleteShipmentAction", async () => {
      const fd = new FormData();
      fd.set("shipment_id", "s1");
      fd.set("confirm_reference", "OUT-2026-000099");
      fd.set("reason", "خطأ إنشاء");

      const res = await adminDeleteShipmentAction(fd, {
        requireRole: async () => ({
          id: "u1",
          email: "staff@example.com",
          fullName: "Staff",
          phone: null,
          role: "data_entry" as UserRole,
          companyId: null,
          isActive: true,
        }),
      });
      assert.equal(res.success, false);
      assert.match(res.error || "", /مدير النظام/);
    });

    it("requires exact reference confirmation and >= 3 char reason before deleting", async () => {
      const db = makeMockAdminDb({
        shipment: {
          id: "s-draft",
          reference_number: "OUT-2026-000099",
          status: "draft",
          company_id: "comp-1",
          customer_id: "cust-1",
        },
        counts: {},
      });

      const badRefFd = new FormData();
      badRefFd.set("shipment_id", "s-draft");
      badRefFd.set("confirm_reference", "WRONG");
      badRefFd.set("reason", "إنشاء بالخطأ");

      const badRefRes = await adminDeleteShipmentAction(badRefFd, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@example.com",
          fullName: "Admin",
          phone: null,
          role: "admin",
          companyId: null,
          isActive: true,
        }),
        createAdminClient: () => db.adminClient,
      });
      assert.equal(badRefRes.success, false);
      assert.match(badRefRes.error || "", /الرقم المرجعي/);
      assert.equal(db.deletedTables.length, 0);

      const shortReasonFd = new FormData();
      shortReasonFd.set("shipment_id", "s-draft");
      shortReasonFd.set("confirm_reference", "OUT-2026-000099");
      shortReasonFd.set("reason", "ab");

      const shortReasonRes = await adminDeleteShipmentAction(shortReasonFd, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@example.com",
          fullName: "Admin",
          phone: null,
          role: "admin",
          companyId: null,
          isActive: true,
        }),
        createAdminClient: () => db.adminClient,
      });
      assert.equal(shortReasonRes.success, false);
      assert.match(shortReasonRes.error || "", /3 أحرف/);
    });

    it("refuses server-side deletion when documents or completed stages exist", async () => {
      const db = makeMockAdminDb({
        shipment: {
          id: "s-active",
          reference_number: "OUT-2026-000067",
          status: "awaiting_pricing",
          company_id: "comp-1",
          customer_id: "cust-1",
        },
        counts: { documents: 1, completedStages: 1 },
      });

      const fd = new FormData();
      fd.set("shipment_id", "s-active");
      fd.set("confirm_reference", "OUT-2026-000067");
      fd.set("reason", "تجربة رفض الحذف");

      const res = await adminDeleteShipmentAction(fd, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@example.com",
          fullName: "Admin",
          phone: null,
          role: "admin",
          companyId: null,
          isActive: true,
        }),
        createAdminClient: () => db.adminClient,
      });
      assert.equal(res.success, false);
      assert.ok((res.blockers?.length ?? 0) >= 3);
      assert.equal(db.deletedTables.length, 0);
      assert.equal(db.insertedAudits.length, 0);
    });

    it("deletes dependent non-financial rows, deletes shipment, and writes shipment_deletions audit row with admin identity", async () => {
      const db = makeMockAdminDb({
        shipment: {
          id: "s-clean",
          reference_number: "OUT-LT-2026-0002",
          status: "draft",
          company_id: "comp-1",
          customer_id: "cust-1",
        },
        counts: {
          documents: 0,
          completedStages: 0,
          pricing: 0,
          obligations: 0,
          transactions: 0,
        },
        actorProfile: {
          full_name: "أحمد المسؤول",
          email: "ahmed.admin@out.example.com",
        },
      });
      const revalidated: string[] = [];

      const fd = new FormData();
      fd.set("shipment_id", "s-clean");
      fd.set("confirm_reference", "OUT-LT-2026-0002");
      fd.set("reason", "مسودة مكررة بالخطأ");

      const res = await adminDeleteShipmentAction(fd, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@example.com",
          fullName: "Admin",
          phone: null,
          role: "admin",
          companyId: null,
          isActive: true,
        }),
        createAdminClient: () => db.adminClient,
        revalidatePath: (p: string) => {
          revalidated.push(p);
        },
      });

      assert.equal(res.success, true);
      assert.equal(res.referenceNumber, "OUT-LT-2026-0002");
      assert.ok(db.deletedTables.includes("shipment_customs_stages"));
      assert.ok(db.deletedTables.includes("notifications"));
      assert.ok(db.deletedTables.includes("shipments"));
      assert.equal(db.insertedAudits.length, 1);
      assert.equal(db.insertedAudits[0].table, "shipment_deletions");
      assert.equal(db.insertedAudits[0].payload.reference, "OUT-LT-2026-0002");
      assert.equal(db.insertedAudits[0].payload.reason, "مسودة مكررة بالخطأ");
      assert.equal(db.insertedAudits[0].payload.deleted_by, "admin-1");
      assert.equal(db.insertedAudits[0].payload.deleted_by_name, "أحمد المسؤول");
      assert.equal(db.insertedAudits[0].payload.deleted_by_email, "ahmed.admin@out.example.com");
      assert.ok(revalidated.includes("/shipments"));
    });
  });

  describe("Section 2 & 3: Cancel Action, Activity Audit, Notification, Counters & Reports", () => {
    it("cancels an active shipment preserving related rows, writes audit history with admin identity, and notifies the customer with reference and reason", async () => {
      const db = makeMockAdminDb({
        shipment: {
          id: "s-cancel",
          reference_number: "OUT-2026-000067",
          status: "awaiting_pricing",
          company_id: "comp-1",
          customer_id: "cust-1",
        },
        actorProfile: {
          full_name: "سارة مديرة النظام",
          email: "sara.admin@out.example.com",
        },
      });
      const activityCalls: Array<Record<string, unknown>> = [];
      const notifications: Array<Record<string, unknown>> = [];
      const revalidated: string[] = [];

      const fd = new FormData();
      fd.set("shipment_id", "s-cancel");
      fd.set("reason", "ألغى العميل الاستيراد");

      const res = await adminCancelShipmentAction(fd, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@example.com",
          fullName: "Admin",
          phone: null,
          role: "admin",
          companyId: null,
          isActive: true,
        }),
        createAdminClient: () => db.adminClient,
        revalidatePath: (p: string) => {
          revalidated.push(p);
        },
        recordShipmentActivityEvent: async (input) => {
          activityCalls.push(input as unknown as Record<string, unknown>);
          return { ok: true };
        },
        createNotification: async (input) => {
          notifications.push(input as unknown as Record<string, unknown>);
          return { ok: true, sentCount: 1, persisted: true };
        },
      });

      assert.equal(res.success, true);
      assert.equal(db.deletedTables.length, 0);
      assert.equal(db.updatedShipments.length, 1);
      assert.equal(db.updatedShipments[0].status, "cancelled");
      assert.equal(db.updatedShipments[0].cancelled_by, "admin-1");
      assert.equal(db.updatedShipments[0].cancellation_reason, "ألغى العميل الاستيراد");

      assert.equal(activityCalls.length, 1);
      assert.equal(activityCalls[0].action, "shipment_cancelled");
      assert.match(String(activityCalls[0].note || ""), /ألغى العميل الاستيراد/);
      assert.match(String(activityCalls[0].note || ""), /سارة مديرة النظام/);
      assert.match(String(activityCalls[0].note || ""), /sara\.admin@out\.example\.com/);

      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].userId, "cust-1");
      assert.match(String(notifications[0].message || ""), /OUT-2026-000067/);
      assert.match(String(notifications[0].message || ""), /ألغى العميل الاستيراد/);

      assert.ok(revalidated.includes("/shipments"));
      assert.ok(revalidated.includes("/my-shipments"));
      assert.ok(revalidated.includes("/reports"));
    });

    it("excludes cancelled shipments from customer summary buckets and counters", () => {
      assert.equal(getCustomerShipmentBucket("cancelled"), null);
      const summary = summarizeCustomerShipments([
        { status: "draft" },
        { status: "awaiting_pricing" },
        { status: "ready_for_external_stage" },
        { status: "delivered" },
        { status: "cancelled" },
        { status: "cancelled" },
      ]);
      assert.equal(summary.total, 4);
      assert.equal(summary.draft, 1);
      assert.equal(summary.inProgress, 1);
      assert.equal(summary.readyForExternal, 1);
      assert.equal(summary.delivered, 1);
      assert.equal(summary.actionRequired, 0);
    });

    it("recognizes cancelled status cleanly and wires guards across action modules, queries, and reports migration", () => {
      assert.equal(isShipmentCancelled("cancelled"), true);
      assert.equal(isShipmentCancelled("draft"), false);
      assert.ok(CANCELLED_SHIPMENT_ERROR.includes("ملغاة"));

      const actionFiles = [
        "src/lib/shipments/actions.ts",
        "src/lib/shipments/journey-actions.ts",
        "src/lib/shipments/pricing-actions.ts",
        "src/lib/shipments/document-actions.ts",
        "src/lib/shipments/acid-actions.ts",
        "src/lib/shipments/invoice-review-actions.ts",
        "src/lib/shipments/financial-actions.ts",
        "src/lib/shipments/assignment-actions.ts",
        "src/lib/shipments/readiness-actions.ts",
        "src/lib/shipments/external-operations-actions.ts",
      ];
      for (const rel of actionFiles) {
        const src = readRepoFile(rel);
        assert.match(src, /isShipmentCancelled/, `Missing cancelled guard in ${rel}`);
      }

      const queriesSrc = readRepoFile("src/lib/shipments/queries.ts");
      assert.match(queriesSrc, /\.neq\("status",\s*"cancelled"\)/);

      const migrationSrc = readRepoFile("supabase/migrations/0033_shipment_delete_and_cancel.sql");
      assert.match(migrationSrc, /CREATE TABLE IF NOT EXISTS public\.shipment_deletions/);
      assert.match(migrationSrc, /'cancelled'/);
      assert.match(migrationSrc, /AND s\.status <> 'cancelled'/);

      const migration34Src = readRepoFile("supabase/migrations/0034_shipment_deletions_actor_identity.sql");
      assert.match(migration34Src, /deleted_by_name/);
      assert.match(migration34Src, /deleted_by_email/);
    });

    it("locks every form in cancelled stage modals, shows inline delete errors, and renders admin identity in activity UI", () => {
      const stageModalSrc = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");
      const formCount = (stageModalSrc.match(/<form\b/g) || []).length;
      const fieldsetCount = (stageModalSrc.match(/<fieldset disabled=\{isCancelled\}/g) || []).length;
      assert.ok(formCount > 0);
      assert.equal(fieldsetCount, formCount, "Every <form> inside AdminStageDetailModal must be inside <fieldset disabled={isCancelled}>");

      const custModalSrc = readRepoFile("src/components/shipments/customer-stage-detail-modal.tsx");
      assert.match(custModalSrc, /<fieldset disabled=\{isCancelled\}/);
      assert.match(custModalSrc, /isShipmentCancelled/);

      const detailsSrc = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
      assert.match(detailsSrc, /الرقم المرجعي غير مطابق لرقم الشحنة/);
      assert.match(detailsSrc, /سبب الحذف يجب أن لا يقل عن 3 أحرف/);
      assert.match(detailsSrc, /performed_by_email/);
      assert.match(detailsSrc, /<fieldset disabled=\{isCancelled\}/);

      const queriesSrc = readRepoFile("src/lib/shipments/queries.ts");
      assert.match(queriesSrc, /profiles:performed_by \(\s*full_name,\s*email\s*\)/);
    });
  });
});
