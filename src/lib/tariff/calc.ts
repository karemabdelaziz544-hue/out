/**
 * Pure, Deterministic Egyptian Customs Duty & Tax Estimator
 *
 * Reuses decimal-safe integer piastres helpers (`toPiastres`, `fromPiastres`)
 * from `@/lib/shipments/financial-calculations` and performs all multiplication/
 * division in exact `BigInt` integer scaling with half-away-from-zero rounding
 * so binary floating-point drift never occurs.
 *
 * Option A withholding model:
 * - `withholding_1pct_amount` = 1% of CIF (EGP), collected at release as creditable advance tax.
 * - `total_estimated_cash_at_release` = duty + schedule_tax + vat + chamber_fee + health_insurance + withholding_1pct_amount.
 * - `total_estimated_cost` = duty + schedule_tax + vat + chamber_fee + health_insurance (withholding excluded).
 *
 * Note: Never adds artificial levies (development fees, fuel adjustments, etc.) not present
 * in the imported tariff line. No Supabase or external API calls.
 */

import { toPiastres, fromPiastres } from "../shipments/financial-calculations";
import { normalizeDigits } from "./normalize";
import type { DutyEstimateWarning, DutyRateType } from "../../types/tariff";

export const DEFAULT_GENERAL_VAT_PCT = 14;
export const DEFAULT_SERVICE_FEES_MIN = 250;
export const DEFAULT_SERVICE_FEES_MAX = 10000;

/**
 * Returns true ONLY when the tariff line duty or unit rate is priced
 * per kilogram or per litre (specific rate). Percentage-based lines do not
 * require net weight.
 */
export function requiresNetWeightOrVolume(
  line: {
    duty_rate_type?: DutyRateType | null;
    duty_rate_text?: string | null;
    specific_unit_text?: string | null;
  } | null | undefined,
): boolean {
  if (!line) return false;
  if (line.duty_rate_type === "specific") return true;
  const combined = `${line.specific_unit_text || ""} ${line.duty_rate_text || ""}`;
  return /(?:لكل\s*(?:كيلو|كجم|لتر)|\/\s*(?:كجم|كيلو|لتر))/i.test(combined);
}

const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B10 = BigInt(10);
const B100 = BigInt(100);
const B1000 = BigInt(1000);
const B1M = BigInt(1_000_000);
const B100M = BigInt(100_000_000);
const B1B = BigInt(1_000_000_000);

export interface DutyCalcInput {
  goods_value: number | string;
  goods_currency?: string | null;
  fx_rate?: number | string | null;
  freight_amount?: number | string | null;
  insurance_amount?: number | string | null;
  net_weight_kg?: number | string | null;
  duty_rate_type: DutyRateType;
  duty_rate_pct?: number | string | null;
  duty_rate_text?: string | null;
  specific_unit_text?: string | null;
  vat_rate_pct?: number | string | null;
  schedule_tax_rate_pct?: number | string | null;
  schedule_tax_rate_text?: string | null;
  chamber_fee_text?: string | null;
  health_insurance_text?: string | null;
  service_fees_min?: number | string | null;
  service_fees_max?: number | string | null;
}

export interface DutyCalcOutput {
  goods_value: number;
  goods_currency: string;
  fx_rate: number;
  freight_amount: number;
  insurance_amount: number;
  cif_egp: number;
  net_weight_kg: number | null;
  duty_rate_type: DutyRateType;
  duty_amount: number;
  schedule_tax_amount: number;
  vat_rate_pct: number;
  vat_amount: number;
  chamber_fee_amount: number;
  health_insurance_amount: number;
  withholding_1pct_amount: number;
  service_fees_min: number;
  service_fees_max: number;
  total_estimated_cash_at_release: number;
  total_estimated_cost: number;
  warnings: DutyEstimateWarning[];
}

export type DutyCalcResult =
  | { ok: true; data: DutyCalcOutput }
  | {
      ok: false;
      errorCode: "missing_net_weight" | "invalid_input";
      error: string;
    };

const DECIMAL_SCALED_REGEX = /^([+-])?(\d+)(?:\.(\d+))?$/;

function parseScaledBigInt(
  value: number | string,
  scaleDecimals: number,
  fieldName: string,
): bigint {
  let rawStr: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid numeric value for ${fieldName}: ${String(value)}`);
    }
    rawStr = value.toFixed(scaleDecimals + 2);
  } else {
    rawStr = normalizeDigits(String(value)).trim();
    if (!rawStr) {
      throw new Error(`Empty value for ${fieldName}`);
    }
  }

  const m = DECIMAL_SCALED_REGEX.exec(rawStr);
  if (!m) {
    throw new Error(`Invalid format for ${fieldName}: "${rawStr}"`);
  }

  const isNeg = m[1] === "-";
  const intPart = BigInt(m[2]);
  const fracRaw = m[3] ?? "";
  const padded = fracRaw.padEnd(scaleDecimals + 1, "0");
  const mainFrac = BigInt(padded.slice(0, scaleDecimals) || "0");
  const nextDigit = Number(padded.slice(scaleDecimals, scaleDecimals + 1) || "0");

  let factor = B1;
  for (let i = 0; i < scaleDecimals; i++) {
    factor *= B10;
  }
  let scaled = intPart * factor + mainFrac;
  if (nextDigit >= 5) {
    scaled += B1;
  }

  return isNeg && scaled !== B0 ? -scaled : scaled;
}

function roundDivHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= B0) {
    throw new Error("Denominator must be positive.");
  }
  const isNeg = numerator < B0;
  const absNum = isNeg ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * B2 >= denominator ? q + B1 : q;
  return isNeg && rounded !== B0 ? -rounded : rounded;
}

function extractFirstNumberFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const ascii = normalizeDigits(text);
  const m = ascii.match(/(\d+(?:\.\d+)?)/);
  return m ? m[1] : null;
}

function parseOptionalRatePct(
  explicitPct: number | string | null | undefined,
  text: string | null | undefined,
): { pct: string | null; unparsedText: boolean } {
  if (explicitPct !== null && explicitPct !== undefined && String(explicitPct).trim() !== "") {
    return { pct: normalizeDigits(String(explicitPct)).trim(), unparsedText: false };
  }
  if (!text) return { pct: null, unparsedText: false };
  const trimmed = normalizeDigits(text).trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || /لا\s*يوجد|معف|0\s*%?$/.test(trimmed)) {
    const num = extractFirstNumberFromText(trimmed);
    if (num && Number(num) === 0) return { pct: "0", unparsedText: false };
    return { pct: null, unparsedText: false };
  }
  const pctMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    return { pct: pctMatch[1], unparsedText: false };
  }
  return { pct: null, unparsedText: true };
}

function computeLineLevyPiastres(
  cifPiastres: bigint,
  text: string | null | undefined,
): { piastres: bigint; unparsedText: boolean } {
  if (!text) return { piastres: B0, unparsedText: false };
  const trimmed = normalizeDigits(text).trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || /لا\s*يوجد|معف/.test(trimmed)) {
    return { piastres: B0, unparsedText: false };
  }

  // Percentage levy e.g. "0.25%" -> % of CIF
  const pctMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const pctMicro = parseScaledBigInt(pctMatch[1], 6, "levy_pct");
    return {
      piastres: roundDivHalfAwayFromZero(cifPiastres * pctMicro, B100M),
      unparsedText: false,
    };
  }

  // Per-mille levy e.g. "2 في الألف" or "2‰" -> / 1000 of CIF
  const permilleMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:‰|في\s*الألف|بالألف|من\s*الألف)/);
  if (permilleMatch) {
    const permilleMicro = parseScaledBigInt(permilleMatch[1], 6, "levy_permille");
    return {
      piastres: roundDivHalfAwayFromZero(cifPiastres * permilleMicro, B1B),
      unparsedText: false,
    };
  }

  // Fixed EGP amount explicitly specified e.g. "50 ج.م" or "50 جنيه" / "50 جنية"
  const egpMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:ج\.?م|جني[هة]|EGP)/i);
  if (egpMatch) {
    return {
      piastres: BigInt(toPiastres(egpMatch[1], { fieldName: "levy_fixed", allowNegative: false })),
      unparsedText: false,
    };
  }

  // Plain zero
  if (/^0+(?:\.0+)?$/.test(trimmed)) {
    return { piastres: B0, unparsedText: false };
  }

  return { piastres: B0, unparsedText: true };
}

export function calculateEgyptianCustomsDuty(input: DutyCalcInput): DutyCalcResult {
  try {
    const warnings: DutyEstimateWarning[] = [];

    const goodsPiastres = BigInt(
      toPiastres(input.goods_value, { fieldName: "goods_value", allowNegative: false }),
    );
    const freightPiastres =
      input.freight_amount !== null &&
      input.freight_amount !== undefined &&
      String(input.freight_amount).trim() !== ""
        ? BigInt(
            toPiastres(input.freight_amount, {
              fieldName: "freight_amount",
              allowNegative: false,
            }),
          )
        : B0;
    const insurancePiastres =
      input.insurance_amount !== null &&
      input.insurance_amount !== undefined &&
      String(input.insurance_amount).trim() !== ""
        ? BigInt(
            toPiastres(input.insurance_amount, {
              fieldName: "insurance_amount",
              allowNegative: false,
            }),
          )
        : B0;

    const currency = (input.goods_currency || "EGP").trim().toUpperCase() || "EGP";
    const fxRaw =
      input.fx_rate !== null &&
      input.fx_rate !== undefined &&
      String(input.fx_rate).trim() !== ""
        ? input.fx_rate
        : 1;
    const fxMicro = parseScaledBigInt(fxRaw, 6, "fx_rate");
    if (fxMicro <= B0) {
      return {
        ok: false,
        errorCode: "invalid_input",
        error: "سعر الصرف يجب أن يكون أكبر من صفر.",
      };
    }

    const totalForeignPiastres = goodsPiastres + freightPiastres + insurancePiastres;
    const cifPiastres = roundDivHalfAwayFromZero(totalForeignPiastres * fxMicro, B1M);

    // ─── Customs Duty ────────────────────────────────────────────────────────
    let dutyPiastres = B0;
    const parsedNetWeight =
      input.net_weight_kg !== null &&
      input.net_weight_kg !== undefined &&
      String(input.net_weight_kg).trim() !== ""
        ? Number(normalizeDigits(String(input.net_weight_kg)).trim())
        : null;

    if (input.duty_rate_type === "ad_valorem") {
      const pctNum =
        input.duty_rate_pct !== null &&
        input.duty_rate_pct !== undefined &&
        String(input.duty_rate_pct).trim() !== ""
          ? parseScaledBigInt(input.duty_rate_pct, 6, "duty_rate_pct")
          : B0;
      if (pctNum < B0) {
        return {
          ok: false,
          errorCode: "invalid_input",
          error: "نسبة الضريبة الجمركية لا يمكن أن تكون سالبة.",
        };
      }
      dutyPiastres = roundDivHalfAwayFromZero(cifPiastres * pctNum, B100M);
    } else if (input.duty_rate_type === "specific") {
      if (
        input.net_weight_kg === null ||
        input.net_weight_kg === undefined ||
        String(input.net_weight_kg).trim() === ""
      ) {
        return {
          ok: false,
          errorCode: "missing_net_weight",
          error: "هذا البند يخضع لرسم نوعي بالكيلوجرام؛ يرجى إدخال الوزن الصافي (كجم) لحساب الرسوم.",
        };
      }
      const weightGrams = parseScaledBigInt(input.net_weight_kg, 3, "net_weight_kg");
      if (weightGrams <= B0) {
        return {
          ok: false,
          errorCode: "missing_net_weight",
          error: "الوزن الصافي (كجم) يجب أن يكون أكبر من صفر لحساب الرسم النوعي.",
        };
      }

      const perKgRaw =
        input.duty_rate_pct !== null &&
        input.duty_rate_pct !== undefined &&
        String(input.duty_rate_pct).trim() !== ""
          ? input.duty_rate_pct
          : extractFirstNumberFromText(input.specific_unit_text) ??
            extractFirstNumberFromText(input.duty_rate_text) ??
            "0";
      const ratePerKgPiastres = BigInt(
        toPiastres(perKgRaw, { fieldName: "specific_duty_rate", allowNegative: false }),
      );
      dutyPiastres = roundDivHalfAwayFromZero(ratePerKgPiastres * weightGrams, B1000);
    } else if (input.duty_rate_type === "discount") {
      dutyPiastres = B0;
      warnings.push({
        code: "duty_discount_not_computed",
        message:
          "فئة الصنف تخضع لتخفيض/نسبة خصم منصوص عليها في التعريفة؛ تم احتساب رسم الوارد بقيمة 0 ج.م لحين المراجعة.",
      });
    } else {
      // "none"
      dutyPiastres = B0;
      warnings.push({
        code: "duty_none_or_exempt",
        message:
          "لا توجد نسبة ضريبة وارد قياسية لهذا البند في التعريفة (تم احتساب رسم الوارد = 0 ج.م).",
      });
    }

    // ─── Schedule Tax (on CIF + Duty) ────────────────────────────────────────
    const schedParsed = parseOptionalRatePct(
      input.schedule_tax_rate_pct,
      input.schedule_tax_rate_text,
    );
    let scheduleTaxPiastres = B0;
    if (schedParsed.pct !== null) {
      const schedPctMicro = parseScaledBigInt(schedParsed.pct, 6, "schedule_tax_rate_pct");
      if (schedPctMicro > B0) {
        scheduleTaxPiastres = roundDivHalfAwayFromZero(
          (cifPiastres + dutyPiastres) * schedPctMicro,
          B100M,
        );
      }
    } else if (schedParsed.unparsedText) {
      warnings.push({
        code: "schedule_tax_manual_review",
        message: `ضريبة الجدول المذكورة في التعريفة (${input.schedule_tax_rate_text}) تحتاج مراجعة يدوية وقد لا تُحسب كنسبة مئوية مباشرة.`,
      });
    }

    // ─── Chamber Fee & Health Insurance (only if in tariff line) ─────────────
    const chamberRes = computeLineLevyPiastres(cifPiastres, input.chamber_fee_text);
    const healthRes = computeLineLevyPiastres(cifPiastres, input.health_insurance_text);
    if (chamberRes.unparsedText || healthRes.unparsedText) {
      warnings.push({
        code: "manual_levy_review",
        message:
          "يوجد رسم غرفة أو تأمين صحي بنص غير رقمي في البند؛ يرجى مراجعته مع المستخلص المختص.",
      });
    }

    // ─── VAT (on CIF + Duty + Schedule Tax + Chamber + Health) ──────────────
    let vatPctMicro: bigint;
    let vatPctNum: number;
    if (
      input.vat_rate_pct === null ||
      input.vat_rate_pct === undefined ||
      String(input.vat_rate_pct).trim() === ""
    ) {
      vatPctNum = DEFAULT_GENERAL_VAT_PCT;
      vatPctMicro = BigInt(DEFAULT_GENERAL_VAT_PCT) * B1M;
      warnings.push({
        code: "general_vat_applied",
        message:
          "نسبة ضريبة القيمة المضافة غير محددة في البند؛ تم تطبيق السعر العام (14%) تلقائيًا.",
      });
    } else {
      vatPctMicro = parseScaledBigInt(input.vat_rate_pct, 6, "vat_rate_pct");
      vatPctNum = Number(vatPctMicro) / 1_000_000;
    }

    const vatBasePiastres =
      cifPiastres +
      dutyPiastres +
      scheduleTaxPiastres +
      chamberRes.piastres +
      healthRes.piastres;
    const vatPiastres = roundDivHalfAwayFromZero(vatBasePiastres * vatPctMicro, B100M);

    // ─── Withholding 1% (CIF × 1%, creditable, separated from cost) ─────────
    const withholdingPiastres = roundDivHalfAwayFromZero(cifPiastres * B1, B100);

    // ─── Option A Totals ─────────────────────────────────────────────────────
    const totalCostPiastres =
      dutyPiastres +
      scheduleTaxPiastres +
      vatPiastres +
      chamberRes.piastres +
      healthRes.piastres;
    const totalCashAtReleasePiastres = totalCostPiastres + withholdingPiastres;

    const minFeePiastres =
      input.service_fees_min !== null && input.service_fees_min !== undefined
        ? toPiastres(input.service_fees_min, { fieldName: "service_fees_min", allowNegative: false })
        : toPiastres(DEFAULT_SERVICE_FEES_MIN);
    const maxFeePiastres =
      input.service_fees_max !== null && input.service_fees_max !== undefined
        ? toPiastres(input.service_fees_max, { fieldName: "service_fees_max", allowNegative: false })
        : toPiastres(DEFAULT_SERVICE_FEES_MAX);

    return {
      ok: true,
      data: {
        goods_value: fromPiastres(Number(goodsPiastres)),
        goods_currency: currency,
        fx_rate: Number(fxMicro) / 1_000_000,
        freight_amount: fromPiastres(Number(freightPiastres)),
        insurance_amount: fromPiastres(Number(insurancePiastres)),
        cif_egp: fromPiastres(Number(cifPiastres)),
        net_weight_kg: parsedNetWeight !== null && Number.isFinite(parsedNetWeight) ? parsedNetWeight : null,
        duty_rate_type: input.duty_rate_type,
        duty_amount: fromPiastres(Number(dutyPiastres)),
        schedule_tax_amount: fromPiastres(Number(scheduleTaxPiastres)),
        vat_rate_pct: vatPctNum,
        vat_amount: fromPiastres(Number(vatPiastres)),
        chamber_fee_amount: fromPiastres(Number(chamberRes.piastres)),
        health_insurance_amount: fromPiastres(Number(healthRes.piastres)),
        withholding_1pct_amount: fromPiastres(Number(withholdingPiastres)),
        service_fees_min: fromPiastres(minFeePiastres),
        service_fees_max: fromPiastres(maxFeePiastres),
        total_estimated_cash_at_release: fromPiastres(Number(totalCashAtReleasePiastres)),
        total_estimated_cost: fromPiastres(Number(totalCostPiastres)),
        warnings,
      },
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "invalid_input",
      error: err instanceof Error ? err.message : "بيانات الحساب الجمركي غير صالحة.",
    };
  }
}
