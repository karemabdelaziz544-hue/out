"use server";

/**
 * Tariff Search & Customs Duty Estimation Server Actions
 *
 * Security & architecture guarantees:
 * - Enforces authentication & role checks (`requireAuth`, `requireRole`).
 * - Recomputes every duty, tax, withholding, and total on the server via `calc.ts`.
 * - Snapshots tariff rate strings from `tariff_lines` in the database.
 * - Supersedes previous `is_current` rows atomically via `save_shipment_duty_estimate` RPC.
 * - Records an entry in `shipment_stage_history` via `recordShipmentActivityEvent`.
 * - Never writes to `shipment_customs_obligations` and never touches Stage 08 or Stage 09.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { getCustomerCompany } from "@/lib/company/queries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { recordShipmentActivityEvent } from "@/lib/shipments/activity-log";
import { CANCELLED_SHIPMENT_ERROR, isShipmentCancelled } from "@/lib/shipments/cancelled-guard";
import { routes } from "@/config/app";
import { calculateEgyptianCustomsDuty, type DutyCalcOutput } from "./calc";
import { normalizeArabicForTariffSearch } from "./normalize";
import { searchTariffLinesWithClient } from "./queries";
import { findCountryByCode, findCountryByNameOrCode } from "@/config/countries";
import type {
  DutyEstimateWarning,
  DutyRateType,
  ShipmentDutyEstimate,
  TariffLineSearchResult,
} from "@/types";

export interface SearchTariffLinesResult {
  success: boolean;
  lines: TariffLineSearchResult[];
  error?: string;
}

export interface DutyEstimateActionResult {
  success: boolean;
  estimate?: ShipmentDutyEstimate;
  preview?: DutyCalcOutput & {
    hs_code: string | null;
    hs_description_ar: string | null;
    tariff_line_id: string | null;
    tariff_import_id: string | null;
    classification_status: "confirmed" | "pending_review";
    duty_rate_text: string | null;
    schedule_tax_rate_text: string | null;
    fx_rate_date: string;
    origin_country: string | null;
    origin_country_code: string | null;
    notes: string | null;
  };
  warnings?: DutyEstimateWarning[];
  message?: string;
  error?: string;
}

const optionalNumberString = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  })
  .refine((val) => val === null || (!Number.isNaN(val) && val >= 0), {
    message: "القيمة الرقمية غير صالحة أو سالبة.",
  });

const saveDutyEstimateSchema = z.object({
  shipment_id: z.string().uuid("معرف الشحنة غير صالح.").optional(),
  tariff_line_id: z
    .union([z.string().uuid("معرف بند التعريفة غير صالح."), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v && String(v).trim() ? String(v).trim() : null)),
  classification_status: z.enum(["confirmed", "pending_review"]).default("confirmed"),
  goods_value: z
    .union([z.string(), z.number()])
    .transform((v) => Number(String(v).trim()))
    .refine((v) => Number.isFinite(v) && v > 0, {
      message: "يرجى إدخال قيمة البضاعة (أكبر من صفر).",
    }),
  goods_currency: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ? String(v).trim().toUpperCase() : "EGP"))
    .refine((v) => /^[A-Z]{3}$/.test(v), {
      message: "رمز العملة يجب أن يكون 3 أحرف (مثل EGP أو USD).",
    }),
  fx_rate: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === null || v === undefined || String(v).trim() === "") return 1;
      return Number(String(v).trim());
    })
    .refine((v) => Number.isFinite(v) && v > 0, {
      message: "سعر الصرف يجب أن يكون رقمًا أكبر من صفر.",
    }),
  fx_rate_date: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => {
      const s = v ? String(v).trim().slice(0, 10) : "";
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      return getCairoTodayIso();
    }),
  freight_amount: optionalNumberString,
  insurance_amount: optionalNumberString,
  net_weight_kg: optionalNumberString,
  origin_country: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ? String(v).trim() || null : null)),
  origin_country_code: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => {
      const s = v ? String(v).trim().toUpperCase() : "";
      return /^[A-Z]{2}$/.test(s) ? s : null;
    }),
  notes: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ? String(v).trim() || null : null)),
});

interface TariffLineSnapshot {
  id: string;
  import_id: string;
  code: string;
  description_ar: string;
  duty_rate_text: string;
  duty_rate_pct: number | null;
  duty_rate_type: DutyRateType;
  specific_unit_text: string | null;
  vat_rate_pct: number | null;
  schedule_tax_rate_text: string | null;
  chamber_fee_text: string | null;
  health_insurance_text: string | null;
}

export interface SearchTariffLinesDeps {
  requireAuth?: typeof requireAuth;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
}

export async function searchTariffLinesAction(
  query: string,
  deps?: SearchTariffLinesDeps,
): Promise<SearchTariffLinesResult> {
  try {
    await (deps?.requireAuth ?? requireAuth)();
    const clean = normalizeArabicForTariffSearch(query || "");
    if (!clean) {
      return { success: true, lines: [] };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const lines = await searchTariffLinesWithClient(supabase, clean, 20);
    return { success: true, lines };
  } catch (err) {
    console.error("[searchTariffLinesAction] Failed:", err);
    return {
      success: false,
      lines: [],
      error: "تعذر البحث في التعريفة الجمركية حاليًا.",
    };
  }
}

export interface SaveDutyEstimateDeps {
  requireAuth?: typeof requireAuth;
  requireRole?: typeof requireRole;
  getCustomerCompany?: typeof getCustomerCompany;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
  revalidatePath?: typeof revalidatePath;
  recordShipmentActivityEvent?: typeof recordShipmentActivityEvent;
}

async function computeFromFormData(
  formData: FormData,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  requireShipmentId: boolean,
) {
  const rawInput = {
    shipment_id: formData.get("shipment_id")
      ? String(formData.get("shipment_id"))
      : undefined,
    tariff_line_id: formData.get("tariff_line_id")
      ? String(formData.get("tariff_line_id"))
      : null,
    classification_status: formData.get("classification_status")
      ? String(formData.get("classification_status"))
      : "confirmed",
    goods_value: formData.get("goods_value") ?? "",
    goods_currency: formData.get("goods_currency") ?? "EGP",
    fx_rate: formData.get("fx_rate") ?? "1",
    fx_rate_date: formData.get("fx_rate_date") ?? "",
    freight_amount: formData.get("freight_amount") ?? null,
    insurance_amount: formData.get("insurance_amount") ?? null,
    net_weight_kg: formData.get("net_weight_kg") ?? null,
    origin_country: formData.get("origin_country") ?? null,
    origin_country_code: formData.get("origin_country_code") ?? null,
    notes: formData.get("notes") ?? null,
  };

  const parsed = saveDutyEstimateSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false as const,
      error: firstIssue?.message || "يرجى مراجعة البيانات المدخلة.",
    };
  }

  const input = parsed.data;
  if (requireShipmentId && !input.shipment_id) {
    return { ok: false as const, error: "معرف الشحنة مطلوب لحفظ التقدير." };
  }

  // Canonicalize country name + ISO code from our catalog
  const matchedCountry =
    findCountryByCode(input.origin_country_code) ||
    findCountryByNameOrCode(input.origin_country);
  const resolvedOriginName = matchedCountry?.nameAr ?? input.origin_country;
  const resolvedOriginCode = matchedCountry?.code ?? input.origin_country_code;

  if (requireShipmentId && (!resolvedOriginName || !resolvedOriginCode)) {
    return {
      ok: false as const,
      error: "يرجى اختيار بلد المنشأ من القائمة قبل حفظ التقدير الجمركي.",
    };
  }

  const effectiveFxRate = input.goods_currency === "EGP" ? 1 : input.fx_rate;

  let line: TariffLineSnapshot | null = null;
  if (input.classification_status === "confirmed") {
    if (!input.tariff_line_id) {
      return {
        ok: false as const,
        error: "يرجى اختيار بند التعريفة الجمركية أو تحديد خيار «مش عارف الصنف».",
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: lineRow, error: lineErr } = await (supabase.from("tariff_lines") as any)
      .select(
        "id, import_id, code, description_ar, duty_rate_text, duty_rate_pct, duty_rate_type, specific_unit_text, vat_rate_pct, schedule_tax_rate_text, chamber_fee_text, health_insurance_text",
      )
      .eq("id", input.tariff_line_id)
      .maybeSingle();

    if (lineErr || !lineRow) {
      return {
        ok: false as const,
        error: "تعذر العثور على بند التعريفة المختار في قاعدة البيانات.",
      };
    }

    line = lineRow as TariffLineSnapshot;
  }

  const calcResult = calculateEgyptianCustomsDuty({
    goods_value: input.goods_value,
    goods_currency: input.goods_currency,
    fx_rate: effectiveFxRate,
    freight_amount: input.freight_amount,
    insurance_amount: input.insurance_amount,
    net_weight_kg: input.net_weight_kg,
    duty_rate_type: line ? line.duty_rate_type : "none",
    duty_rate_pct: line ? line.duty_rate_pct : null,
    duty_rate_text: line ? line.duty_rate_text : null,
    specific_unit_text: line ? line.specific_unit_text : null,
    vat_rate_pct: line ? line.vat_rate_pct : null,
    schedule_tax_rate_text: line ? line.schedule_tax_rate_text : null,
    chamber_fee_text: line ? line.chamber_fee_text : null,
    health_insurance_text: line ? line.health_insurance_text : null,
  });

  if (!calcResult.ok) {
    return { ok: false as const, error: calcResult.error };
  }

  return {
    ok: true as const,
    input: {
      ...input,
      fx_rate: effectiveFxRate,
      origin_country: resolvedOriginName,
      origin_country_code: resolvedOriginCode,
    },
    line,
    calc: calcResult.data,
  };
}

/**
 * Pure server-side preview for the standalone /calculator page (no DB row persisted).
 */
export async function previewDutyEstimateAction(
  formData: FormData,
  deps?: SaveDutyEstimateDeps,
): Promise<DutyEstimateActionResult> {
  try {
    await (deps?.requireAuth ?? requireAuth)();
    const supabase = await (deps?.createClient ?? createClient)();
    const computed = await computeFromFormData(formData, supabase, false);
    if (!computed.ok) {
      return { success: false, error: computed.error };
    }

    return {
      success: true,
      warnings: computed.calc.warnings,
      preview: {
        ...computed.calc,
        hs_code: computed.line?.code ?? null,
        hs_description_ar:
          computed.line?.description_ar ??
          (computed.input.classification_status === "pending_review"
            ? "قيد المراجعة والتصنيف الجمركي"
            : null),
        tariff_line_id: computed.line?.id ?? null,
        tariff_import_id: computed.line?.import_id ?? null,
        classification_status: computed.input.classification_status,
        duty_rate_text: computed.line?.duty_rate_text ?? null,
        schedule_tax_rate_text: computed.line?.schedule_tax_rate_text ?? null,
        fx_rate_date: computed.input.fx_rate_date,
        origin_country: computed.input.origin_country,
        origin_country_code: computed.input.origin_country_code,
        notes: computed.input.notes,
      },
    };
  } catch (err) {
    console.error("[previewDutyEstimateAction] Failed:", err);
    return { success: false, error: "تعذر حساب التقدير الجمركي حاليًا." };
  }
}

async function persistShipmentDutyEstimate(
  formData: FormData,
  mode: "save" | "override",
  deps?: SaveDutyEstimateDeps,
): Promise<DutyEstimateActionResult> {
  try {
    const actor =
      mode === "override"
        ? await (deps?.requireRole ?? requireRole)(["admin", "data_entry"])
        : await (deps?.requireAuth ?? requireAuth)();

    if (
      mode === "save" &&
      actor.role !== "admin" &&
      actor.role !== "data_entry" &&
      actor.role !== "customer"
    ) {
      return {
        success: false,
        error: "ليس لديك صلاحية لحفظ تقدير الرسوم الجمركية لهذه الشحنة.",
      };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const computed = await computeFromFormData(formData, supabase, true);
    if (!computed.ok) {
      return { success: false, error: computed.error };
    }

    const shipmentId = computed.input.shipment_id!;

    // Verify shipment + company access
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: shipment, error: shipErr } = await (supabase.from("shipments") as any)
      .select("id, company_id, customer_id, status, reference_number")
      .eq("id", shipmentId)
      .maybeSingle();

    if (shipErr || !shipment) {
      return { success: false, error: "الشحنة غير موجودة." };
    }

    if (isShipmentCancelled(shipment.status)) {
      return { success: false, error: CANCELLED_SHIPMENT_ERROR };
    }

    if (actor.role === "customer") {
      const company = await (deps?.getCustomerCompany ?? getCustomerCompany)();
      if (!company || shipment.company_id !== company.id) {
        return {
          success: false,
          error: "غير مصرح لك بإدارة تقدير الرسوم الجمركية لهذه الشحنة.",
        };
      }
    }

    const { line, calc, input } = computed;
    const payload = {
      shipment_id: shipment.id,
      company_id: shipment.company_id,
      created_by: actor.id,
      hs_code: line?.code ?? null,
      hs_description_ar:
        line?.description_ar ??
        (input.classification_status === "pending_review"
          ? "قيد المراجعة والتصنيف الجمركي"
          : null),
      tariff_line_id: line?.id ?? null,
      tariff_import_id: line?.import_id ?? null,
      classification_status: input.classification_status,
      goods_value: calc.goods_value,
      goods_currency: calc.goods_currency,
      fx_rate: calc.fx_rate,
      fx_rate_date: input.fx_rate_date,
      freight_amount: calc.freight_amount,
      insurance_amount: calc.insurance_amount,
      cif_egp: calc.cif_egp,
      net_weight_kg: calc.net_weight_kg,
      duty_rate_text: line?.duty_rate_text ?? null,
      duty_amount: calc.duty_amount,
      schedule_tax_rate_text: line?.schedule_tax_rate_text ?? null,
      schedule_tax_amount: calc.schedule_tax_amount,
      vat_rate_pct: calc.vat_rate_pct,
      vat_amount: calc.vat_amount,
      chamber_fee_amount: calc.chamber_fee_amount,
      health_insurance_amount: calc.health_insurance_amount,
      withholding_1pct_amount: calc.withholding_1pct_amount,
      service_fees_min: calc.service_fees_min,
      service_fees_max: calc.service_fees_max,
      total_estimated_cash_at_release: calc.total_estimated_cash_at_release,
      total_estimated_cost: calc.total_estimated_cost,
      origin_country: input.origin_country,
      origin_country_code: input.origin_country_code,
      notes: input.notes,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: savedRow, error: rpcErr } = await (supabase.rpc as any)(
      "save_shipment_duty_estimate",
      { p_payload: payload },
    );

    if (rpcErr || !savedRow) {
      console.error("[persistShipmentDutyEstimate] RPC error:", rpcErr?.message);
      return {
        success: false,
        error: rpcErr?.message || "تعذر حفظ تقدير الرسوم الجمركية.",
      };
    }

    const hsSummary = line?.code
      ? `البند ${line.code}`
      : "تصنيف قيد المراجعة (مش عارف الصنف)";

    await (deps?.recordShipmentActivityEvent ?? recordShipmentActivityEvent)({
      supabase,
      shipmentId: shipment.id,
      action: mode === "override" ? "duty_estimate_overridden" : "duty_estimate_saved",
      note:
        mode === "override"
          ? `تم تعديل التقدير الجمركي (${hsSummary}) — إجمالي الكاش التقديري عند الإفراج: ${calc.total_estimated_cash_at_release.toLocaleString("ar-EG")} ج.م`
          : `تم حفظ التقدير الجمركي (${hsSummary}) — إجمالي الكاش التقديري عند الإفراج: ${calc.total_estimated_cash_at_release.toLocaleString("ar-EG")} ج.م`,
      performedBy: actor.id,
      useAdminClient: true,
    });

    const doRevalidate = deps?.revalidatePath ?? revalidatePath;
    doRevalidate(`${routes.shipments}/${shipment.id}`);
    doRevalidate(`${routes.myShipments}/${shipment.id}`);

    return {
      success: true,
      estimate: savedRow as ShipmentDutyEstimate,
      warnings: calc.warnings,
      message: "تم حفظ التقدير الجمركي بنجاح.",
    };
  } catch (err) {
    console.error("[persistShipmentDutyEstimate] Unexpected error:", err);
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء حفظ التقدير الجمركي.",
    };
  }
}

export async function saveDutyEstimateAction(
  formData: FormData,
  deps?: SaveDutyEstimateDeps,
): Promise<DutyEstimateActionResult> {
  return persistShipmentDutyEstimate(formData, "save", deps);
}

export async function overrideDutyEstimateAction(
  formData: FormData,
  deps?: SaveDutyEstimateDeps,
): Promise<DutyEstimateActionResult> {
  return persistShipmentDutyEstimate(formData, "override", deps);
}
