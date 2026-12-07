import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  createNotification,
  notifyAdmins,
  __setNotificationAdminClientFactoryForTests,
} from "../notifications/queries";
import { correctIssuedAcidCore } from "../shipments/acid-correction";
import { isValidAcidNumber } from "../shipments/acid-validation";
import { buildAuthoritativeTenStageJourney } from "../shipments/canonical-journey-adapter";
import { buildUnifiedSevenStageJourney } from "../shipments/journey-builder";
import type { Shipment, ShipmentPricing, ShipmentAcid, DocumentItem } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeMockAcidSupabase({
  existingAcid,
  duplicateAcid = null,
  customerId = "cust-1",
  referenceNumber = "OUT-2026-000056",
}: {
  existingAcid: Record<string, unknown> | null;
  duplicateAcid?: Record<string, unknown> | null;
  customerId?: string;
  referenceNumber?: string;
}) {
  const updates: Array<{ table: string; payload: Record<string, unknown>; id: unknown }> = [];
  const inserts: Array<{ table: string; payload: Record<string, unknown> }> = [];

  const supabase = {
    from(table: string) {
      if (table === "shipment_acids") {
        return {
          select() {
            return {
              eq(col: string) {
                return {
                  async maybeSingle() {
                    if (col === "shipment_id") return { data: existingAcid, error: null };
                    if (col === "acid_number") return { data: duplicateAcid, error: null };
                    return { data: null, error: null };
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            return {
              async eq(_col: string, id: unknown) {
                updates.push({ table, payload, id });
                return { error: null };
              },
            };
          },
        };
      }

      if (table === "shipment_acid_history" || table === "shipment_stage_history") {
        return {
          async insert(payload: Record<string, unknown>) {
            inserts.push({ table, payload });
            return { error: null };
          },
        };
      }

      if (table === "shipments") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return {
                      data: { customer_id: customerId, reference_number: referenceNumber },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { supabase, updates, inserts };
}

describe("Follow-up #1 — Notification failures are logged with context and surface warnings at every caller", () => {
  it("mocks notifications.insert to reject and asserts createNotification, notifyAdmins, and caller behavior", async () => {
    const loggedErrors: unknown[][] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      loggedErrors.push(args);
    };

    try {
      // Mock Supabase admin client where notifications.insert rejects with an exception
      __setNotificationAdminClientFactoryForTests(() => ({
        client: {
          from(table: string) {
            if (table === "profiles") {
              return {
                select() {
                  return {
                    in() {
                      return {
                        async eq() {
                          return { data: [{ id: "admin-1" }], error: null };
                        },
                      };
                    },
                  };
                },
              };
            }
            if (table === "notifications") {
              return {
                async insert() {
                  throw new Error("Simulated RLS / network rejection on notifications.insert");
                },
              };
            }
            throw new Error(`Unexpected table ${table}`);
          },
        },
      }));

      // 1. Direct createNotification rejection -> never silent
      const directRes = await createNotification({
        userId: "cust-1",
        shipmentId: "ship-56",
        title: "Test",
        message: "Body",
      });
      assert.equal(directRes.ok, false);
      assert.match(directRes.error || "", /Simulated RLS/);
      assert.ok(directRes.warning);

      // 2. Direct notifyAdmins rejection -> never silent void
      const adminRes = await notifyAdmins({
        shipmentId: "ship-56",
        title: "Admin alert",
        message: "Body",
      });
      assert.equal(adminRes.ok, false);
      assert.match(adminRes.error || "", /Simulated RLS/);
      assert.ok(adminRes.warning);

      // 3. Real caller (`correctIssuedAcidCore`) invoking real `createNotification` under mocked rejection
      const { supabase } = makeMockAcidSupabase({
        existingAcid: {
          id: "acid-row-1",
          shipment_id: "ship-56",
          acid_number: "23523542352",
          status: "issued",
          notes: null,
          issued_at: "2026-01-01T00:00:00Z",
        },
      });

      const callerRes = await correctIssuedAcidCore(
        {
          actor: { id: "admin-1", role: "admin", fullName: "Admin" },
          shipmentId: "ship-56",
          newAcidNumberRaw: "4612345678901234567",
          reason: "Fix short ACID",
        },
        {
          supabase,
          notifyCustomer: createNotification,
          recordStageActivity: async () => ({ ok: true }),
        },
      );

      assert.equal(callerRes.success, true);
      assert.ok(callerRes.notificationWarning, "Caller must surface notificationWarning");
      assert.match(
        callerRes.message || "",
        /تنبيه: تعذر إرسال الإشعار الفوري/,
        "Caller message must show Arabic warning instead of silent success",
      );

      // Assert structured caller log includes action name AND shipmentId
      const callerLog = loggedErrors.find(
        (entry) =>
          typeof entry[0] === "string" &&
          entry[0].includes("adminCorrectAcidAction") &&
          typeof entry[1] === "object" &&
          entry[1] !== null &&
          (entry[1] as Record<string, unknown>).shipmentId === "ship-56",
      );
      assert.ok(callerLog, "Caller must log failing action name and shipmentId");
    } finally {
      __setNotificationAdminClientFactoryForTests(null);
      console.error = origError;
    }
  });

  it("verifies zero call sites in src/lib/shipments/*.ts ignore createNotification or notifyAdmins results", () => {
    const dir = path.join(REPO_ROOT, "src/lib/shipments");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts"));
    const ignoredCalls: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        if (/^\s*await\s+(createNotification|notifyAdmins)\s*\(/.test(line)) {
          ignoredCalls.push(`${file}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    assert.deepEqual(ignoredCalls, []);
  });
});

describe("Follow-up #2 — Admin-only ACID correction with immutable audit trail", () => {
  it("allows an admin to correct an issued invalid ACID and records old value, new value, and user", async () => {
    const { supabase, updates, inserts } = makeMockAcidSupabase({
      existingAcid: {
        id: "acid-row-56",
        shipment_id: "ship-56",
        acid_number: "23523542352",
        status: "issued",
        notes: null,
        issued_at: "2026-01-01T00:00:00Z",
      },
    });

    const stageEvents: Array<{ action: string; note: string | null; performedBy: string | null }> = [];
    const res = await correctIssuedAcidCore(
      {
        actor: { id: "admin-42", role: "admin", fullName: "Ops Admin" },
        shipmentId: "ship-56",
        newAcidNumberRaw: "4612345678901234567",
        reason: "تحديث للرقم الرسمي المكون من 19 رقمًا",
      },
      {
        supabase,
        notifyCustomer: async () => ({ ok: true, sentCount: 1 }),
        recordStageActivity: async (args) => {
          stageEvents.push({
            action: args.action,
            note: args.note,
            performedBy: args.performedBy,
          });
          return { ok: true };
        },
      },
    );

    assert.equal(res.success, true);
    assert.equal(res.oldAcidNumber, "23523542352");
    assert.equal(res.newAcidNumber, "4612345678901234567");
    assert.equal(res.notificationWarning, undefined);

    // shipment_acids updated
    assert.equal(updates.length, 1);
    assert.equal(updates[0].payload.acid_number, "4612345678901234567");
    assert.equal(updates[0].payload.updated_by, "admin-42");

    // shipment_acid_history audit entry contains old value, new value, and performing admin
    const acidAudit = inserts.find((i) => i.table === "shipment_acid_history");
    assert.ok(acidAudit);
    assert.equal(acidAudit.payload.action, "corrected");
    assert.equal(acidAudit.payload.old_acid_number, "23523542352");
    assert.equal(acidAudit.payload.acid_number, "4612345678901234567");
    assert.equal(acidAudit.payload.performed_by, "admin-42");

    // shipment_stage_history audit entry also logged
    assert.equal(stageEvents.length, 1);
    assert.equal(stageEvents[0].action, "acid_corrected");
    assert.match(stageEvents[0].note || "", /23523542352/);
    assert.match(stageEvents[0].note || "", /4612345678901234567/);
    assert.equal(stageEvents[0].performedBy, "admin-42");
  });

  it("blocks non-admin roles (customer, manager, data_entry, scout, inspector) from correcting an ACID", async () => {
    for (const role of ["customer", "manager", "data_entry", "scout", "inspector"]) {
      const { supabase, updates, inserts } = makeMockAcidSupabase({
        existingAcid: {
          id: "acid-row-56",
          shipment_id: "ship-56",
          acid_number: "23523542352",
          status: "issued",
        },
      });

      const res = await correctIssuedAcidCore(
        {
          actor: { id: `${role}-1`, role },
          shipmentId: "ship-56",
          newAcidNumberRaw: "4612345678901234567",
        },
        { supabase },
      );

      assert.equal(res.success, false, `Role ${role} must be rejected`);
      assert.equal(updates.length, 0);
      assert.equal(inserts.length, 0);
    }
  });

  it("rejects non-19-digit replacement ACIDs and includes migration 0022 DB trigger guard", async () => {
    const { supabase, updates } = makeMockAcidSupabase({
      existingAcid: {
        id: "acid-row-56",
        shipment_id: "ship-56",
        acid_number: "23523542352",
        status: "issued",
      },
    });

    const res = await correctIssuedAcidCore(
      {
        actor: { id: "admin-1", role: "admin" },
        shipmentId: "ship-56",
        newAcidNumberRaw: "12345",
      },
      { supabase },
    );

    assert.equal(res.success, false);
    assert.match(res.error || "", /19/);
    assert.equal(updates.length, 0);

    const mig = readRepoFile("supabase/migrations/0022_allow_admin_acid_correction.sql");
    assert.match(mig, /public\.is_admin\(\)/);
    assert.match(mig, /\\d\{19\}/);
  });
});

describe("Follow-up #3 — All seven invalid ACIDs flagged with 'رقم غير صالح' and correction path", () => {
  it("flags all 7 known invalid stored ACIDs as invalid", () => {
    const sevenInvalid = [
      "ACID-EG-60799349",
      "3423423432523523",
      "34234234325235223",
      "342342343252356767",
      "324234325325325325",
      "23523523523532",
      "23523542352",
    ];
    for (const num of sevenInvalid) {
      assert.equal(isValidAcidNumber(num), false, `Expected ${num} to be flagged invalid`);
    }
  });

  it("renders 'رقم غير صالح' across admin workspace, customer view, and shipments list", () => {
    const filesToCheck = [
      "src/components/shipments/admin-shipments-table.tsx",
      "src/components/shipments/my-shipments-list.tsx",
      "src/components/shipments/admin-shipment-details.tsx",
      "src/components/shipments/admin-stage-detail-modal.tsx",
      "src/components/shipments/shipment-details-view.tsx",
      "src/components/shipments/customer-stage-detail-modal.tsx",
    ];
    for (const f of filesToCheck) {
      const src = readRepoFile(f);
      assert.match(src, /رقم غير صالح/, `${f} must flag invalid ACIDs with 'رقم غير صالح'`);
    }

    // Admin list links directly to Stage 03 correction
    const adminTable = readRepoFile("src/components/shipments/admin-shipments-table.tsx");
    assert.match(adminTable, /\?stage=03/);
  });
});

describe("Follow-up #4 — /track renders only unavailable state when SEARATES_API_KEY is unset", () => {
  it("gates /track server page on isPublicTrackingEnabled() without rendering search form or features", () => {
    const pageSrc = readRepoFile("src/app/track/page.tsx");
    assert.match(pageSrc, /isPublicTrackingEnabled\(\)/);
    assert.match(pageSrc, /الخدمة غير متاحة حالياً/);
    assert.doesNotMatch(pageSrc, /TrackingSearchBar/);
    assert.doesNotMatch(pageSrc, /كيف يعمل نظام التتبع/);
    assert.doesNotMatch(pageSrc, /SEARATES_API_KEY/);
  });
});

describe("Follow-up #5 — A stage must never be complete while a required earlier stage is incomplete", () => {
  it("prevents Stage 03 from being marked complete or checklist-ticked on OUT-2026-000056 while Stage 02 is in negotiation", () => {
    const shipment: Shipment = {
      id: "f456cbf9-db0c-45eb-834b-ffb0218d6933",
      company_id: "comp-1",
      customer_id: "cust-1",
      created_by: "cust-1",
      reference_number: "OUT-2026-000056",
      status: "awaiting_shipment_documents",
      supplier_name: "Supplier",
      country_of_origin: "China",
      port_of_arrival: "Alexandria",
      goods_description: "Goods",
      goods_category: "industrial",
      packages_count: 5,
      package_type: "Carton",
      gross_weight: 200,
      notes: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    };

    const openPricing: ShipmentPricing = {
      id: "pr-56",
      shipment_id: shipment.id,
      estimated_min_price: 10000,
      estimated_max_price: 15000,
      final_price: null,
      currency: "EGP",
      status: "negotiation_requested",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: null,
      customer_approved_by: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T01:00:00Z",
    };

    const badAcid: ShipmentAcid = {
      id: "acid-56",
      shipment_id: shipment.id,
      acid_number: "23523542352",
      status: "issued",
      issued_at: "2026-01-01T02:00:00Z",
      notes: null,
      created_by: "admin-1",
      updated_by: "admin-1",
      created_at: "2026-01-01T02:00:00Z",
      updated_at: "2026-01-01T02:00:00Z",
    };

    const docs: DocumentItem[] = [
      {
        id: "doc-inv",
        title: "فاتورة مبدئية",
        file_name: "inv.pdf",
        file_path: "u/inv.pdf",
        file_url: null,
        file_type: "application/pdf",
        file_size: 1000,
        document_type: "فاتورة مبدئية",
        status: "approved",
        created_at: "2026-01-01T00:00:00Z",
      },
    ];

    const journey = buildAuthoritativeTenStageJourney({
      shipment,
      pricing: openPricing,
      documents: docs,
      acid: badAcid,
      journey: null,
    });

    const stage01 = journey.stages.find((s) => s.number === "01")!;
    const stage02 = journey.stages.find((s) => s.number === "02")!;
    const stage03 = journey.stages.find((s) => s.number === "03")!;

    assert.equal(stage01.isCompleted, true);
    assert.equal(stage02.isCompleted, false);
    assert.equal(stage02.isCurrent, true);
    assert.equal(stage02.statusLabel, "قيد التفاوض");

    // Stage 03 MUST NOT be marked complete while Stage 02 is incomplete
    assert.equal(stage03.isCompleted, false);
    assert.notEqual(stage03.status, "completed");
    assert.equal(stage03.statusLabel, "بانتظار استكمال المرحلة السابقة");
    assert.equal(stage03.completedAt, null);
    assert.ok(stage03.checklist && stage03.checklist.every((item) => !item.isCompleted));
    assert.match(stage03.metaInfo || "", /رقم غير صالح/);

    // No downstream stage 04..10 can be complete either
    for (const s of journey.stages.filter((st) => Number(st.number) >= 4)) {
      assert.equal(s.isCompleted, false, `Stage ${s.number} must not be complete while Stage 02 is open`);
    }

    // Also verify unified journey builder upholds the same sequential invariant
    const unified = buildUnifiedSevenStageJourney({
      shipment,
      pricing: openPricing,
      documents: docs,
      acid: badAcid,
      journey: null,
    });
    const u3 = unified.stages.find((s) => s.number === "03")!;
    const u4 = unified.stages.find((s) => s.number === "04")!;
    assert.equal(u3.isCompleted, false);
    assert.equal(u4.isCompleted, false);
  });

  it("prevents Stage 02 from completing while Stage 01 is incomplete (e.g. NEG-158122)", () => {
    const shipment: Shipment = {
      id: "ship-neg",
      company_id: "comp-1",
      customer_id: "cust-1",
      created_by: "cust-1",
      reference_number: "NEG-158122",
      status: "awaiting_invoice_review",
      supplier_name: "Supplier",
      country_of_origin: "China",
      port_of_arrival: "",
      goods_description: "Goods",
      goods_category: null,
      packages_count: 1,
      package_type: null,
      gross_weight: null,
      notes: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    };

    const approvedPricing: ShipmentPricing = {
      id: "pr-neg",
      shipment_id: shipment.id,
      estimated_min_price: 5000,
      estimated_max_price: 7000,
      final_price: 6000,
      currency: "EGP",
      status: "customer_approved",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: "2026-01-01T01:00:00Z",
      customer_approved_by: "cust-1",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T01:00:00Z",
    };

    const journey = buildAuthoritativeTenStageJourney({
      shipment,
      pricing: approvedPricing,
      documents: [],
      acid: null,
      journey: null,
    });

    const stage01 = journey.stages.find((s) => s.number === "01")!;
    const stage02 = journey.stages.find((s) => s.number === "02")!;
    assert.equal(stage01.isCompleted, false);
    assert.equal(stage02.isCompleted, false);
    assert.notEqual(stage02.status, "completed");
  });
});
