import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

import { buildAuthoritativeTenStageJourney } from "../shipments/canonical-journey-adapter";
import { resolveMissingShipmentDisplayNames } from "../shipments/display-names";
import { UNAUTHORIZED_ACTION_ERROR } from "../auth/guards";
import {
  submitPriceEstimateAction,
  adminSetFinalPriceAction,
  adminRecordCustomerPriceApprovalAction,
} from "../shipments/pricing-actions";
import { ScoutShipmentDetails } from "@/components/shipments/scout-shipment-details";
import { AdminShipmentDetails } from "@/components/shipments/admin-shipment-details";
import type {
  Company,
  Customer,
  Shipment,
  ShipmentAcid,
  ShipmentCustomsJourney,
  ShipmentPricing,
  UserRole,
} from "@/types";

const MOCK_ROUTER: AppRouterInstance = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: "test",
};

function renderWithNextContexts(element: React.ReactElement, pathname = "/shipments/ship-83"): string {
  return renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: MOCK_ROUTER },
      React.createElement(
        PathnameContext.Provider,
        { value: pathname },
        React.createElement(
          SearchParamsContext.Provider,
          { value: new URLSearchParams() },
          element,
        ),
      ),
    ),
  );
}

function makeShipment(overrides: Partial<Shipment> = {}): Shipment {
  return {
    id: "ship-83",
    company_id: "comp-nile",
    customer_id: "cust-nile",
    created_by: "cust-nile",
    reference_number: "OUT-2026-000083",
    status: "awaiting_shipment_documents",
    supplier_name: "Global Supplier",
    country_of_origin: "الصين",
    port_of_arrival: "ميناء الإسكندرية",
    goods_description: "معدات صناعية",
    goods_category: "industrial",
    packages_count: 10,
    package_type: "كرتونة",
    gross_weight: 500,
    notes: null,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-10T10:00:00Z",
    ...overrides,
  };
}

function makeCompany(): Company {
  return {
    id: "comp-nile",
    name: "[LOADTEST] شركة النيل للاستيراد والتصدير",
    commercial_registration_number: "123456",
    tax_card_number: "TX-123",
    import_card_number: "IM-123",
    vat_number: "VT-123",
    address: "القاهرة",
    phone: "01000000000",
    email: "nile@example.com",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeCustomer(): Customer {
  return {
    id: "cust-nile",
    full_name: "أحمد محمود",
    email: "ahmed@example.com",
    phone: "01000000001",
    avatar_url: null,
    role: "customer",
    is_active: true,
    company_id: "comp-nile",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeAcid(): ShipmentAcid {
  return {
    id: "acid-83",
    shipment_id: "ship-83",
    acid_number: "1234567890123456789",
    status: "issued",
    notes: null,
    issued_at: "2026-12-03T00:00:00Z",
    created_by: "admin-1",
    updated_by: "admin-1",
    created_at: "2026-12-02T00:00:00Z",
    updated_at: "2026-12-03T00:00:00Z",
  };
}

function makeApprovedPricing(): ShipmentPricing {
  return {
    id: "pr-83",
    shipment_id: "ship-83",
    estimated_min_price: 5000,
    estimated_max_price: 8000,
    final_price: 6500,
    currency: "EGP",
    status: "customer_approved",
    created_by: "admin-1",
    updated_by: "cust-nile",
    customer_approved_at: "2026-12-02T12:00:00Z",
    customer_approved_by: "cust-nile",
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-02T12:00:00Z",
  };
}

function makeStageJourney(stage2Status: "completed" | "in_progress" | "pending"): ShipmentCustomsJourney {
  return {
    shipment_id: "ship-83",
    goods_category: "industrial",
    applicable_procedures: ["general_customs_procedure"],
    regulatory_procedures: [],
    classification_notes: null,
    classification_reviewed_at: "2026-12-01T11:00:00Z",
    classification_reviewed_by: "admin-1",
    classification_reviewed_by_name: "Admin",
    history: [],
    activeStageKey: stage2Status === "completed" ? "stage_4_form_46" : "stage_2_pricing",
    nextStageKey: stage2Status === "completed" ? "stage_5_scouting" : "stage_3_nafeza_acid",
    completedStagesCount: stage2Status === "completed" ? 3 : 1,
    applicableStagesCount: 9,
    progressPercentage: stage2Status === "completed" ? 33 : 11,
    isFullyCleared: false,
    stages: [
      {
        id: "st-1",
        shipment_id: "ship-83",
        stage_key: "stage_1_intake",
        stage_order: 1,
        expected_role: "data_entry",
        is_applicable: true,
        status: "completed",
        assigned_to: null,
        role_confirmed: true,
        outcome: "مكتملة",
        reference_number: null,
        notes: null,
        rejection_or_delay_reason: null,
        stage_data: {},
        completed_at: "2026-12-01T11:00:00Z",
        completed_by: "admin-1",
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T11:00:00Z",
        updated_by: "admin-1",
        checklist: [],
      },
      {
        id: "st-2",
        shipment_id: "ship-83",
        stage_key: "stage_2_pricing",
        stage_order: 2,
        expected_role: "admin",
        is_applicable: true,
        status: stage2Status,
        assigned_to: null,
        role_confirmed: true,
        outcome: stage2Status === "completed" ? "تم اعتماد التسعير" : "قيد التسعير",
        reference_number: null,
        notes: null,
        rejection_or_delay_reason: null,
        stage_data: {},
        completed_at: stage2Status === "completed" ? "2026-12-02T12:00:00Z" : null,
        completed_by: stage2Status === "completed" ? "cust-nile" : null,
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-02T12:00:00Z",
        updated_by: "admin-1",
        checklist: [],
      },
      {
        id: "st-3",
        shipment_id: "ship-83",
        stage_key: "stage_3_nafeza_acid",
        stage_order: 3,
        expected_role: "admin",
        is_applicable: true,
        status: stage2Status === "completed" ? "completed" : "pending",
        assigned_to: null,
        role_confirmed: true,
        outcome: stage2Status === "completed" ? "مكتملة" : null,
        reference_number: "1234567890123456789",
        notes: null,
        rejection_or_delay_reason: null,
        stage_data: {},
        completed_at: stage2Status === "completed" ? "2026-12-03T12:00:00Z" : null,
        completed_by: stage2Status === "completed" ? "admin-1" : null,
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-03T12:00:00Z",
        updated_by: "admin-1",
        checklist: [],
      },
      {
        id: "st-5",
        shipment_id: "ship-83",
        stage_key: "stage_5_scouting",
        stage_order: 5,
        expected_role: "scout",
        is_applicable: true,
        status: "pending",
        assigned_to: "scout-1",
        assigned_to_name: "محمود السيد",
        role_confirmed: false,
        outcome: null,
        reference_number: null,
        notes: null,
        rejection_or_delay_reason: null,
        stage_data: {},
        completed_at: null,
        completed_by: null,
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-03T12:00:00Z",
        updated_by: "admin-1",
        checklist: [],
      },
    ],
  };
}

describe("Role-independent Stage 02 derivation", () => {
  it("keeps OUT-2026-000083 at stage 04 for scout (pricing: null) identically to admin (pricing loaded)", () => {
    const shipment = makeShipment();
    const acid = makeAcid();
    const journey = makeStageJourney("completed");

    const adminJourney = buildAuthoritativeTenStageJourney({
      shipment,
      documents: [],
      pricing: makeApprovedPricing(),
      pricingHistory: [],
      invoiceReviews: [],
      acid,
      stageHistory: [],
      journey,
    });

    const scoutJourney = buildAuthoritativeTenStageJourney({
      shipment,
      documents: [],
      pricing: null,
      pricingHistory: [],
      invoiceReviews: [],
      acid,
      stageHistory: [],
      journey,
    });

    assert.equal(adminJourney.currentStageNumber, "04");
    assert.equal(scoutJourney.currentStageNumber, "04");
    assert.equal(
      scoutJourney.stages.find((s) => s.key === "02_pricing")?.status,
      "completed",
    );
    assert.equal(
      scoutJourney.stages.find((s) => s.key === "03_invoice_nafeza")?.status,
      "completed",
    );
    assert.deepEqual(
      scoutJourney.stages.map((s) => ({ n: s.number, status: s.status })),
      adminJourney.stages.map((s) => ({ n: s.number, status: s.status })),
    );
  });

  it("infers stage 02 complete when pricing is null, stage_2_pricing is pending, and shipment is post-pricing", () => {
    const shipment = makeShipment({ status: "awaiting_shipment_documents" });
    const scoutJourney = buildAuthoritativeTenStageJourney({
      shipment,
      documents: [],
      pricing: null,
      pricingHistory: [],
      invoiceReviews: [],
      acid: makeAcid(),
      stageHistory: [],
      journey: makeStageJourney("pending"),
    });

    assert.equal(scoutJourney.currentStageNumber, "04");
    assert.equal(
      scoutJourney.stages.find((s) => s.key === "02_pricing")?.status,
      "completed",
    );
  });

  it("preserves Defect #2: open negotiation keeps stage 02 active for both admin and scout", () => {
    const shipment = makeShipment({ status: "awaiting_shipment_documents" });
    const openPricing: ShipmentPricing = {
      ...makeApprovedPricing(),
      status: "negotiation_requested",
      final_price: null,
      customer_approved_at: null,
    };
    const openJourneyRows = makeStageJourney("in_progress");

    const adminJourney = buildAuthoritativeTenStageJourney({
      shipment,
      documents: [],
      pricing: openPricing,
      pricingHistory: [],
      invoiceReviews: [],
      acid: makeAcid(),
      stageHistory: [],
      journey: openJourneyRows,
    });

    const scoutJourney = buildAuthoritativeTenStageJourney({
      shipment,
      documents: [],
      pricing: null,
      pricingHistory: [],
      invoiceReviews: [],
      acid: makeAcid(),
      stageHistory: [],
      journey: openJourneyRows,
    });

    assert.equal(adminJourney.currentStageNumber, "02");
    assert.equal(scoutJourney.currentStageNumber, "02");
  });
});

describe("Scout role-scoped shipment details view", () => {
  it("renders only the read-only header (accurate stage 04) and assigned Stage 05 scouting form with zero pricing or admin controls", () => {
    const html = renderWithNextContexts(
      React.createElement(ScoutShipmentDetails, {
        shipment: makeShipment(),
        company: makeCompany(),
        customer: makeCustomer(),
        documents: [],
        acid: makeAcid(),
        invoiceReviews: [],
        stageHistory: [],
        journey: makeStageJourney("completed"),
        currentUserId: "scout-1",
      }),
    );

    // Header + accurate current stage
    assert.match(html, /OUT-2026-000083/);
    assert.match(html, /\[LOADTEST\] شركة النيل للاستيراد والتصدير/);
    assert.match(html, /أحمد محمود/);
    assert.match(html, /الصين/);
    assert.match(html, /ميناء الإسكندرية/);
    assert.match(html, /04 —/);

    // Stage 05 scouting form
    assert.match(html, /الكشف الميداني في ساحة الوصول/);
    assert.match(html, /id="scout_stage_status"/);
    assert.match(html, /id="scout_reference_number"/);
    assert.match(html, /id="scout_outcome"/);
    assert.match(html, /id="scout_notes"/);
    assert.match(html, /حفظ وتحديث نتائج الكشف الميداني/);

    // Forbidden admin/pricing content must NEVER appear
    assert.doesNotMatch(html, /تقديم التقدير المالي المبدئي/);
    assert.doesNotMatch(html, /حفظ وإرسال عرض السعر/);
    assert.doesNotMatch(html, /التسعير والفواتير/);
    assert.doesNotMatch(html, /السعر النهائي/);
    assert.doesNotMatch(html, /تسجيل عرض السعر/);
    assert.doesNotMatch(html, /حذف الشحنة/);
    assert.doesNotMatch(html, /إلغاء الشحنة/);
    assert.doesNotMatch(html, /\/customers\//);
  });
});

describe("AdminShipmentDetails pricing UI gating by role", () => {
  function renderDetailsForRole(role: UserRole, pricing: ShipmentPricing | null) {
    return renderWithNextContexts(
      React.createElement(AdminShipmentDetails, {
        shipment: makeShipment({ status: "awaiting_pricing" }),
        company: makeCompany(),
        customer: makeCustomer(),
        documents: [],
        pricing,
        pricingHistory: [],
        invoiceReviews: [],
        acid: null,
        documentReviews: [],
        stageHistory: [],
        externalOperations: [],
        journey: makeStageJourney("in_progress"),
        currentUserRole: role,
        assignableStaff: [],
        dutyEstimate: null,
      }),
    );
  }

  it("shows pricing tab and stage-02 action for admin and manager, hides them for non-pricing roles", () => {
    const adminHtml = renderDetailsForRole("admin", makeApprovedPricing());
    assert.match(adminHtml, /التسعير والفواتير/);
    assert.match(adminHtml, /الاتفاق المالي/);

    const managerHtml = renderDetailsForRole("manager", makeApprovedPricing());
    assert.match(managerHtml, /التسعير والفواتير/);
    assert.match(managerHtml, /الاتفاق المالي/);

    const scoutHtml = renderDetailsForRole("scout", null);
    assert.doesNotMatch(scoutHtml, /التسعير والفواتير/);
    assert.doesNotMatch(scoutHtml, /الاتفاق المالي/);
    assert.doesNotMatch(scoutHtml, /إجراءات المرحلة الحالية \(02\)/);

    const dataEntryHtml = renderDetailsForRole("data_entry", null);
    assert.doesNotMatch(dataEntryHtml, /التسعير والفواتير/);
    assert.doesNotMatch(dataEntryHtml, /الاتفاق المالي/);
  });

  it("gates editable pricing forms in AdminShipmentDetails and AdminStageDetailModal by admin role", () => {
    const detailsSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/shipments/admin-shipment-details.tsx"),
      "utf8",
    );
    const modalSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/shipments/admin-stage-detail-modal.tsx"),
      "utf8",
    );

    assert.match(detailsSrc, /canViewPricing\s*=\s*\n?\s*currentUserRole === "admin" \|\| currentUserRole === "manager"/);
    assert.match(detailsSrc, /canEditPricing\s*=\s*currentUserRole === "admin"/);
    assert.match(detailsSrc, /activeTab === "pricing" && canViewPricing/);
    assert.match(modalSrc, /!canViewPricing \? \(/);
    assert.match(modalSrc, /غير مصرح لك بعرض أو تعديل بيانات التسعير\./);
  });
});

describe("Blocked pricing server actions return explicit unauthorized Arabic error", () => {
  it("returns «غير مصرح لك بهذا الإجراء.» for scout and manager across pricing mutations", async () => {
    for (const role of ["scout", "manager"] as const) {
      const fakeAuth = async () => ({
        id: `${role}-1`,
        companyId: null,
        email: `${role}@example.com`,
        role,
        fullName: role,
        phone: "",
        isActive: true,
      });

      const fd = new FormData();
      fd.set("shipment_id", "ship-83");
      fd.set("estimated_min_price", "1000");
      fd.set("estimated_max_price", "2000");
      fd.set("final_price", "1500");

      const r1 = await submitPriceEstimateAction(fd, { requireRole: fakeAuth });
      assert.equal(r1.success, false);
      assert.equal(r1.error, UNAUTHORIZED_ACTION_ERROR);

      const r2 = await adminSetFinalPriceAction(fd, { requireRole: fakeAuth });
      assert.equal(r2.success, false);
      assert.equal(r2.error, UNAUTHORIZED_ACTION_ERROR);

      const r3 = await adminRecordCustomerPriceApprovalAction(fd, { requireRole: fakeAuth });
      assert.equal(r3.success, false);
      assert.equal(r3.error, UNAUTHORIZED_ACTION_ERROR);
    }
  });
});

describe("Scout list display name enrichment", () => {
  it("replaces missing company/customer values from read-only lookup maps", () => {
    const rows = [
      {
        id: "ship-83",
        company_id: "comp-nile",
        customer_id: "cust-nile",
        company_name: "شركة غير محددة",
        customer_name: null as string | null,
      },
      {
        id: "ship-84",
        company_id: "comp-other",
        customer_id: "cust-other",
        company_name: "شركة موجودة",
        customer_name: "عميل موجود",
      },
    ];

    const enriched = resolveMissingShipmentDisplayNames(rows, {
      companyNames: new Map([["comp-nile", "[LOADTEST] شركة النيل للاستيراد والتصدير"]]),
      customerNames: new Map([["cust-nile", "أحمد محمود"]]),
    });

    assert.equal(enriched[0].company_name, "[LOADTEST] شركة النيل للاستيراد والتصدير");
    assert.equal(enriched[0].customer_name, "أحمد محمود");
    assert.equal(enriched[1].company_name, "شركة موجودة");
    assert.equal(enriched[1].customer_name, "عميل موجود");
  });
});
