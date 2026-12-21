import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  buildAuthoritativeTenStageJourney,
  buildCustomerSevenStationJourney,
} from "@/lib/shipments/canonical-journey-adapter";
import { TenStageTimeline } from "@/components/shipments/ten-stage-timeline";
import { CustomerSevenStationTimeline } from "@/components/shipments/customer-seven-station-timeline";
import type {
  AuthoritativeStageNumber,
  CustomerStationNumber,
  CustomsStageKey,
  ShipmentCustomsJourney,
} from "@/types/journey";

type StageRow = ShipmentCustomsJourney["stages"][number];
import type { DocumentItem, Shipment, ShipmentAcid, ShipmentPricing } from "@/types";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function makeStageRow(
  key: CustomsStageKey,
  order: number,
  status: StageRow["status"],
  extra: Partial<StageRow> = {},
): StageRow {
  return {
    id: `row-${key}`,
    shipment_id: "ship-stepper-1",
    stage_key: key,
    stage_order: order,
    status,
    is_applicable: true,
    expected_role: "admin",
    role_confirmed: true,
    reference_number: null,
    outcome: null,
    notes: null,
    rejection_or_delay_reason: null,
    assigned_to: null,
    completed_at: status === "completed" ? "2026-12-20T10:00:00.000Z" : null,
    completed_by: status === "completed" ? "admin-1" : null,
    stage_data: {},
    checklist: [],
    created_at: "2026-12-15T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    updated_by: null,
    ...extra,
  };
}

function makeBaseShipment(overrides: Partial<Shipment> = {}): Shipment {
  return {
    id: "ship-stepper-1",
    reference_number: "OUT-2026-000101",
    customer_id: "cust-1",
    company_id: "comp-1",
    goods_category: "industrial",
    port_of_arrival: "الإسكندرية",
    country_of_origin: "الصين",
    goods_description: "معدات صناعية",
    status: "customs_in_progress",
    created_at: "2026-12-15T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  } as Shipment;
}

function makeApprovedFinalDocs(): DocumentItem[] {
  return [
    "commercial_invoice",
    "packing_list",
    "bill_of_lading",
    "certificate_of_origin",
  ].map((docType, idx) => ({
    id: `doc-${idx}`,
    shipment_id: "ship-stepper-1",
    customer_id: "cust-1",
    company_id: "comp-1",
    document_type: docType,
    title: docType,
    file_name: `${docType}.pdf`,
    file_path: `cust-1/${docType}.pdf`,
    file_url: null,
    file_size: 1024,
    mime_type: "application/pdf",
    status: "approved",
    created_at: "2026-12-16T10:00:00.000Z",
    updated_at: "2026-12-16T10:00:00.000Z",
  })) as DocumentItem[];
}

function makePricing(overrides: Partial<ShipmentPricing> = {}): ShipmentPricing {
  return {
    id: "pricing-1",
    shipment_id: "ship-stepper-1",
    estimated_min_price: 10000,
    estimated_max_price: 15000,
    final_price: 12000,
    currency: "EGP",
    status: "customer_approved",
    approval_type: "final_fixed",
    customer_approved_at: "2026-12-15T12:00:00.000Z",
    created_at: "2026-12-15T10:30:00.000Z",
    updated_at: "2026-12-15T12:00:00.000Z",
    ...overrides,
  } as ShipmentPricing;
}

function makeAcid(): ShipmentAcid {
  return {
    id: "acid-1",
    shipment_id: "ship-stepper-1",
    acid_number: "1234567890123456789",
    status: "issued",
    created_at: "2026-12-16T08:00:00.000Z",
    updated_at: "2026-12-16T08:00:00.000Z",
  } as ShipmentAcid;
}

function buildJourneyFixture(mode: "in_progress" | "complete" | "awaiting_approval") {
  const acid = mode === "awaiting_approval" ? null : makeAcid();
  const docs = mode === "awaiting_approval" ? [] : makeApprovedFinalDocs();

  if (mode === "awaiting_approval") {
    const shipment = makeBaseShipment({ status: "awaiting_pricing" });
    const pricing = makePricing({
      status: "proposed",
      final_price: null,
      approval_type: null,
      customer_approved_at: null,
    });
    const journey = {
      shipment_id: shipment.id,
      goods_category: "industrial",
      applicable_procedures: [],
      stages: [
        makeStageRow("stage_1_intake", 1, "completed"),
        makeStageRow("stage_2_pricing", 2, "awaiting_external_response"),
      ],
    } as unknown as ShipmentCustomsJourney;

    const ten = buildAuthoritativeTenStageJourney({
      shipment,
      pricing,
      documents: docs,
      acid,
      journey,
      isCustomerView: false,
    });
    return { ten, seven: buildCustomerSevenStationJourney(ten) };
  }

  if (mode === "complete") {
    const shipment = makeBaseShipment({ status: "delivered" });
    const pricing = makePricing();
    const journey = {
      shipment_id: shipment.id,
      goods_category: "industrial",
      applicable_procedures: [],
      stages: [
        makeStageRow("stage_1_intake", 1, "completed"),
        makeStageRow("stage_2_pricing", 2, "completed"),
        makeStageRow("stage_3_nafeza_acid", 3, "completed"),
        makeStageRow("stage_4_form_46", 4, "completed", {
          reference_number: "46-123456",
          stage_data: { declaration_46_number: "46-123456" },
        }),
        makeStageRow("stage_4_type_procedures", 4, "not_applicable", { is_applicable: false }),
        makeStageRow("stage_5_scouting", 5, "completed"),
        makeStageRow("stage_6_inspection", 6, "completed"),
        makeStageRow("stage_7_data_entry", 7, "completed"),
        makeStageRow("stage_8_valuation", 8, "completed"),
        makeStageRow("stage_9_fees_payments", 9, "completed", {
          stage_data: { settlement_status: "settled", legacy_financial_resolution: "exempt_terminal_shipment" },
        }),
        makeStageRow("stage_10_clearance_release", 10, "completed", {
          reference_number: "REL-2026-01",
        }),
      ],
    } as unknown as ShipmentCustomsJourney;

    const ten = buildAuthoritativeTenStageJourney({
      shipment,
      pricing,
      documents: docs,
      acid,
      journey,
      isCustomerView: false,
    });
    return { ten, seven: buildCustomerSevenStationJourney(ten) };
  }

  // in_progress: stages 01–04 completed, stage 05 active
  const shipment = makeBaseShipment({ status: "customs_in_progress" });
  const pricing = makePricing();
  const journey = {
    shipment_id: shipment.id,
    goods_category: "industrial",
    applicable_procedures: [],
    stages: [
      makeStageRow("stage_1_intake", 1, "completed"),
      makeStageRow("stage_2_pricing", 2, "completed"),
      makeStageRow("stage_3_nafeza_acid", 3, "completed"),
      makeStageRow("stage_4_form_46", 4, "completed", {
        reference_number: "46-123456",
        stage_data: { declaration_46_number: "46-123456" },
      }),
      makeStageRow("stage_4_type_procedures", 4, "not_applicable", { is_applicable: false }),
      makeStageRow("stage_5_scouting", 5, "in_progress"),
      makeStageRow("stage_6_inspection", 6, "pending"),
      makeStageRow("stage_7_data_entry", 7, "pending"),
      makeStageRow("stage_8_valuation", 8, "pending"),
      makeStageRow("stage_9_fees_payments", 9, "pending"),
      makeStageRow("stage_10_clearance_release", 10, "pending"),
    ],
  } as unknown as ShipmentCustomsJourney;

  const ten = buildAuthoritativeTenStageJourney({
    shipment,
    pricing,
    documents: docs,
    acid,
    journey,
    isCustomerView: false,
  });
  return { ten, seven: buildCustomerSevenStationJourney(ten) };
}

describe("Part C1 — Admin 10-stage clickable horizontal stepper", () => {
  it("renders all 3 shipment states with distinct step markers and accurate default panels", () => {
    const inProgress = buildJourneyFixture("in_progress").ten;
    const inProgressHtml = renderToStaticMarkup(
      React.createElement(TenStageTimeline, {
        journey: inProgress,
        onSelectStage: () => {},
        isAdmin: true,
      }),
    );
    assert.match(inProgressHtml, /ship-stepper__scroll/);
    assert.match(inProgressHtml, /ship-stepper__track--10/);
    assert.match(inProgressHtml, /ship-stepper__marker--completed/);
    assert.match(inProgressHtml, /ship-stepper__marker--current/);
    assert.match(inProgressHtml, /ship-stepper__marker--pending/);
    assert.match(inProgressHtml, /data-stage-panel="05"/);
    assert.equal((inProgressHtml.match(/class="ship-stepper__connector/g) || []).length, 9);

    const complete = buildJourneyFixture("complete").ten;
    assert.equal(complete.isCompleted, true);
    assert.equal(complete.currentStageNumber, "10");
    const completeHtml = renderToStaticMarkup(
      React.createElement(TenStageTimeline, {
        journey: complete,
        onSelectStage: () => {},
        isAdmin: true,
      }),
    );
    assert.match(completeHtml, /data-stage-panel="10"/);
    assert.doesNotMatch(completeHtml, /data-stage-panel="01"/);
    assert.match(completeHtml, /اكتملت جميع المراحل بنجاح/);

    const awaiting = buildJourneyFixture("awaiting_approval").ten;
    assert.equal(awaiting.currentStageNumber, "02");
    const awaitingHtml = renderToStaticMarkup(
      React.createElement(TenStageTimeline, {
        journey: awaiting,
        onSelectStage: () => {},
        isAdmin: true,
      }),
    );
    assert.match(awaitingHtml, /ship-stepper__marker--warning/);
    assert.match(awaitingHtml, /ship-stepper__marker--current-ring/);
    assert.match(awaitingHtml, /data-stage-panel="02"/);
    assert.match(awaitingHtml, /بانتظار موافقة العميل/);
  });

  it("shows each stage's own details in the inline panel when selected (01..10)", () => {
    const journey = buildJourneyFixture("in_progress").ten;
    const stageNumbers: AuthoritativeStageNumber[] = [
      "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
    ];

    for (const num of stageNumbers) {
      const stage = journey.stages.find((s) => s.number === num)!;
      const html = renderToStaticMarkup(
        React.createElement(TenStageTimeline, {
          journey,
          selectedStageNumber: num,
          onSelectStage: () => {},
          isAdmin: true,
        }),
      );
      assert.ok(html.includes(`data-stage-panel="${num}"`), `Missing panel for stage ${num}`);
      assert.ok(html.includes(stage.shortDescription), `Missing description for stage ${num}`);
    }
  });
});

describe("Part C2 — Customer 7-station clickable horizontal stepper", () => {
  it("renders all 3 states accurately, keeps station 06 grouping, and hides admin-only controls", () => {
    const inProgress = buildJourneyFixture("in_progress").seven;
    const station06 = inProgress.stations.find((s) => s.number === "06")!;
    assert.deepEqual(station06.underlyingStageNumbers, ["08", "09"]);

    const inProgressHtml = renderToStaticMarkup(
      React.createElement(CustomerSevenStationTimeline, {
        journey: inProgress,
        onSelectStation: () => {},
      }),
    );
    assert.match(inProgressHtml, /ship-stepper__scroll/);
    assert.match(inProgressHtml, /ship-stepper__track--7/);
    assert.match(inProgressHtml, /ship-stepper__marker--completed/);
    assert.match(inProgressHtml, /ship-stepper__marker--current/);
    assert.match(inProgressHtml, /ship-stepper__marker--pending/);
    assert.match(inProgressHtml, /data-station-panel="05"/);
    assert.equal((inProgressHtml.match(/class="ship-stepper__connector/g) || []).length, 6);

    const complete = buildJourneyFixture("complete").seven;
    assert.equal(complete.isCompleted, true);
    assert.equal(complete.currentStationNumber, "07");
    const completeHtml = renderToStaticMarkup(
      React.createElement(CustomerSevenStationTimeline, {
        journey: complete,
        onSelectStation: () => {},
      }),
    );
    assert.match(completeHtml, /data-station-panel="07"/);
    assert.doesNotMatch(completeHtml, /data-station-panel="01"/);

    const awaiting = buildJourneyFixture("awaiting_approval").seven;
    const awaitingHtml = renderToStaticMarkup(
      React.createElement(CustomerSevenStationTimeline, {
        journey: awaiting,
        onSelectStation: () => {},
      }),
    );
    assert.match(awaitingHtml, /ship-stepper__marker--warning/);
    assert.match(awaitingHtml, /data-station-panel="02"/);
    assert.match(awaitingHtml, /إكمال الإجراء المطلوب/);

    // Check every station 01..07 and confirm zero admin-only labels leak
    const stationNumbers: CustomerStationNumber[] = ["01", "02", "03", "04", "05", "06", "07"];
    for (const num of stationNumbers) {
      const st = inProgress.stations.find((s) => s.number === num)!;
      const html = renderToStaticMarkup(
        React.createElement(CustomerSevenStationTimeline, {
          journey: inProgress,
          selectedStationNumber: num,
          onSelectStation: () => {},
        }),
      );
      assert.ok(html.includes(`data-station-panel="${num}"`), `Missing panel for station ${num}`);
      assert.ok(html.includes(st.customerDescription), `Missing customerDescription for station ${num}`);
      assert.doesNotMatch(html, /إدارة وتحديث المرحلة|بنود التدقيق|إدارة العمليات/);
      if (num === "06") {
        assert.match(html, /التثمين والتسوية المالية/);
      }
    }
  });
});

describe("Part C3 — Header accuracy, preserved save actions, and horizontal mobile CSS", () => {
  it("shows 'مكتملة' in admin, customer, and scout headers when completed and keeps save actions wired", () => {
    const admin = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
    assert.match(admin, /authoritativeJourney\.isCompleted[\s\S]*?>مكتملة</);
    assert.match(admin, /st\.number === authoritativeJourney\.currentStageNumber/);
    assert.match(admin, /canOpenStage=\{\(stage\) => canViewPricing \|\| stage\.key !== "02_pricing"\}/);
    for (const sym of [
      "submitPriceEstimateAction",
      "adminSetFinalPriceAction",
      "AdminStageDetailModal",
    ]) {
      assert.ok(admin.includes(sym), `AdminShipmentDetails missing ${sym}`);
    }

    const customer = readRepoFile("src/components/shipments/shipment-details-view.tsx");
    assert.match(customer, /customerSevenStations\.isCompleted[\s\S]*?>مكتملة</);
    assert.match(customer, /st\.number === customerSevenStations\.currentStationNumber/);
    for (const sym of [
      "customerApproveEstimateAction",
      "customerRequestNegotiationAction",
      "customerApproveFinalPriceAction",
      "customerUploadShipmentDocumentAction",
      "CustomerStageDetailModal",
    ]) {
      assert.ok(customer.includes(sym), `ShipmentDetailsView missing ${sym}`);
    }

    const scout = readRepoFile("src/components/shipments/scout-shipment-details.tsx");
    assert.match(scout, /authoritativeJourney\.isCompleted\s*\?\s*"مكتملة"/);
    assert.match(scout, /formattedCurrentStageTitle/);
  });

  it("keeps mobile steppers horizontal & scrollable with snap and all 4 semantic marker states", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(css, /\.ship-stepper__scroll\s*\{[\s\S]*?overflow-x:\s*auto;/);
    assert.match(css, /\.ship-stepper__marker--completed\s*\{[\s\S]*?var\(--color-success\)/);
    assert.match(css, /\.ship-stepper__marker--current\s*\{[\s\S]*?var\(--color-accent\)/);
    assert.match(css, /\.ship-stepper__marker--warning[\s\S]*?var\(--color-warning\)/);
    assert.match(css, /\.ship-stepper__marker--pending\s*\{[\s\S]*?var\(--color-text-muted\)/);
    assert.match(css, /@media\s*\(max-width:\s*1024px\)\s*\{[\s\S]*?\.ship-stepper__track--10\s*\{[\s\S]*?flex-wrap:\s*nowrap;/);
    assert.match(css, /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.ship-stepper__track--7\s*\{[\s\S]*?flex-wrap:\s*nowrap;/);
  });
});
