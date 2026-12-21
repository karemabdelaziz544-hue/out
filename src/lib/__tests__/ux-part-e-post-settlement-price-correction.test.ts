import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PRICE_CORRECTION_MIN_REASON_LENGTH,
  computePriceCorrectionPreview,
  formatSignedMoneyDiff,
  validatePriceCorrectionInput,
} from "../shipments/price-correction";
import { adminCorrectServicePriceAfterSettlementAction } from "../shipments/pricing-actions";
import {
  buildPricingActivityNote,
  formatShipmentActivityActionLabel,
} from "../shipments/activity-log";
import { buildAuthoritativeTenStageJourney } from "../shipments/canonical-journey-adapter";
import type { CustomsStageKey, ShipmentCustomsJourney } from "@/types/journey";
import type { DocumentItem, Shipment, ShipmentAcid, ShipmentPricing } from "@/types";
import type { ShipmentFinancialSummary } from "@/types/financial";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function makeStageRow(
  key: CustomsStageKey,
  order: number,
  status: ShipmentCustomsJourney["stages"][number]["status"],
  extra: Partial<ShipmentCustomsJourney["stages"][number]> = {},
): ShipmentCustomsJourney["stages"][number] {
  return {
    id: `stage-${key}`,
    shipment_id: "ship-e-1",
    stage_key: key,
    stage_order: order,
    status,
    is_applicable: true,
    expected_role: "admin",
    role_confirmed: true,
    outcome: null,
    reference_number: null,
    notes: null,
    rejection_or_delay_reason: null,
    stage_data: {},
    completed_at: status === "completed" ? "2026-12-20T10:00:00.000Z" : null,
    completed_by: status === "completed" ? "admin-1" : null,
    created_at: "2026-12-15T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    updated_by: null,
    checklist: [],
    ...extra,
  };
}

describe("Part E1 — Pure price correction preview & validation", () => {
  it("computes decimal-safe increase and decrease previews and rejects invalid/unchanged inputs", () => {
    const up = computePriceCorrectionPreview(6250, "7000.25");
    assert.equal(up.valid, true);
    assert.equal(up.oldPrice, 6250);
    assert.equal(up.newPrice, 7000.25);
    assert.equal(up.difference, 750.25);
    assert.equal(formatSignedMoneyDiff(up.difference!, "EGP"), "+750.25 EGP");

    const down = computePriceCorrectionPreview(6250, "5500");
    assert.equal(down.valid, true);
    assert.equal(down.difference, -750);
    assert.equal(formatSignedMoneyDiff(down.difference!, "EGP"), "-750 EGP");

    const same = computePriceCorrectionPreview(6250, "6250");
    assert.equal(same.valid, false);
    assert.match(same.error || "", /مطابق/);

    const zero = computePriceCorrectionPreview(6250, "0");
    assert.equal(zero.valid, false);

    assert.equal(PRICE_CORRECTION_MIN_REASON_LENGTH, 10);
    const shortReason = validatePriceCorrectionInput({
      oldPrice: 6250,
      newPriceRaw: "7000",
      reason: "قصير جدا",
    });
    assert.equal(shortReason.valid, false);
    assert.match(shortReason.error, /10 أحرف/);

    const validInput = validatePriceCorrectionInput({
      oldPrice: 6250,
      newPriceRaw: "7000",
      reason: "تصحيح خطأ إدخال في قيمة أتعاب الخدمة المعتمدة",
    });
    assert.equal(validInput.valid, true);
    assert.equal(validInput.newPrice, 7000);
    assert.equal(validInput.difference, 750);
  });
});

describe("Part E1 — Server action authorization & RPC wiring", () => {
  it("rejects non-admin callers (manager, customer, scout, inspector, data_entry)", async () => {
    for (const role of ["manager", "customer", "scout", "inspector", "data_entry"] as const) {
      const fd = new FormData();
      fd.append("shipment_id", "ship-e-1");
      fd.append("new_price", "7000");
      fd.append("reason", "تصحيح خطأ إدخال في قيمة أتعاب الخدمة");

      const res = await adminCorrectServicePriceAfterSettlementAction(fd, {
        requireRole: async (allowed) => {
          if (!allowed.includes(role)) {
            throw new Error("NEXT_REDIRECT:/unauthorized");
          }
          return {
            id: "u-1",
            email: `${role}@example.com`,
            role,
            fullName: role,
            phone: null,
            companyId: null,
            isActive: true,
          };
        },
        revalidatePath: () => {},
      });

      assert.equal(res.success, false, `Role ${role} must be denied`);
      assert.equal(res.error, "غير مصرح لك بهذا الإجراء.");
    }
  });

  it("validates reason length before calling RPC and calls atomic RPC for admin", async () => {
    let rpcCalled = false;
    const shortFd = new FormData();
    shortFd.append("shipment_id", "ship-e-1");
    shortFd.append("new_price", "7000");
    shortFd.append("reason", "سبب قصير");

    const shortRes = await adminCorrectServicePriceAfterSettlementAction(shortFd, {
      requireRole: async () => ({
        id: "admin-1",
        email: "admin@example.com",
        role: "admin",
        fullName: "Admin",
        phone: null,
        companyId: null,
        isActive: true,
      }),
      createClient: async () => ({
        rpc: async () => {
          rpcCalled = true;
          return { data: null, error: null };
        },
      }),
      revalidatePath: () => {},
    });
    assert.equal(shortRes.success, false);
    assert.equal(rpcCalled, false);

    const capturedCalls: Array<{ name: string; params: Record<string, unknown> }> = [];
    const revalidated: string[] = [];
    const fd = new FormData();
    fd.append("shipment_id", "ship-e-1");
    fd.append("new_price", "7000");
    fd.append("reason", "تصحيح خطأ إدخال في قيمة أتعاب الخدمة بعد التسوية");

    const okRes = await adminCorrectServicePriceAfterSettlementAction(fd, {
      requireRole: async () => ({
        id: "admin-1",
        email: "admin@example.com",
        role: "admin",
        fullName: "Admin",
        phone: null,
        companyId: null,
        isActive: true,
      }),
      createClient: async () => ({
        rpc: async (name: string, params: Record<string, unknown>) => {
          capturedCalls.push({ name, params });
          return {
            data: {
              correction_id: "corr-1",
              old_price: 6250,
              new_price: 7000,
              difference: 750,
              currency: "EGP",
              reason: params.p_reason,
              corrected_by: "admin-1",
              corrected_at: "2026-12-21T01:00:00.000Z",
            },
            error: null,
          };
        },
      }),
      revalidatePath: (p: string) => {
        revalidated.push(p);
      },
    });

    assert.equal(okRes.success, true);
    assert.equal(capturedCalls.length, 1);
    assert.equal(capturedCalls[0].name, "correct_service_price_after_settlement_atomic");
    assert.deepEqual(capturedCalls[0].params, {
      p_shipment_id: "ship-e-1",
      p_new_price: 7000,
      p_reason: "تصحيح خطأ إدخال في قيمة أتعاب الخدمة بعد التسوية",
    });
    assert.ok(revalidated.includes("/shipments/ship-e-1"));
    assert.ok(revalidated.includes("/my-shipments/ship-e-1"));
  });
});

describe("Part E1 & E2 — Completed stages never reopen, activity labels, UI gating & migration 0038", () => {
  it("keeps Stages 02–09 and 10 completed after post-settlement price correction even when balance is non-zero", () => {
    const shipment = {
      id: "ship-e-1",
      reference_number: "OUT-TEST-2026-0001",
      customer_id: "cust-1",
      company_id: "comp-1",
      goods_category: "industrial",
      status: "delivered",
      created_at: "2026-12-15T10:00:00.000Z",
      updated_at: "2026-12-21T01:00:00.000Z",
    } as Shipment;

    const pricing = {
      id: "p-1",
      shipment_id: "ship-e-1",
      estimated_min_price: 12000,
      estimated_max_price: 15000,
      final_price: 7000,
      currency: "EGP",
      status: "customer_approved",
      approval_type: "final_fixed",
      customer_approved_at: "2026-12-09T19:29:35.747Z",
    } as ShipmentPricing;

    const documents = [
      "commercial_invoice",
      "packing_list",
      "bill_of_lading",
      "certificate_of_origin",
    ].map((t, i) => ({
      id: `d-${i}`,
      shipment_id: "ship-e-1",
      customer_id: "cust-1",
      company_id: "comp-1",
      document_type: t,
      title: t,
      file_name: `${t}.pdf`,
      file_path: `cust-1/${t}.pdf`,
      file_url: null,
      file_size: 100,
      mime_type: "application/pdf",
      status: "approved",
      created_at: "2026-12-16T10:00:00.000Z",
      updated_at: "2026-12-16T10:00:00.000Z",
    })) as DocumentItem[];

    const acid = {
      id: "a-1",
      shipment_id: "ship-e-1",
      acid_number: "1234567890123456789",
      status: "issued",
    } as ShipmentAcid;

    const journey = {
      shipment_id: "ship-e-1",
      goods_category: "industrial",
      applicable_procedures: [],
      stages: [
        makeStageRow("stage_1_intake", 1, "completed"),
        makeStageRow("stage_2_pricing", 2, "completed"),
        makeStageRow("stage_3_nafeza_acid", 3, "completed"),
        makeStageRow("stage_4_form_46", 4, "completed", {
          reference_number: "46-1",
          stage_data: { declaration_46_number: "46-1" },
        }),
        makeStageRow("stage_4_type_procedures", 4, "not_applicable", { is_applicable: false }),
        makeStageRow("stage_5_scouting", 5, "completed"),
        makeStageRow("stage_6_inspection", 6, "completed"),
        makeStageRow("stage_7_data_entry", 7, "completed"),
        makeStageRow("stage_8_valuation", 8, "completed"),
        makeStageRow("stage_9_fees_payments", 9, "completed", {
          stage_data: { post_settlement_price_corrected: true },
        }),
        makeStageRow("stage_10_clearance_release", 10, "completed", {
          reference_number: "REL-1",
        }),
      ],
    } as unknown as ShipmentCustomsJourney;

    const financialSummary = {
      shipment_id: "ship-e-1",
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
      has_confirmed_final_price: true,
      confirmed_out_service_fee: 7000,
      other_approved_customer_charges: 0,
      approved_credits: 0,
      total_customer_receivable_to_out: 17000,
      total_received_by_out: 16250,
      outstanding_balance_to_out: 750,
      is_customs_coverage_complete: true,
      is_financial_settlement_complete: false,
    } as ShipmentFinancialSummary;

    const ten = buildAuthoritativeTenStageJourney({
      shipment,
      pricing,
      documents,
      acid,
      journey,
      financialSummary,
    });

    assert.equal(ten.isCompleted, true);
    for (const num of ["02", "03", "04", "05", "06", "07", "08", "09", "10"]) {
      const stage = ten.stages.find((s) => s.number === num)!;
      assert.equal(stage.isCompleted, true, `Stage ${num} must remain completed`);
    }
  });

  it("formats activity labels cleanly in both admin and customer views and enforces admin-only UI gating", () => {
    assert.equal(
      formatShipmentActivityActionLabel("price_corrected_after_settlement"),
      "تصحيح سعر الخدمة بعد التسوية",
    );
    assert.equal(
      buildPricingActivityNote({
        action: "price_corrected_after_settlement",
        final_price: 7000,
        currency: "EGP",
      }),
      "تم تصحيح سعر الخدمة بعد التسوية إلى (7000 EGP)",
    );

    const admin = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
    assert.match(admin, /currentUserRole === "admin"[\s\S]*?تصحيح سعر الخدمة/);
    assert.match(admin, /formatShipmentActivityActionLabel\(item\.action\)/);

    const customer = readRepoFile("src/components/shipments/shipment-details-view.tsx");
    assert.doesNotMatch(customer, /تصحيح سعر الخدمة/);
    assert.doesNotMatch(customer, /adminCorrectServicePriceAfterSettlementAction/);
    assert.match(customer, /formatShipmentActivityActionLabel\(item\.action\)/);

    const sql = readRepoFile("supabase/migrations/0038_post_settlement_price_correction.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.shipment_price_corrections/);
    assert.match(sql, /char_length\(btrim\(reason\)\) >= 10/);
    assert.match(sql, /IMMUTABLE_AUDIT_RECORD/);
    assert.match(sql, /UNAUTHORIZED_FINANCIAL_ACCESS/);
    assert.match(sql, /correct_service_price_after_settlement_atomic/);
  });
});
