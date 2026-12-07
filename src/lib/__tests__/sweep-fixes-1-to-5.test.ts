import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { validateForm46Number } from "../shipments/form46-validation";
import { validateStagePrerequisites } from "../shipments/workflow-rules";
import { buildAuthoritativeTenStageJourney } from "../shipments/canonical-journey-adapter";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
} from "../settings/preferences";
import { saveNotificationPreferencesCore } from "../settings/actions";
import { findMatchingDocumentTypeKeys } from "../documents/formatters";
import { buildDocumentSearchOrClause } from "../documents/search";
import type { Shipment, ShipmentPricing, ShipmentAcid, DocumentItem } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Sweep Fix #1 — Stage 04 Form 46 gate entry, validation, audit, and completion", () => {
  it("validates Form 46 numbers cleanly", () => {
    assert.equal(validateForm46Number("46-2026-10293").valid, true);
    assert.equal(validateForm46Number("4612345").valid, true);
    assert.equal(validateForm46Number("").valid, false);
    assert.equal(validateForm46Number("12").valid, false);
    assert.equal(validateForm46Number("46!@#$").valid, false);
  });

  it("unblocks Stage 05 and marks Stage 04 complete once 4/4 docs are approved and stage_4_form_46 has a number", () => {
    const shipment: Shipment = {
      id: "ship-f46",
      company_id: "comp-1",
      customer_id: "cust-1",
      created_by: "cust-1",
      reference_number: "OUT-TEST-2026-0001",
      status: "documents_completed",
      supplier_name: "Supplier",
      country_of_origin: "China",
      port_of_arrival: "Alexandria",
      goods_description: "Goods",
      goods_category: "industrial",
      packages_count: 10,
      package_type: "Carton",
      gross_weight: 400,
      notes: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    };

    const pricing: ShipmentPricing = {
      id: "pr-1",
      shipment_id: shipment.id,
      estimated_min_price: 12000,
      estimated_max_price: 15000,
      final_price: 13500,
      currency: "EGP",
      status: "customer_approved",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: "2026-01-01T01:00:00Z",
      customer_approved_by: "cust-1",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T01:00:00Z",
    };

    const acid: ShipmentAcid = {
      id: "acid-1",
      shipment_id: shipment.id,
      acid_number: "4699999999999999001",
      status: "issued",
      issued_at: "2026-01-01T02:00:00Z",
      notes: null,
      created_by: "admin-1",
      updated_by: "admin-1",
      created_at: "2026-01-01T02:00:00Z",
      updated_at: "2026-01-01T02:00:00Z",
    };

    const docs: DocumentItem[] = [
      "فاتورة مبدئية",
      "commercial_invoice",
      "packing_list",
      "bill_of_lading",
      "certificate_of_origin",
    ].map((t, i) => ({
      id: `doc-${i}`,
      title: t,
      file_name: `${t}.pdf`,
      file_path: `u/${t}.pdf`,
      file_url: null,
      file_type: "application/pdf",
      file_size: 1000,
      document_type: t,
      status: "approved" as const,
      created_at: "2026-01-01T03:00:00Z",
    }));

    // Before Form 46 -> Stage 04 is current and incomplete; Stage 05 is blocked
    const before = buildAuthoritativeTenStageJourney({
      shipment,
      pricing,
      acid,
      documents: docs,
      journey: null,
    });
    assert.equal(before.stages.find((s) => s.number === "04")?.isCompleted, false);
    assert.equal(before.stages.find((s) => s.number === "04")?.isCurrent, true);
    assert.equal(before.stages.find((s) => s.number === "05")?.isCurrent, false);

    // After stage_4_form_46 saved & completed -> Stage 04 completes and Stage 05 opens
    const after = buildAuthoritativeTenStageJourney({
      shipment: { ...shipment, status: "customs_in_progress" },
      pricing,
      acid,
      documents: docs,
      journey: {
        shipment_id: shipment.id,
        goods_category: "industrial",
        applicable_procedures: [],
        isFullyCleared: false,
        stages: [
          {
            id: "st-4",
            shipment_id: shipment.id,
            stage_key: "stage_4_form_46",
            stage_order: 4,
            status: "completed",
            is_applicable: true,
            expected_role: "data_entry",
            role_confirmed: true,
            reference_number: "46-TEST-2026-0001",
            stage_data: { declaration_46_number: "46-TEST-2026-0001" },
            completed_at: "2026-01-02T00:00:00Z",
            completed_by: "admin-1",
            created_at: "2026-01-02T00:00:00Z",
            updated_at: "2026-01-02T00:00:00Z",
          },
        ],
        regulatory_procedures: [],
      } as never,
    });

    const s4 = after.stages.find((s) => s.number === "04")!;
    const s5 = after.stages.find((s) => s.number === "05")!;
    assert.equal(s4.isCompleted, true);
    assert.match(s4.metaInfo || "", /46-TEST-2026-0001/);
    assert.equal(s5.isCurrent, true);

    // Prerequisite check for stage_5_scouting succeeds once stage_4_form_46 is satisfied
    const stagesMap = new Map([
      ["stage_1_intake", { status: "completed", is_applicable: true }],
      ["stage_2_pricing", { status: "completed", is_applicable: true }],
      ["stage_3_nafeza_acid", { status: "completed", is_applicable: true }],
      [
        "stage_4_form_46",
        {
          status: "completed",
          is_applicable: true,
          reference_number: "46-TEST-2026-0001",
          stage_data: { declaration_46_number: "46-TEST-2026-0001" },
        },
      ],
    ]);
    const docStatuses = new Map([
      ["commercial_invoice", "approved"],
      ["packing_list", "approved"],
      ["bill_of_lading", "approved"],
      ["certificate_of_origin", "approved"],
    ]);
    const gate = validateStagePrerequisites({
      shipmentStatus: "customs_in_progress",
      stageKey: "stage_5_scouting",
      targetStatus: "in_progress",
      currentStatus: "pending",
      stagesMap: stagesMap as never,
      documentStatuses: docStatuses,
      regulatoryProcedures: [],
    });
    assert.equal(gate.valid, true);
  });

  it("enforces admin-only Stage 04 Form 46 entry with UI form and read-only customer view", () => {
    const actionsSrc = readRepoFile("src/lib/shipments/journey-actions.ts");
    assert.match(actionsSrc, /stageKey === "stage_4_form_46"[\s\S]*?user\.role !== "admin"/);
    assert.match(actionsSrc, /form_46_confirmed/);

    const adminModalSrc = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");
    assert.match(adminModalSrc, /stage4-form46-number/);
    assert.match(adminModalSrc, /stage_4_form_46/);
    assert.match(adminModalSrc, /تأكيد رقم 46 وإتمام المرحلة 04/);

    const custModalSrc = readRepoFile("src/components/shipments/customer-stage-detail-modal.tsx");
    assert.match(custModalSrc, /بانتظار قيام إدارة العمليات في OUT/);
    assert.doesNotMatch(custModalSrc, /declaration_46_number/);
  });
});

describe("Sweep Fix #2 — Migration 0023 customer Storage UPDATE policy on documents bucket", () => {
  it("defines documents_storage_update_own scoped strictly to owner's folder and includes RLS re-upload test", () => {
    const mig = readRepoFile("supabase/migrations/0023_documents_storage_customer_update_policy.sql");
    assert.match(mig, /CREATE POLICY "documents_storage_update_own"/);
    assert.match(mig, /ON storage\.objects/);
    assert.match(mig, /FOR UPDATE/);
    assert.match(mig, /TO authenticated/);
    assert.match(mig, /bucket_id = 'documents'/);
    assert.match(mig, /\(auth\.uid\(\)\)::text = \(storage\.foldername\(name\)\)\[1\]/);
    assert.match(mig, /WITH CHECK/);

    const rlsSuite = readRepoFile("scripts/test-rls-real-session.ts");
    assert.match(rlsSuite, /ownReupload[\s\S]*?upsert:\s*true/);
    assert.match(rlsSuite, /crossReupload[\s\S]*?upsert:\s*true/);
  });
});

describe("Sweep Fix #3 — Admin /settings persists notification preferences and blocks manager writes", () => {
  it("normalizes partial/invalid metadata cleanly", () => {
    assert.deepEqual(normalizeNotificationPreferences(undefined), DEFAULT_NOTIFICATION_PREFERENCES);
    assert.deepEqual(
      normalizeNotificationPreferences({ notifyPricing: false, notifyAcid: false }),
      {
        notifyShipmentStatus: true,
        notifyPricing: false,
        notifyInvoice: true,
        notifyAcid: false,
        notifyDocs: true,
      },
    );
  });

  it("persists all 5 preferences for admin and rejects manager writes", async () => {
    let savedPayload: unknown = null;
    const adminRes = await saveNotificationPreferencesCore(
      {
        actorRole: "admin",
        rawPreferences: {
          notifyShipmentStatus: false,
          notifyPricing: true,
          notifyInvoice: false,
          notifyAcid: true,
          notifyDocs: false,
        },
      },
      {
        updateUserMetadata: async (prefs) => {
          savedPayload = prefs;
          return { error: null };
        },
      },
    );
    assert.equal(adminRes.success, true);
    assert.deepEqual(savedPayload, {
      notifyShipmentStatus: false,
      notifyPricing: true,
      notifyInvoice: false,
      notifyAcid: true,
      notifyDocs: false,
    });

    let managerCalled = false;
    const mgrRes = await saveNotificationPreferencesCore(
      { actorRole: "manager", rawPreferences: DEFAULT_NOTIFICATION_PREFERENCES },
      {
        updateUserMetadata: async () => {
          managerCalled = true;
          return { error: null };
        },
      },
    );
    assert.equal(mgrRes.success, false);
    assert.equal(managerCalled, false);
  });
});

describe("Sweep Fix #4 — Admin /documents search covers all displayed columns", () => {
  it("maps Arabic search terms to matching English and Arabic document_type keys", () => {
    const bolKeys = findMatchingDocumentTypeKeys("بوليصة");
    assert.ok(bolKeys.includes("bill_of_lading"));
    assert.ok(bolKeys.includes("بوليصة شحن"));

    const ciKeys = findMatchingDocumentTypeKeys("تجارية");
    assert.ok(ciKeys.includes("commercial_invoice"));
  });

  it("builds PostgREST OR filter covering title, file_name, document_type, customer_id, and shipment_id", () => {
    const clause = buildDocumentSearchOrClause({
      query: "Karem",
      matchingCustomerIds: ["cust-karem-1"],
      matchingShipmentIds: [],
    });
    assert.ok(clause);
    assert.match(clause, /customer_id\.in\.\(cust-karem-1\)/);
    assert.match(clause, /file_name\.ilike\.%Karem%/);

    const shipClause = buildDocumentSearchOrClause({
      query: "000057",
      matchingCustomerIds: [],
      matchingShipmentIds: ["ship-57"],
    });
    assert.ok(shipClause);
    assert.match(shipClause, /shipment_id\.in\.\(ship-57\)/);
  });
});

describe("Sweep Fix #5 — Shipment workspace copy reference button gives visible Arabic feedback", () => {
  it("renders inline 'تم النسخ' status and confirmation toast in admin and customer workspaces", () => {
    const adminDetails = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
    const custDetails = readRepoFile("src/components/shipments/shipment-details-view.tsx");

    for (const [name, src] of [
      ["admin-shipment-details.tsx", adminDetails],
      ["shipment-details-view.tsx", custDetails],
    ]) {
      assert.match(src, /تم النسخ<\/span>/, `${name} should show inline 'تم النسخ' text`);
      assert.match(src, /تم نسخ رقم الشحنة بنجاح/, `${name} should show copy confirmation toast`);
      assert.match(src, /execCommand\("copy"\)/, `${name} should include clipboard fallback`);
    }
  });
});
