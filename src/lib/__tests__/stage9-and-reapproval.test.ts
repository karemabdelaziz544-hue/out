import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  parseStage9SettlementInput,
  buildPreservedStage9TypedData,
  syncStage9SettlementToLedger,
} from "../shipments/stage9-settlement";
import {
  buildAuthoritativeTenStageJourney,
  buildCustomerSevenStationJourney,
} from "../shipments/canonical-journey-adapter";
import { deriveStageChecklist } from "../shipments/stage-checklist";
import { calculateShipmentFinancialSummary } from "../shipments/financial-calculations";
import { formatDateAr, formatTimeAr, APP_TIMEZONE } from "../utils";
import type {
  Shipment,
  ShipmentPricing,
  ShipmentPricingHistoryItem,
  ShipmentCustomsJourney,
  ShipmentAcid,
  DocumentItem,
} from "../../types";
import type {
  ShipmentCustomsObligationRow,
  ShipmentFinancialSummary,
  ShipmentFinancialTransactionRow,
} from "../../types/financial";
import type { VerifiedFinancialActor } from "../shipments/financial-queries";

const REPO_ROOT = path.resolve(process.cwd());
const readRepoFile = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");

const SHIPMENT_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const CUSTOMER_ID = "33333333-3333-4333-8333-333333333333";
const COMPANY_ID = "44444444-4444-4444-8444-444444444444";

const ADMIN_ACTOR: VerifiedFinancialActor = {
  id: ADMIN_ID,
  email: "admin@out.test",
  fullName: "Admin",
  role: "admin",
  isActive: true,
  provisioningStatus: "active",
  companyId: null,
};

function createInMemoryFinancialSupabase(options?: {
  confirmedFinalPrice?: number;
  failInsertOnCategory?: string;
  rpcAvailable?: boolean;
}) {
  const obligations: ShipmentCustomsObligationRow[] = [];
  const transactions: ShipmentFinancialTransactionRow[] = [];
  let idSeq = 1;
  const nextUuid = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(idSeq++).padStart(12, "0")}`;

  const pricing = {
    status: "customer_approved" as const,
    approval_type: "final_fixed" as const,
    final_price: options?.confirmedFinalPrice ?? 5000,
    estimated_min_price: 4000,
    estimated_max_price: 6000,
  };

  const shipments = [
    {
      id: SHIPMENT_ID,
      customer_id: CUSTOMER_ID,
      company_id: COMPANY_ID,
      status: "customs_in_progress",
      reference_number: "OUT-TEST-STAGE9",
    },
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getTable = (name: string): any[] => {
    if (name === "shipments") return shipments;
    if (name === "shipment_customs_obligations") return obligations;
    if (name === "shipment_financial_transactions") return transactions;
    return [];
  };

  const buildQuery = (tableName: string) => {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api: any = {
      select() {
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return api;
      },
      neq(col: string, val: unknown) {
        filters.push((r) => r[col] !== val);
        return api;
      },
      order() {
        return api;
      },
      maybeSingle() {
        const rows = getTable(tableName).filter((r) => filters.every((f) => f(r)));
        return Promise.resolve({ data: rows[0] ? { ...rows[0] } : null, error: null });
      },
      single() {
        const rows = getTable(tableName).filter((r) => filters.every((f) => f(r)));
        return Promise.resolve({ data: rows[0] ? { ...rows[0] } : null, error: null });
      },
      then(resolve: (val: unknown) => void) {
        const rows = getTable(tableName)
          .filter((r) => filters.every((f) => f(r)))
          .map((r) => ({ ...r }));
        resolve({ data: rows, error: null });
      },
      insert(payload: Record<string, unknown>) {
        if (
          tableName === "shipment_financial_transactions" &&
          options?.failInsertOnCategory &&
          payload.entry_category === options.failInsertOnCategory &&
          payload.direction === 1
        ) {
          return {
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: null,
                  error: { code: "23514", message: "SIMULATED_LEDGER_WRITE_FAILURE" },
                }),
            }),
          };
        }

        const nowIso = new Date().toISOString();
        const row: Record<string, unknown> = {
          id: nextUuid(),
          created_at: nowIso,
          updated_at: nowIso,
          is_reversed: false,
          reversed_at: null,
          reversed_by: null,
          ...payload,
        };

        // Mirror Migration 0019 AFTER INSERT trigger for reversals
        if (
          tableName === "shipment_financial_transactions" &&
          row.direction === -1 &&
          row.reversal_of_transaction_id
        ) {
          const orig = transactions.find((t) => t.id === row.reversal_of_transaction_id);
          if (orig) {
            orig.is_reversed = true;
            orig.reversed_at = nowIso;
            orig.reversed_by = String(row.created_by || ADMIN_ID);
          }
        }

        getTable(tableName).push(row);
        return {
          select: () => ({
            single: () => Promise.resolve({ data: { ...row }, error: null }),
          }),
        };
      },
      update(payload: Record<string, unknown>) {
        const updateFilters: Array<(row: Record<string, unknown>) => boolean> = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updApi: any = {
          eq(col: string, val: unknown) {
            updateFilters.push((r) => r[col] === val);
            return updApi;
          },
          select() {
            return {
              single: () => {
                const target = getTable(tableName).find((r) => updateFilters.every((f) => f(r)));
                if (!target) return Promise.resolve({ data: null, error: { message: "Not found" } });
                Object.assign(target, payload);
                return Promise.resolve({ data: { ...target }, error: null });
              },
            };
          },
        };
        return updApi;
      },
    };
    return api;
  };

  let atomicRpcCalls = 0;

  const supabase = {
    from: (tableName: string) => buildQuery(tableName),
    rpc: async (fnName: string) => {
      if (fnName === "save_stage9_settlement_atomic") {
        atomicRpcCalls++;
        if (!options?.rpcAvailable) {
          return {
            data: null,
            error: {
              code: "PGRST202",
              message: "Could not find the function public.save_stage9_settlement_atomic in the schema cache",
            },
          };
        }
        const summary = calculateShipmentFinancialSummary({
          shipmentId: SHIPMENT_ID,
          obligations,
          transactions,
          pricing,
        });
        return { data: { summary, stage_status: "completed" }, error: null };
      }
      if (fnName === "get_shipment_financial_summary") {
        const summary = calculateShipmentFinancialSummary({
          shipmentId: SHIPMENT_ID,
          obligations,
          transactions,
          pricing,
        });
        return { data: [summary], error: null };
      }
      return { data: null, error: { message: `Unknown rpc ${fnName}` } };
    },
  };

  return {
    supabase,
    obligations,
    transactions,
    getAtomicRpcCalls: () => atomicRpcCalls,
  };
}

describe("Item A — Stage 09 ledger save, idempotency, editing, failure handling & form submit", () => {
  it("writes obligation, OUT disbursement, and customer collection to ledger and completes 4/4 checklist", async () => {
    const db = createInMemoryFinancialSupabase({ confirmedFinalPrice: 5000 });
    const fd = new FormData();
    fd.append("assessed_customs_amount", "10000");
    fd.append("settlement_status", "paid_by_out");
    fd.append("amount_paid_by_out", "10000");
    fd.append("out_payment_reference", "OUT-BANK-9001");
    fd.append("amount_collected_from_customer", "15000");
    fd.append("customer_collection_reference", "COL-CUST-9001");

    const parsed = parseStage9SettlementInput(fd, {});
    assert.equal(parsed.valid, true);
    assert.ok(parsed.input);

    const res1 = await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "completed",
      input: parsed.input,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });

    assert.equal(res1.success, true);
    assert.ok(res1.summary);
    assert.equal(res1.summary.assessed_customs_obligation, 10000);
    assert.equal(res1.summary.out_customs_disbursements, 10000);
    assert.equal(res1.summary.total_customs_covered, 10000);
    assert.equal(res1.summary.remaining_customs_obligation, 0);
    assert.equal(res1.summary.confirmed_out_service_fee, 5000);
    assert.equal(res1.summary.total_customer_receivable_to_out, 15000);
    assert.equal(res1.summary.total_received_by_out, 15000);
    assert.equal(res1.summary.outstanding_balance_to_out, 0);
    assert.equal(res1.summary.is_financial_settlement_complete, true);

    assert.equal(db.obligations.length, 1);
    assert.equal(db.transactions.length, 2);

    // Verify all 4 Stage 09 checklist items derive as completed (4/4)
    const checklist = deriveStageChecklist("stage_9_fees_payments", {
      stageStatus: "in_progress",
      financialSummary: res1.summary,
    });
    assert.equal(checklist.length, 4);
    assert.equal(checklist.filter((c) => c.status === "completed").length, 4);

    // Save #2 with identical inputs MUST be idempotent (zero new rows, zero reversals)
    const res2 = await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "completed",
      input: parsed.input,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });
    assert.equal(res2.success, true);
    assert.equal(db.obligations.length, 1);
    assert.equal(db.transactions.length, 2);
    assert.equal(res2.summary?.total_received_by_out, 15000);
  });

  it("adjusts amounts cleanly via reversal + replacement without duplicating balances on edit", async () => {
    const db = createInMemoryFinancialSupabase({ confirmedFinalPrice: 5000 });
    const fd1 = new FormData();
    fd1.append("assessed_customs_amount", "10000");
    fd1.append("settlement_status", "paid_by_out");
    fd1.append("amount_paid_by_out", "10000");
    fd1.append("out_payment_reference", "OUT-REF-1");
    fd1.append("amount_collected_from_customer", "15000");
    fd1.append("customer_collection_reference", "COL-REF-1");

    const parsed1 = parseStage9SettlementInput(fd1, {});
    assert.equal(parsed1.valid, true);
    await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "in_progress",
      input: parsed1.input!,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });

    // Now edit assessed & paid_by_out down to 8000 and collection down to 13000 (reusing same refs!)
    const fd2 = new FormData();
    fd2.append("assessed_customs_amount", "8000");
    fd2.append("settlement_status", "paid_by_out");
    fd2.append("amount_paid_by_out", "8000");
    fd2.append("out_payment_reference", "OUT-REF-1");
    fd2.append("amount_collected_from_customer", "13000");
    fd2.append("customer_collection_reference", "COL-REF-1");

    const parsed2 = parseStage9SettlementInput(fd2, {});
    assert.equal(parsed2.valid, true);
    const res2 = await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "completed",
      input: parsed2.input!,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });

    assert.equal(res2.success, true);
    assert.equal(db.obligations.length, 1);
    assert.equal(res2.summary?.assessed_customs_obligation, 8000);
    assert.equal(res2.summary?.out_customs_disbursements, 8000);
    assert.equal(res2.summary?.total_received_by_out, 13000);
    assert.equal(res2.summary?.outstanding_balance_to_out, 0);
    assert.equal(res2.summary?.is_financial_settlement_complete, true);
  });

  it("fails loudly and rolls back earlier entries when a ledger write fails", async () => {
    const db = createInMemoryFinancialSupabase({
      confirmedFinalPrice: 5000,
      failInsertOnCategory: "customer_payment_to_out",
    });
    const fd = new FormData();
    fd.append("assessed_customs_amount", "10000");
    fd.append("settlement_status", "paid_by_out");
    fd.append("amount_paid_by_out", "10000");
    fd.append("out_payment_reference", "OUT-REF-FAIL");
    fd.append("amount_collected_from_customer", "15000");
    fd.append("customer_collection_reference", "COL-REF-FAIL");

    const parsed = parseStage9SettlementInput(fd, {});
    assert.equal(parsed.valid, true);

    const res = await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "completed",
      input: parsed.input!,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });

    assert.equal(res.success, false);
    assert.ok(res.error);
    // Verify the OUT disbursement posted before the collection failure was reversed by rollback!
    const netOutCustoms = db.transactions
      .filter((t) => t.entry_category === "out_disbursement")
      .reduce((acc, t) => acc + t.direction * Number(t.amount), 0);
    assert.equal(netOutCustoms, 0);
  });

  it("uses single-transaction RPC save_stage9_settlement_atomic when Migration 0024 is installed", async () => {
    const db = createInMemoryFinancialSupabase({ rpcAvailable: true });
    const fd = new FormData();
    fd.append("assessed_customs_amount", "10000");
    fd.append("settlement_status", "paid_by_out");
    fd.append("amount_paid_by_out", "10000");
    fd.append("out_payment_reference", "OUT-RPC-1");

    const parsed = parseStage9SettlementInput(fd, {});
    const res = await syncStage9SettlementToLedger({
      supabase: db.supabase,
      actor: ADMIN_ACTOR,
      shipmentId: SHIPMENT_ID,
      targetStatus: "in_progress",
      input: parsed.input!,
      notes: null,
      rejectionOrDelayReason: null,
      expectedUpdatedAt: null,
    });
    assert.equal(res.success, true);
    assert.equal(res.handledStageUpdateAtomically, true);
    assert.equal(db.getAtomicRpcCalls(), 1);
  });

  it("preserves submitted stage_data fields and renders a real submit button inside Stage 09 form", () => {
    const actionsSrc = readRepoFile("src/lib/shipments/journey-actions.ts");
    assert.doesNotMatch(actionsSrc, /delete stageData\.assessed_customs_amount/);
    assert.doesNotMatch(actionsSrc, /delete mergedStageData\.assessed_customs_amount/);
    assert.match(actionsSrc, /syncStage9SettlementToLedger/);

    const modalSrc = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");
    assert.match(modalSrc, /id="stage-09-settlement-form"/);
    assert.match(modalSrc, /type="submit"/);
    assert.match(modalSrc, /حفظ واعتماد تسوية المستحقات/);

    const fd = new FormData();
    fd.append("assessed_customs_amount", "10000");
    fd.append("settlement_status", "paid_by_out");
    fd.append("amount_paid_by_out", "10000");
    fd.append("out_payment_reference", "OUT-REF-99");
    const parsed = parseStage9SettlementInput(fd, {});
    const preserved = buildPreservedStage9TypedData(parsed.input!, null, "2026-12-09T00:00:00Z");
    assert.equal(preserved.assessed_customs_amount, 10000);
    assert.equal(preserved.amount_paid_by_out, 10000);
    assert.equal(preserved.out_payment_reference, "OUT-REF-99");
  });
});

describe("Item B — Completed stages never reopen; later price edit gates Stage 09 only", () => {
  const baseShipment: Shipment = {
    id: SHIPMENT_ID,
    company_id: COMPANY_ID,
    customer_id: CUSTOMER_ID,
    created_by: CUSTOMER_ID,
    reference_number: "OUT-2026-000057",
    status: "customs_in_progress",
    supplier_name: "Supplier",
    country_of_origin: "China",
    port_of_arrival: "Alexandria",
    goods_description: "Goods",
    goods_category: "industrial",
    packages_count: 5,
    package_type: "Carton",
    gross_weight: 500,
    notes: null,
    created_at: "2026-12-07T00:30:00Z",
    updated_at: "2026-12-08T12:00:00Z",
  };

  const approvedFinalDocs: DocumentItem[] = [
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
    status: "approved",
    created_at: "2026-12-07T00:40:00Z",
  }));

  const validAcid: ShipmentAcid = {
    id: "acid-1",
    shipment_id: SHIPMENT_ID,
    acid_number: "4612345678901234567",
    status: "issued",
    issued_at: "2026-12-07T02:00:00Z",
    notes: null,
    created_by: ADMIN_ID,
    updated_by: ADMIN_ID,
    created_at: "2026-12-07T02:00:00Z",
    updated_at: "2026-12-07T02:00:00Z",
  };

  const makeStoredJourneyAtStage9 = (): ShipmentCustomsJourney => ({
    shipment_id: SHIPMENT_ID,
    goods_category: "industrial",
    applicable_procedures: [],
    regulatory_procedures: [],
    classification_notes: null,
    classification_reviewed_at: "2026-12-07T01:00:00Z",
    classification_reviewed_by: ADMIN_ID,
    activeStageKey: "stage_9_fees_payments",
    nextStageKey: "stage_10_clearance_release",
    completedStagesCount: 8,
    applicableStagesCount: 10,
    progressPercentage: 80,
    isFullyCleared: false,
    history: [],
    stages: [
      "stage_1_intake",
      "stage_2_pricing",
      "stage_3_nafeza_acid",
      "stage_4_form_46",
      "stage_5_scouting",
      "stage_6_inspection",
      "stage_7_data_entry",
      "stage_8_valuation",
      "stage_9_fees_payments",
      "stage_10_clearance_release",
    ].map((key, idx) => ({
      id: `st-${idx + 1}`,
      shipment_id: SHIPMENT_ID,
      stage_key: key as ShipmentCustomsJourney["stages"][number]["stage_key"],
      stage_order: idx + 1,
      status:
        key === "stage_9_fees_payments"
          ? "in_progress"
          : key === "stage_10_clearance_release"
          ? "pending"
          : "completed",
      is_applicable: true,
      expected_role: "admin",
      role_confirmed: true,
      outcome: null,
      reference_number: key === "stage_4_form_46" ? "46-2026-999" : null,
      notes: null,
      rejection_or_delay_reason: null,
      stage_data: key === "stage_4_form_46" ? { declaration_46_number: "46-2026-999" } : {},
      completed_at:
        key === "stage_9_fees_payments" || key === "stage_10_clearance_release"
          ? null
          : "2026-12-08T00:00:00Z",
      completed_by: ADMIN_ID,
      created_at: "2026-12-07T00:00:00Z",
      updated_at: "2026-12-08T00:00:00Z",
      updated_by: ADMIN_ID,
      checklist: [],
    })),
  });

  it("keeps Stage 02 and Stages 03–08 completed and shows re-approval banner on Stage 09 when price is edited after approval", () => {
    const editedPricing: ShipmentPricing = {
      id: "pr-57",
      shipment_id: SHIPMENT_ID,
      estimated_min_price: 4000,
      estimated_max_price: 6000,
      final_price: 6500,
      currency: "EGP",
      status: "final_proposed",
      created_by: ADMIN_ID,
      updated_by: ADMIN_ID,
      customer_approved_at: null,
      customer_approved_by: null,
      approval_type: null,
      created_at: "2026-12-07T01:00:00Z",
      updated_at: "2026-12-09T10:00:00Z",
    };

    const pricingHistory: ShipmentPricingHistoryItem[] = [
      {
        id: "ph-1",
        shipment_id: SHIPMENT_ID,
        pricing_id: "pr-57",
        action: "customer_approved",
        estimated_min_price: 4000,
        estimated_max_price: 6000,
        final_price: 5000,
        currency: "EGP",
        performed_by: CUSTOMER_ID,
        performed_at: "2026-12-07T02:00:00Z",
        notes: "وافق العميل على السعر السابق",
      },
      {
        id: "ph-2",
        shipment_id: SHIPMENT_ID,
        pricing_id: "pr-57",
        action: "final_price_set",
        estimated_min_price: 4000,
        estimated_max_price: 6000,
        final_price: 6500,
        currency: "EGP",
        performed_by: ADMIN_ID,
        performed_at: "2026-12-09T10:00:00Z",
        notes: "تم تعديل السعر النهائي إلى 6500",
      },
    ];

    const summaryBeforeReapproval: ShipmentFinancialSummary = {
      shipment_id: SHIPMENT_ID,
      currency: "EGP",
      assessed_customs_obligation: 10000,
      out_customs_disbursements: 10000,
      other_out_disbursements: 0,
      total_out_disbursements: 10000,
      billable_out_disbursements: 10000,
      non_billable_out_disbursements: 0,
      verified_direct_customs_payments: 0,
      pending_direct_customs_payments: 0,
      total_customs_covered: 10000,
      remaining_customs_obligation: 0,
      has_confirmed_final_price: false,
      confirmed_out_service_fee: 0,
      other_approved_customer_charges: 0,
      approved_credits: 0,
      total_customer_receivable_to_out: 10000,
      total_received_by_out: 10000,
      outstanding_balance_to_out: 0,
      is_customs_coverage_complete: true,
      is_financial_settlement_complete: false,
    };

    const tenStage = buildAuthoritativeTenStageJourney({
      shipment: baseShipment,
      pricing: editedPricing,
      pricingHistory,
      documents: approvedFinalDocs,
      acid: validAcid,
      journey: makeStoredJourneyAtStage9(),
      financialSummary: summaryBeforeReapproval,
      isCustomerView: false,
    });

    // Stages 01..08 MUST all stay completed (never downgraded to "بانتظار استكمال المرحلة السابقة")
    for (const num of ["01", "02", "03", "04", "05", "06", "07", "08"]) {
      const st = tenStage.stages.find((s) => s.number === num)!;
      assert.equal(st.isCompleted, true, `Stage ${num} must remain completed after price edit`);
      assert.notEqual(st.statusLabel, "بانتظار استكمال المرحلة السابقة");
    }

    // Stage 09 stays current with re-approval status and exact prerequisite note naming what is missing and where to set it
    const st09 = tenStage.stages.find((s) => s.number === "09")!;
    assert.equal(st09.isCurrent, true);
    assert.equal(st09.isCompleted, false);
    assert.equal(st09.statusLabel, "بانتظار موافقة العميل على السعر الجديد");
    assert.match(st09.prerequisiteText || "", /التسعير والفواتير/);
    assert.match(st09.prerequisiteText || "", /السعر النهائي المعدَّل/);

    // Customer view stays at 5 of 7 stations completed (Station 06 current), NOT dropped to 1 of 7!
    const customerSeven = buildCustomerSevenStationJourney(tenStage);
    assert.equal(customerSeven.completedCount, 5);
    assert.equal(customerSeven.currentStationNumber, "06");
    assert.equal(tenStage.primaryCustomerAction?.targetStageNumber, "09");
  });
});

describe("Item C — Deterministic timezone formatting prevents React #418 hydration mismatches", () => {
  it("pins formatDateAr and formatTimeAr to Africa/Cairo and sets timeZone on all client formatters", () => {
    assert.equal(APP_TIMEZONE, "Africa/Cairo");
    // 2026-12-07T00:30:00Z is Dec 7 in Cairo (UTC+2) and Dec 6 in America/Los_Angeles (UTC-8).
    // With fixed timeZone, it ALWAYS renders ٧ ديسمبر ٢٠٢٦ regardless of host/browser timezone.
    const formatted = formatDateAr("2026-12-07T00:30:00Z");
    assert.match(formatted, /٧/);
    assert.match(formatted, /ديسمبر/);
    assert.ok(formatTimeAr("2026-12-07T00:30:00Z").length > 0);

    const filesWithDateFormatting = [
      "src/lib/utils/index.ts",
      "src/components/shipments/pricing-history-timeline.tsx",
      "src/components/shipments/customer-pricing-card.tsx",
      "src/components/shipments/admin-pricing-section.tsx",
      "src/components/tracking/tracking-summary-card.tsx",
      "src/components/tracking/tracking-timeline.tsx",
      "src/components/tracking/tracking-map.tsx",
    ];
    for (const rel of filesWithDateFormatting) {
      const src = readRepoFile(rel);
      assert.match(src, /Africa\/Cairo/, `${rel} must pin timeZone to Africa/Cairo`);
    }
  });
});
