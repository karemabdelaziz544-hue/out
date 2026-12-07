import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deriveStageChecklist,
  validateDerivedStageChecklist,
  toUnifiedChecklistItems,
} from "../shipments/stage-checklist";
import {
  buildAuthoritativeTenStageJourney,
  buildCustomerSevenStationJourney,
} from "../shipments/canonical-journey-adapter";
import { CUSTOMS_STAGE_DEFINITIONS } from "../../types/journey";
import type { Shipment, DocumentItem, ShipmentPricing, ShipmentAcid } from "../../types";
import type {
  CustomerCustomsJourney,
  CustomerCustomsStage,
  CustomsStageKey,
  ShipmentCustomsJourney,
  ShipmentRegulatoryProcedure,
} from "../../types/journey";
import type { ShipmentFinancialSummary } from "../../types/financial";

function makeApprovedFinalDocs(): DocumentItem[] {
  const base = {
    shipment_id: "ship-1",
    customer_id: "cust-1",
    file_path: "cust-1/doc/file.pdf",
    file_size: 1024,
    mime_type: "application/pdf",
    status: "approved",
    created_at: "2026-04-01T10:00:00Z",
    updated_at: "2026-04-01T10:00:00Z",
  } as unknown as DocumentItem;

  return [
    { ...base, id: "d1", document_type: "commercial_invoice", file_name: "ci.pdf", title: "CI" },
    { ...base, id: "d2", document_type: "packing_list", file_name: "pl.pdf", title: "PL" },
    { ...base, id: "d3", document_type: "bill_of_lading", file_name: "bl.pdf", title: "BL" },
    { ...base, id: "d4", document_type: "certificate_of_origin", file_name: "co.pdf", title: "CO" },
  ];
}

function makeShipment(overrides: Partial<Shipment> = {}): Shipment {
  return {
    id: "ship-1",
    reference_number: "OUT-2026-000057",
    customer_id: "cust-1",
    company_id: "comp-1",
    status: "documents_completed",
    goods_description: "معدات صناعية",
    supplier_name: "ACME GmbH",
    country_of_origin: "Germany",
    port_of_arrival: "Alexandria",
    goods_category: "industrial",
    applicable_procedures: [],
    classification_reviewed_at: "2026-04-01T09:00:00Z",
    created_at: "2026-04-01T08:00:00Z",
    updated_at: "2026-04-01T12:00:00Z",
    ...overrides,
  } as Shipment;
}

describe("Stage 04 Form 46 checklist deadlock fix", () => {
  it("completes Stage 04 when all 4 mandatory finals are approved and Form 46 is recorded & confirmed even if stored checklist items are 'pending'", () => {
    const stalePendingChecklist = [
      {
        id: "chk_form46_docs_ready",
        label: "التأكد من اعتماد جميع المستندات الإلزامية للشحنة",
        isRequired: true,
        status: "pending",
      },
      {
        id: "chk_form46_issued",
        label: "استخراج وتسجيل رقم 46 الجمركي وتأكيده",
        isRequired: true,
        status: "pending",
      },
    ];

    const derived = deriveStageChecklist("stage_4_form_46", {
      shipment: makeShipment(),
      documents: makeApprovedFinalDocs(),
      stageStatus: "completed",
      referenceNumber: "1111-111-111",
      stageData: {
        declaration_46_number: "1111-111-111",
        checklist: stalePendingChecklist,
      },
      existingChecklist: stalePendingChecklist,
      isCompleting: true,
      actor: { id: "admin-1", fullName: "Admin" },
    });

    assert.equal(derived.length, 2);
    assert.equal(derived[0].id, "chk_form46_docs_ready");
    assert.equal(derived[0].status, "completed");
    assert.equal(derived[1].id, "chk_form46_issued");
    assert.equal(derived[1].status, "completed");

    const gate = validateDerivedStageChecklist(derived);
    assert.equal(gate.valid, true);
  });

  it("blocks Stage 04 completion when fewer than 4 mandatory final documents are approved even if stored checklist says 'completed'", () => {
    const docs = makeApprovedFinalDocs().map((d) =>
      d.document_type === "certificate_of_origin" ? { ...d, status: "revision_required" } : d,
    ) as DocumentItem[];

    const fakeCompletedChecklist = [
      { id: "chk_form46_docs_ready", status: "completed" },
      { id: "chk_form46_issued", status: "completed" },
    ];

    const derived = deriveStageChecklist("stage_4_form_46", {
      shipment: makeShipment(),
      documents: docs,
      stageStatus: "completed",
      referenceNumber: "1111-111-111",
      stageData: { declaration_46_number: "1111-111-111", checklist: fakeCompletedChecklist },
      existingChecklist: fakeCompletedChecklist,
      isCompleting: true,
    });

    const docsItem = derived.find((i) => i.id === "chk_form46_docs_ready");
    assert.equal(docsItem?.status, "pending");

    const gate = validateDerivedStageChecklist(derived);
    assert.equal(gate.valid, false);
    assert.match(gate.error || "", /التأكد من اعتماد جميع المستندات الإلزامية للشحنة/);
  });

  it("blocks Stage 04 completion when Form 46 number is missing or invalid", () => {
    const derived = deriveStageChecklist("stage_4_form_46", {
      shipment: makeShipment(),
      documents: makeApprovedFinalDocs(),
      stageStatus: "completed",
      referenceNumber: "",
      stageData: {},
      isCompleting: true,
    });

    const docsItem = derived.find((i) => i.id === "chk_form46_docs_ready");
    const form46Item = derived.find((i) => i.id === "chk_form46_issued");
    assert.equal(docsItem?.status, "completed");
    assert.equal(form46Item?.status, "pending");

    const gate = validateDerivedStageChecklist(derived);
    assert.equal(gate.valid, false);
    assert.match(gate.error || "", /استخراج وتسجيل رقم 46 الجمركي وتأكيده/);
  });

  it("keeps admin modal sheet checklist identical to the gate checklist across all 10 stages", () => {
    const pricing = {
      id: "p1",
      shipment_id: "ship-1",
      status: "customer_approved",
      estimated_min_price: 10000,
      estimated_max_price: 15000,
      final_price: 12500,
      currency: "EGP",
      customer_approved_at: "2026-04-01T09:30:00Z",
    } as unknown as ShipmentPricing;

    const acid = {
      id: "a1",
      shipment_id: "ship-1",
      status: "issued",
      acid_number: "1234567890123456789",
    } as unknown as ShipmentAcid;

    const journey = {
      shipment_id: "ship-1",
      goods_category: "industrial",
      applicable_procedures: [],
      regulatory_procedures: [],
      stages: [
        {
          id: "s4",
          shipment_id: "ship-1",
          stage_key: "stage_4_form_46",
          stage_order: 4,
          status: "in_progress",
          is_applicable: true,
          reference_number: "1111-111-111",
          stage_data: {
            declaration_46_number: "1111-111-111",
            checklist: [
              { id: "chk_form46_docs_ready", status: "pending" },
              { id: "chk_form46_issued", status: "pending" },
            ],
          },
          checklist: [],
        },
      ],
      history: [],
    } as unknown as ShipmentCustomsJourney;

    const authoritative = buildAuthoritativeTenStageJourney({
      shipment: makeShipment(),
      pricing,
      acid,
      documents: makeApprovedFinalDocs(),
      journey,
    });

    const stage04 = authoritative.stages.find((s) => s.key === "04_documents");
    assert.ok(stage04?.checklist);
    assert.deepEqual(
      stage04.checklist.map((i) => i.id),
      CUSTOMS_STAGE_DEFINITIONS.stage_4_form_46.defaultChecklist.map((i) => i.id),
    );
    assert.equal(stage04.checklist[0].isCompleted, true);
    assert.equal(stage04.checklist[1].isCompleted, false);
    assert.match(stage04.checklist[1].detail || "", /1111-111-111/);

    // Verify all 10 stages map directly to CUSTOMS_STAGE_DEFINITIONS IDs
    const expectedMap: Array<[string, keyof typeof CUSTOMS_STAGE_DEFINITIONS]> = [
      ["01_intake", "stage_1_intake"],
      ["02_pricing", "stage_2_pricing"],
      ["03_invoice_nafeza", "stage_3_nafeza_acid"],
      ["04_documents", "stage_4_form_46"],
      ["05_scouting", "stage_5_scouting"],
      ["06_inspection", "stage_6_inspection"],
      ["07_data_entry", "stage_7_data_entry"],
      ["08_valuation", "stage_8_valuation"],
      ["09_settlement", "stage_9_fees_payments"],
      ["10_clearance_release", "stage_10_clearance_release"],
    ];

    for (const [authKey, dbKey] of expectedMap) {
      const st = authoritative.stages.find((s) => s.key === authKey);
      assert.ok(st?.checklist, `Missing checklist for ${authKey}`);
      assert.deepEqual(
        st.checklist.map((i) => i.id),
        CUSTOMS_STAGE_DEFINITIONS[dbKey].defaultChecklist.map((i) => i.id),
        `Checklist mismatch between sheet and gate on ${authKey}`,
      );
    }
  });
});

describe("Audit of all other stages for checklist deadlocks", () => {
  it("prevents stale 'pending' flags from deadlocking operational stages 05, 06, 07, 08 while still honoring explicit 'blocked'", () => {
    const operationalStages = [
      "stage_5_scouting",
      "stage_6_inspection",
      "stage_7_data_entry",
      "stage_8_valuation",
    ] as const;

    for (const stageKey of operationalStages) {
      const stalePending = CUSTOMS_STAGE_DEFINITIONS[stageKey].defaultChecklist.map((d) => ({
        id: d.id,
        label: d.label,
        isRequired: d.isRequired,
        status: "pending",
      }));

      const derived = deriveStageChecklist(stageKey, {
        shipment: makeShipment({ status: "customs_in_progress" }),
        stageStatus: "completed",
        referenceNumber: "REF-100",
        outcome: "تم الإجراء بنجاح",
        stageData: { checklist: stalePending },
        existingChecklist: stalePending,
        isCompleting: true,
      });

      assert.equal(
        validateDerivedStageChecklist(derived).valid,
        true,
        `${stageKey} should not deadlock on stale 'pending' items when completing`,
      );
      assert.ok(
        derived.every((i) => i.status === "completed"),
        `${stageKey} items should auto-tick to 'completed'`,
      );

      // Explicit manual block must still block completion
      const withBlock = stalePending.map((item, idx) =>
        idx === 0 ? { ...item, status: "blocked" } : item,
      );
      const blockedDerived = deriveStageChecklist(stageKey, {
        shipment: makeShipment({ status: "customs_in_progress" }),
        stageStatus: "completed",
        existingChecklist: withBlock,
        isCompleting: true,
      });
      assert.equal(
        validateDerivedStageChecklist(blockedDerived).valid,
        false,
        `${stageKey} must still refuse completion when an item is explicitly blocked`,
      );
    }
  });

  it("derives stage_4_type_procedures from shipment_regulatory_procedures approvals", () => {
    const unapprovedProcs: ShipmentRegulatoryProcedure[] = [
      {
        id: "rp1",
        shipment_id: "ship-1",
        procedure_code: "food_safety_authority",
        authority_name_ar: "سلامة الغذاء",
        status: "in_progress",
        reference_number: null,
        sample_taken: false,
        inspector_name: null,
        notes: null,
        assigned_to: null,
        completed_by: null,
        completed_at: null,
        created_by: null,
        created_at: "2026-04-01T10:00:00Z",
        updated_at: "2026-04-01T10:00:00Z",
      },
    ];

    const blocked = deriveStageChecklist("stage_4_type_procedures", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      regulatoryProcedures: unapprovedProcs,
      stageStatus: "completed",
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(blocked).valid, false);

    const approved = deriveStageChecklist("stage_4_type_procedures", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      regulatoryProcedures: [{ ...unapprovedProcs[0], status: "approved", sample_taken: true }],
      stageStatus: "completed",
      existingChecklist: CUSTOMS_STAGE_DEFINITIONS.stage_4_type_procedures.defaultChecklist.map(
        (d) => ({ id: d.id, status: "pending" }),
      ),
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(approved).valid, true);
  });

  it("derives stage_9_fees_payments from authoritative financial summary and never deadlocks once settled", () => {
    const unpaidSummary = {
      assessed_customs_obligation: 50000,
      remaining_customs_obligation: 50000,
      pending_direct_customs_payments: 0,
      outstanding_balance_to_out: 12500,
      is_financial_settlement_complete: false,
    } as unknown as ShipmentFinancialSummary;

    const blocked = deriveStageChecklist("stage_9_fees_payments", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      financialSummary: unpaidSummary,
      isFinancialGateSatisfied: false,
      stageStatus: "completed",
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(blocked).valid, false);

    const settledSummary = {
      assessed_customs_obligation: 50000,
      remaining_customs_obligation: 0,
      pending_direct_customs_payments: 0,
      outstanding_balance_to_out: 0,
      is_financial_settlement_complete: true,
    } as unknown as ShipmentFinancialSummary;

    const passed = deriveStageChecklist("stage_9_fees_payments", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      financialSummary: settledSummary,
      isFinancialGateSatisfied: true,
      stageStatus: "completed",
      existingChecklist: CUSTOMS_STAGE_DEFINITIONS.stage_9_fees_payments.defaultChecklist.map(
        (d) => ({ id: d.id, status: "pending" }),
      ),
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(passed).valid, true);
  });

  it("requires release permit for stage_10_clearance_release without blocking on decoupled port exit or delivery", () => {
    const missingPermit = deriveStageChecklist("stage_10_clearance_release", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      stageStatus: "completed",
      referenceNumber: "",
      stageData: {},
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(missingPermit).valid, false);
    assert.match(
      validateDerivedStageChecklist(missingPermit).error || "",
      /إذن الإفراج الجمركي النهائي/,
    );

    const withPermitBeforeExit = deriveStageChecklist("stage_10_clearance_release", {
      shipment: makeShipment({ status: "customs_in_progress" }),
      stageStatus: "completed",
      referenceNumber: "REL-2026-999",
      stageData: {
        release_permit_number: "REL-2026-999",
        checklist: CUSTOMS_STAGE_DEFINITIONS.stage_10_clearance_release.defaultChecklist.map(
          (d) => ({ id: d.id, status: "pending" }),
        ),
      },
      isCompleting: true,
    });
    assert.equal(validateDerivedStageChecklist(withPermitBeforeExit).valid, true);
    const unified = toUnifiedChecklistItems(withPermitBeforeExit);
    assert.equal(unified.find((i) => i.id === "chk_release_permit")?.isCompleted, true);
    assert.equal(unified.find((i) => i.id === "chk_cargo_exit")?.isCompleted, false);
    assert.equal(unified.find((i) => i.id === "chk_customer_delivery")?.isCompleted, false);
  });
});

describe("Customer shipment journey Form 46 parity with Admin", () => {
  function makeCustomerJourney000057(mode: "full_public_fields" | "approved_ref_fallback" | "completed_status_only"): CustomerCustomsJourney {
    const statuses: Array<[CustomsStageKey, number, CustomerCustomsStage["status"], boolean]> = [
      ["stage_1_intake", 1, "completed", true],
      ["stage_2_pricing", 2, "completed", true],
      ["stage_3_nafeza_acid", 3, "completed", true],
      ["stage_4_form_46", 4, "completed", true],
      ["stage_5_scouting", 5, "completed", true],
      ["stage_6_inspection", 6, "completed", true],
      ["stage_4_type_procedures", 7, "not_applicable", false],
      ["stage_7_data_entry", 8, "completed", true],
      ["stage_8_valuation", 9, "completed", true],
      ["stage_9_fees_payments", 10, "in_progress", true],
      ["stage_10_clearance_release", 11, "pending", true],
    ];

    const stages: CustomerCustomsStage[] = statuses.map(([key, order, status, isApplicable]) => {
      const def = CUSTOMS_STAGE_DEFINITIONS[key];
      const isForm46 = key === "stage_4_form_46";
      return {
        key,
        order,
        title: def.title,
        shortDescription: def.shortDescription,
        customerDescription: def.customerVisibleDescription,
        status,
        isApplicable,
        completedAt: status === "completed" ? "2026-12-07T20:00:00Z" : null,
        isCurrentActive: key === "stage_9_fees_payments",
        isWaitingForCustomer: false,
        customerActionRequired: null,
        approvedPublicReference:
          isForm46 && mode !== "completed_status_only" ? "رقم 46: 1111-111-111" : null,
        referenceNumber:
          isForm46 && mode === "full_public_fields" ? "1111-111-111" : null,
        publicStageData:
          isForm46 && mode === "full_public_fields"
            ? { declaration_46_number: "1111-111-111" }
            : null,
      };
    });

    return {
      shipmentId: "ship-1",
      goodsCategory: "industrial",
      categoryLabel: "شحنة صناعية",
      stages,
      activeStageKey: "stage_9_fees_payments",
      activeStageTitle: CUSTOMS_STAGE_DEFINITIONS.stage_9_fees_payments.title,
      completedStagesCount: 8,
      applicableStagesCount: 10,
      progressPercentage: 80,
      isFullyCleared: false,
      primaryActionRequired: null,
    };
  }

  const approvedPricing = {
    id: "p1",
    shipment_id: "ship-1",
    status: "customer_approved",
    estimated_min_price: 10000,
    estimated_max_price: 15000,
    final_price: 12500,
    currency: "EGP",
    customer_approved_at: "2026-12-07T18:00:00Z",
  } as unknown as ShipmentPricing;

  const validAcid = {
    id: "a1",
    shipment_id: "ship-1",
    status: "issued",
    acid_number: "1234567890123456789",
  } as unknown as ShipmentAcid;

  it("carries Form 46 through CustomerCustomsJourney so Station 04 completes, رقم 46 is visible, and Station 06 matches Admin Stage 09", () => {
    const tenStage = buildAuthoritativeTenStageJourney({
      shipment: makeShipment({ status: "customs_in_progress" }),
      pricing: approvedPricing,
      acid: validAcid,
      documents: makeApprovedFinalDocs(),
      customerJourney: makeCustomerJourney000057("full_public_fields"),
      isCustomerView: true,
    });
    const sevenStations = buildCustomerSevenStationJourney(tenStage);

    const stage04 = tenStage.stages.find((s) => s.key === "04_documents");
    assert.equal(tenStage.currentStageNumber, "09");
    assert.equal(tenStage.completedCount, 8);
    assert.equal(stage04?.status, "completed");
    assert.equal(stage04?.form46SubProcess?.referenceNumber, "1111-111-111");
    assert.equal(stage04?.form46SubProcess?.notes, null);
    assert.equal(stage04?.form46SubProcess?.completedBy, null);
    assert.equal(stage04?.checklist, undefined);

    const station04 = sevenStations.stations.find((s) => s.number === "04");
    const station05 = sevenStations.stations.find((s) => s.number === "05");
    const station06 = sevenStations.stations.find((s) => s.number === "06");
    assert.equal(station04?.status, "completed");
    assert.match(station04?.metaInfo || "", /1111-111-111/);
    assert.equal(station05?.status, "completed");
    assert.equal(station06?.isCurrent, true);
    assert.equal(sevenStations.currentStationNumber, "06");
    assert.equal(sevenStations.completedCount, 5);
  });

  it("falls back to parsing approvedPublicReference for رقم 46 and respects completed stage_4_form_46 status", () => {
    const fallbackTen = buildAuthoritativeTenStageJourney({
      shipment: makeShipment({ status: "customs_in_progress" }),
      pricing: approvedPricing,
      acid: validAcid,
      documents: makeApprovedFinalDocs(),
      customerJourney: makeCustomerJourney000057("approved_ref_fallback"),
      isCustomerView: true,
    });
    const fallbackS4 = fallbackTen.stages.find((s) => s.key === "04_documents");
    assert.equal(fallbackS4?.status, "completed");
    assert.equal(fallbackS4?.form46SubProcess?.referenceNumber, "1111-111-111");
    assert.equal(fallbackTen.currentStageNumber, "09");

    const statusOnlyTen = buildAuthoritativeTenStageJourney({
      shipment: makeShipment({ status: "customs_in_progress" }),
      pricing: approvedPricing,
      acid: validAcid,
      documents: makeApprovedFinalDocs(),
      customerJourney: makeCustomerJourney000057("completed_status_only"),
      isCustomerView: true,
    });
    const statusOnlyS4 = statusOnlyTen.stages.find((s) => s.key === "04_documents");
    assert.equal(statusOnlyS4?.status, "completed");
    assert.equal(statusOnlyTen.currentStageNumber, "09");
  });
});
