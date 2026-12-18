import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  buildDutyEstimateTemplateComponents,
  getWhatsAppTemplateByKey,
  isWhatsAppTemplateApproved,
  renderDutyEstimateTemplateBody,
} from "../../../config/whatsapp-templates";
import { extractAmountFromInvoiceText } from "../invoice-amount";
import { calculateEgyptianCustomsDuty } from "../calc";
import { saveDutyEstimateAction } from "../actions";
import { convertIntakeDraftCore } from "../../whatsapp/convert";

type Row = Record<string, unknown>;

function createIntegrationMockDb(seed?: Partial<Record<string, Row[]>>) {
  const tables: Record<string, Row[]> = {
    tariff_lines: seed?.tariff_lines ? [...seed.tariff_lines] : [],
    shipments: seed?.shipments ? [...seed.shipments] : [],
    profiles: seed?.profiles ? [...seed.profiles] : [],
    whatsapp_intake_drafts: seed?.whatsapp_intake_drafts ? [...seed.whatsapp_intake_drafts] : [],
    whatsapp_intake_documents: seed?.whatsapp_intake_documents ? [...seed.whatsapp_intake_documents] : [],
    whatsapp_conversations: seed?.whatsapp_conversations ? [...seed.whatsapp_conversations] : [],
    whatsapp_contacts: seed?.whatsapp_contacts ? [...seed.whatsapp_contacts] : [],
    whatsapp_messages: seed?.whatsapp_messages ? [...seed.whatsapp_messages] : [],
    documents: seed?.documents ? [...seed.documents] : [],
    shipment_duty_estimates: seed?.shipment_duty_estimates ? [...seed.shipment_duty_estimates] : [],
    shipment_stage_history: seed?.shipment_stage_history ? [...seed.shipment_stage_history] : [],
  };

  function makeQuery(table: string) {
    const rows = tables[table];
    if (!rows) throw new Error(`Unknown table: ${table}`);

    let op: "select" | "insert" | "update" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    let limitN: number | null = null;

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          const copy: Row = {
            id: raw.id || crypto.randomUUID(),
            created_at: raw.created_at || new Date().toISOString(),
            reference_number:
              table === "shipments" && !raw.reference_number
                ? `OUT-2026-TEST-${rows.length + 1}`
                : raw.reference_number,
            ...raw,
          };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: inserted, error: null };
      }

      if (op === "update") {
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        for (const r of matched) Object.assign(r, payload as Row);
        return { data: matched, error: null };
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r)));
      if (limitN !== null) matched = matched.slice(0, limitN);
      return { data: matched, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        if (op === "select") return builder;
        return builder;
      },
      insert(data: unknown) {
        op = "insert";
        payload = data;
        return builder;
      },
      update(data: unknown) {
        op = "update";
        payload = data;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      is(col: string, val: unknown) {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      async single() {
        const res = await execute();
        return { data: (res.data as Row[])[0] ?? null, error: res.error };
      },
      async maybeSingle() {
        const res = await execute();
        return { data: (res.data as Row[])[0] ?? null, error: res.error };
      },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        return execute().then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  return {
    tables,
    from(table: string) {
      return makeQuery(table);
    },
    async rpc(name: string, args: Record<string, unknown>) {
      if (name === "save_shipment_duty_estimate") {
        const p = args.p_payload as Row;
        const newId = crypto.randomUUID();
        for (const existing of tables.shipment_duty_estimates) {
          if (existing.shipment_id === p.shipment_id && existing.is_current === true) {
            existing.is_current = false;
            existing.superseded_by = newId;
          }
        }
        const inserted: Row = {
          id: newId,
          ...p,
          is_current: true,
          superseded_by: null,
          created_at: new Date().toISOString(),
        };
        tables.shipment_duty_estimates.push(inserted);
        return { data: inserted, error: null };
      }
      return { data: null, error: { message: `Unknown rpc ${name}` } };
    },
  };
}

describe("Duty estimate template, server action, and WhatsApp intake conversion", () => {
  it("registers duty_estimate template with named params and defaults approval to false", () => {
    const prev = process.env.WHATSAPP_DUTY_ESTIMATE_TEMPLATE_APPROVED;
    delete process.env.WHATSAPP_DUTY_ESTIMATE_TEMPLATE_APPROVED;

    try {
      const tpl = getWhatsAppTemplateByKey("duty_estimate");
      assert.ok(tpl);
      assert.deepEqual(tpl.variables, ["shipment_reference", "duty_total", "total_cash"]);
      assert.equal(isWhatsAppTemplateApproved("duty_estimate"), false);

      const comps = buildDutyEstimateTemplateComponents({
        shipment_reference: "OUT-2026-000100",
        duty_total: "100,000.00",
        total_cash: "264,000.00",
      });
      assert.deepEqual(
        comps[0].parameters.map((p) => p.parameter_name),
        ["shipment_reference", "duty_total", "total_cash"],
      );

      const body = renderDutyEstimateTemplateBody({
        shipment_reference: "OUT-2026-000100",
        duty_total: "100,000.00",
        total_cash: "264,000.00",
      });
      assert.match(body, /OUT-2026-000100/);
      assert.match(body, /100,000\.00/);
      assert.match(body, /264,000\.00/);
    } finally {
      if (prev !== undefined) {
        process.env.WHATSAPP_DUTY_ESTIMATE_TEMPLATE_APPROVED = prev;
      }
    }
  });

  it("extracts total amount from preliminary invoice text cleanly", () => {
    const extracted = extractAmountFromInvoiceText("Commercial Invoice\nTotal Amount: 125,500.50 EGP");
    assert.deepEqual(extracted, { amount: 125500.5, currency: "EGP" });

    const empty = extractAmountFromInvoiceText("No numbers here");
    assert.deepEqual(empty, { amount: null, currency: null });
  });

  it("recomputes on server, rejects cross-company customers, and records activity in saveDutyEstimateAction", async () => {
    const shipId = crypto.randomUUID();
    const lineId = crypto.randomUUID();
    const importId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const otherCompanyId = crypto.randomUUID();
    const activityCalls: string[] = [];

    const db = createIntegrationMockDb({
      shipments: [
        { id: shipId, company_id: companyId, customer_id: "cust-1", status: "awaiting_pricing", reference_number: "OUT-2026-000999" },
      ],
      tariff_lines: [
        {
          id: lineId,
          import_id: importId,
          code: "84/71/30/00/00",
          description_ar: "أجهزة معالجة بيانات آلية",
          duty_rate_text: "10%",
          duty_rate_pct: 10,
          duty_rate_type: "ad_valorem",
          specific_unit_text: null,
          vat_rate_pct: 14,
          schedule_tax_rate_text: null,
          chamber_fee_text: null,
          health_insurance_text: null,
        },
      ],
    });

    const fd = new FormData();
    fd.set("shipment_id", shipId);
    fd.set("tariff_line_id", lineId);
    fd.set("classification_status", "confirmed");
    fd.set("goods_value", "25000");
    fd.set("goods_currency", "USD");
    fd.set("fx_rate", "50");

    const ownerUser = {
      id: "cust-1",
      companyId,
      email: "cust@example.com",
      fullName: "Cust",
      phone: null,
      role: "customer" as const,
      isActive: true,
    };

    // Missing origin must fail with Arabic validation message
    const missingOriginRes = await saveDutyEstimateAction(fd, {
      requireAuth: async () => ownerUser,
      getCustomerCompany: async () => ({ id: companyId } as never),
      createClient: async () => db,
      revalidatePath: () => {},
      recordShipmentActivityEvent: async () => ({ ok: true }),
    });
    assert.equal(missingOriginRes.success, false);
    assert.match(missingOriginRes.error || "", /بلد المنشأ/);

    fd.set("origin_country", "الصين");
    fd.set("origin_country_code", "CN");

    // Cross-company customer must be denied
    const denied = await saveDutyEstimateAction(fd, {
      requireAuth: async () => ({
        id: "cust-other",
        companyId: otherCompanyId,
        email: "other@example.com",
        fullName: "Other",
        phone: null,
        role: "customer",
        isActive: true,
      }),
      getCustomerCompany: async () => ({ id: otherCompanyId } as never),
      createClient: async () => db,
      revalidatePath: () => {},
      recordShipmentActivityEvent: async ({ action }) => {
        activityCalls.push(action);
        return { ok: true };
      },
    });
    assert.equal(denied.success, false);
    assert.equal(db.tables.shipment_duty_estimates.length, 0);

    // Owning customer succeeds and server matches pure client calc.ts bit-for-bit
    const clientPreview = calculateEgyptianCustomsDuty({
      goods_value: "25000",
      goods_currency: "USD",
      fx_rate: "50",
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 10,
      vat_rate_pct: 14,
    });
    assert.equal(clientPreview.ok, true);

    const saved = await saveDutyEstimateAction(fd, {
      requireAuth: async () => ownerUser,
      getCustomerCompany: async () => ({ id: companyId } as never),
      createClient: async () => db,
      revalidatePath: () => {},
      recordShipmentActivityEvent: async ({ action }) => {
        activityCalls.push(action);
        return { ok: true };
      },
    });
    assert.equal(saved.success, true);
    if (clientPreview.ok && saved.estimate) {
      assert.equal(saved.estimate.cif_egp, clientPreview.data.cif_egp);
      assert.equal(saved.estimate.duty_amount, clientPreview.data.duty_amount);
      assert.equal(saved.estimate.vat_amount, clientPreview.data.vat_amount);
      assert.equal(
        saved.estimate.withholding_1pct_amount,
        clientPreview.data.withholding_1pct_amount,
      );
      assert.equal(
        saved.estimate.total_estimated_cash_at_release,
        clientPreview.data.total_estimated_cash_at_release,
      );
      assert.equal(
        saved.estimate.total_estimated_cost,
        clientPreview.data.total_estimated_cost,
      );
      assert.equal(saved.estimate.origin_country, "الصين");
      assert.equal(saved.estimate.origin_country_code, "CN");
    }
    assert.deepEqual(activityCalls, ["duty_estimate_saved"]);
  });

  it("creates duty estimate on WhatsApp conversion and gracefully skips WhatsApp when template is unapproved", async () => {
    const draftId = crypto.randomUUID();
    const convId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const lineId = crypto.randomUUID();
    const importId = crypto.randomUUID();

    const db = createIntegrationMockDb({
      profiles: [
        {
          id: customerId,
          full_name: "عميل تجريبي",
          email: "wa-cust@example.com",
          phone: "01001234567",
          company_id: companyId,
          role: "customer",
        },
      ],
      whatsapp_contacts: [
        { id: contactId, wa_id: "201001234567", wa_user_id: null },
      ],
      whatsapp_conversations: [
        {
          id: convId,
          answers: { goods_category: "industrial" },
          window_expires_at: "2020-01-01T00:00:00Z", // window closed
        },
      ],
      whatsapp_intake_drafts: [
        {
          id: draftId,
          status: "ready_for_review",
          customer_id: customerId,
          company_id: companyId,
          contact_id: contactId,
          conversation_id: convId,
          supplier_name: "Shenzhen Tech",
          country_of_origin: "الصين",
          port_of_arrival: "الإسكندرية",
          goods_description: "حاسبات محمولة",
          packages_count: 5,
          package_type: "كرتونة",
          gross_weight: 200,
          notes: null,
          account_status: "created",
        },
      ],
      tariff_lines: [
        {
          id: lineId,
          import_id: importId,
          code: "84/71/30/00/00",
          description_ar: "أجهزة معالجة بيانات آلية محمولة",
          duty_rate_text: "10%",
          duty_rate_pct: 10,
          duty_rate_type: "ad_valorem",
          specific_unit_text: null,
          vat_rate_pct: 14,
          schedule_tax_rate_text: null,
          chamber_fee_text: null,
          health_insurance_text: null,
        },
      ],
    });

    let waSendCount = 0;
    const res = await convertIntakeDraftCore(
      draftId,
      "operator-1",
      db as never,
      {
        dutyEstimate: {
          tariffLineId: lineId,
          goodsValueEgp: 500_000,
        },
        deps: {
          isTemplateApproved: () => false,
          sendText: async () => {
            waSendCount++;
            return { waMessageId: "wamid-1" };
          },
          sendTemplate: async () => {
            waSendCount++;
            return { waMessageId: "wamid-2" };
          },
        },
      },
    );

    assert.equal(res.success, true);
    assert.ok(res.shipmentId);
    assert.equal(waSendCount, 0, "WhatsApp send must be skipped when window closed & template unapproved");
    assert.equal(db.tables.shipment_duty_estimates.length, 1);
    assert.equal(db.tables.shipment_duty_estimates[0].classification_status, "confirmed");
    assert.equal(db.tables.shipment_duty_estimates[0].is_current, true);
    assert.equal(db.tables.shipment_duty_estimates[0].duty_amount, 50_000);
    assert.ok(
      db.tables.shipment_stage_history.some(
        (h) => h.action === "duty_estimate_whatsapp_skipped",
      ),
      "Activity log must record duty_estimate_whatsapp_skipped",
    );
  });
});
