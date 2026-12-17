import { createHash } from "node:crypto";
import {
  buildTariffSearchText,
  isValidHsCodeFormat,
  normalizeDigits,
  normalizeHsCode,
} from "./normalize";
import type { DutyRateType } from "../../types/tariff";

export interface RawTariffJsonLine {
  code?: string;
  hs_code?: string;
  chapter?: string;
  description_ar?: string;
  description?: string;
  duty_rate_text?: string;
  duty_rate?: string;
  duty_rate_pct?: number | string | null;
  duty_rate_type?: string | null;
  specific_unit_text?: string | null;
  vat_rate_text?: string | null;
  vat_rate_pct?: number | string | null;
  schedule_tax_rate_text?: string | null;
  schedule_tax_note?: string | null;
  chamber_fee_text?: string | null;
  health_insurance_text?: string | null;
  agreements?: unknown[];
  instructions?: unknown[];
  source_url?: string | null;
}

export interface NormalizedTariffLineRecord {
  code: string;
  chapter: string;
  description_ar: string;
  duty_rate_text: string;
  duty_rate_pct: number | null;
  duty_rate_type: DutyRateType;
  specific_unit_text: string | null;
  vat_rate_text: string | null;
  vat_rate_pct: number | null;
  schedule_tax_rate_text: string | null;
  schedule_tax_note: string | null;
  chamber_fee_text: string | null;
  health_insurance_text: string | null;
  agreements: unknown[];
  instructions: unknown[];
  search_text: string;
  source_url: string | null;
}

export interface TariffImportSummary {
  totalLines: number;
  linesWithNoDutyEntry: number;
  linesWithNonPercentageDuty: number;
  distinctRateStrings: string[];
  checksum: string;
}

export interface TariffDiffResult {
  added: string[];
  removed: string[];
  rateChanged: Array<{
    code: string;
    oldRate: string;
    newRate: string;
  }>;
}

const VALID_RATE_TYPES = new Set<DutyRateType>(["ad_valorem", "specific", "discount", "none"]);

function parseNullableNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const s = normalizeDigits(String(raw)).trim();
  if (!s) return null;
  const n = Number(s.replace(/%/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function inferDutyRate(raw: RawTariffJsonLine): {
  duty_rate_type: DutyRateType;
  duty_rate_pct: number | null;
  duty_rate_text: string;
} {
  const dutyText = (raw.duty_rate_text ?? raw.duty_rate ?? "").trim();
  const normText = normalizeDigits(dutyText);
  const explicitType = raw.duty_rate_type?.trim() as DutyRateType | undefined;
  const explicitPct = parseNullableNumber(raw.duty_rate_pct);

  if (explicitType && VALID_RATE_TYPES.has(explicitType)) {
    let pct = explicitPct;
    if (pct === null && explicitType === "ad_valorem") {
      const m = normText.match(/(\d+(?:\.\d+)?)/);
      if (m) pct = Number(m[1]);
    }
    return {
      duty_rate_type: explicitType,
      duty_rate_pct: pct,
      duty_rate_text: dutyText,
    };
  }

  if (/تخفيض|خصم|discount/i.test(normText)) {
    return {
      duty_rate_type: "discount",
      duty_rate_pct: explicitPct,
      duty_rate_text: dutyText,
    };
  }

  if (
    raw.specific_unit_text?.trim() ||
    (/كجم|كيلو|طن|لتر|وحدة|قطعة|جنيه/.test(normText) && !/%/.test(normText))
  ) {
    const m = normText.match(/(\d+(?:\.\d+)?)/);
    return {
      duty_rate_type: "specific",
      duty_rate_pct: explicitPct ?? (m ? Number(m[1]) : null),
      duty_rate_text: dutyText,
    };
  }

  if (explicitPct !== null || /%/.test(normText)) {
    const m = normText.match(/(\d+(?:\.\d+)?)/);
    const pct = explicitPct ?? (m ? Number(m[1]) : null);
    return {
      duty_rate_type: "ad_valorem",
      duty_rate_pct: pct,
      duty_rate_text: dutyText || (pct !== null ? `${pct}%` : ""),
    };
  }

  if (/معف|لا\s*يوجد|^-$|^—$|^$/.test(normText)) {
    return {
      duty_rate_type: "none",
      duty_rate_pct: null,
      duty_rate_text: dutyText,
    };
  }

  return {
    duty_rate_type: "none",
    duty_rate_pct: explicitPct,
    duty_rate_text: dutyText,
  };
}

export function extractRawLinesArray(jsonPayload: unknown): {
  lines: RawTariffJsonLine[];
  sourceUrl: string | null;
  notes: string | null;
} {
  if (Array.isArray(jsonPayload)) {
    return { lines: jsonPayload as RawTariffJsonLine[], sourceUrl: null, notes: null };
  }
  if (jsonPayload && typeof jsonPayload === "object") {
    const obj = jsonPayload as Record<string, unknown>;
    const candidate = obj.lines ?? obj.items ?? obj.data ?? obj.records;
    if (Array.isArray(candidate)) {
      return {
        lines: candidate as RawTariffJsonLine[],
        sourceUrl: typeof obj.source_url === "string" ? obj.source_url : null,
        notes: typeof obj.notes === "string" ? obj.notes : null,
      };
    }
  }
  throw new Error(
    "صيغة ملف التعريفة غير مدعومة؛ يجب أن يكون مصفوفة JSON أو كائنًا يحتوي على lines / items / data.",
  );
}

export function parseAndValidateTariffLines(
  rawLines: readonly RawTariffJsonLine[],
): {
  lines: NormalizedTariffLineRecord[];
  summary: TariffImportSummary;
} {
  if (rawLines.length === 0) {
    throw new Error("ملف التعريفة فارغ ولا يحتوي على أي بنود.");
  }

  const seenCodes = new Set<string>();
  const normalized: NormalizedTariffLineRecord[] = [];
  const rateSet = new Set<string>();
  let linesWithNoDutyEntry = 0;
  let linesWithNonPercentageDuty = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const rawCode = String(raw.code ?? raw.hs_code ?? "").trim();
    const formattedCode = isValidHsCodeFormat(rawCode) ? normalizeDigits(rawCode) : normalizeHsCode(rawCode);
    if (!formattedCode || !isValidHsCodeFormat(formattedCode)) {
      throw new Error(`البند رقم ${i + 1} يحتوي على كود غير صالح: "${rawCode}" (المتوقع NN/NN/NN/NN/NN).`);
    }

    if (seenCodes.has(formattedCode)) {
      throw new Error(`كود البند مكرر في الملف: ${formattedCode}`);
    }
    seenCodes.add(formattedCode);

    const descriptionAr = String(raw.description_ar ?? raw.description ?? "").trim();
    if (!descriptionAr) {
      throw new Error(`البند ${formattedCode} لا يحتوي على وصف عربي.`);
    }

    const chapter = String(raw.chapter ?? formattedCode.slice(0, 2)).trim();
    const duty = inferDutyRate(raw);

    if (!duty.duty_rate_text.trim()) {
      linesWithNoDutyEntry++;
    } else if (duty.duty_rate_type !== "ad_valorem") {
      linesWithNonPercentageDuty++;
    }

    if (duty.duty_rate_text.trim()) {
      rateSet.add(duty.duty_rate_text.trim());
    } else {
      rateSet.add("(بدون فئة)");
    }

    const vatText = raw.vat_rate_text ? String(raw.vat_rate_text).trim() : null;
    const vatPct =
      parseNullableNumber(raw.vat_rate_pct) ??
      (vatText ? parseNullableNumber(vatText) : null);

    normalized.push({
      code: formattedCode,
      chapter,
      description_ar: descriptionAr,
      duty_rate_text: duty.duty_rate_text,
      duty_rate_pct: duty.duty_rate_pct,
      duty_rate_type: duty.duty_rate_type,
      specific_unit_text: raw.specific_unit_text ? String(raw.specific_unit_text).trim() : null,
      vat_rate_text: vatText,
      vat_rate_pct: vatPct,
      schedule_tax_rate_text: raw.schedule_tax_rate_text
        ? String(raw.schedule_tax_rate_text).trim()
        : null,
      schedule_tax_note: raw.schedule_tax_note ? String(raw.schedule_tax_note).trim() : null,
      chamber_fee_text: raw.chamber_fee_text ? String(raw.chamber_fee_text).trim() : null,
      health_insurance_text: raw.health_insurance_text
        ? String(raw.health_insurance_text).trim()
        : null,
      agreements: Array.isArray(raw.agreements) ? raw.agreements : [],
      instructions: Array.isArray(raw.instructions) ? raw.instructions : [],
      search_text: buildTariffSearchText(formattedCode, descriptionAr),
      source_url: raw.source_url ? String(raw.source_url).trim() : null,
    });
  }

  const canonicalForHash = [...normalized]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((l) => [
      l.code,
      l.description_ar,
      l.duty_rate_text,
      l.duty_rate_pct,
      l.duty_rate_type,
      l.vat_rate_text,
      l.vat_rate_pct,
      l.schedule_tax_rate_text,
      l.chamber_fee_text,
      l.health_insurance_text,
    ]);
  const checksum = createHash("sha256").update(JSON.stringify(canonicalForHash)).digest("hex");

  return {
    lines: normalized,
    summary: {
      totalLines: normalized.length,
      linesWithNoDutyEntry,
      linesWithNonPercentageDuty,
      distinctRateStrings: Array.from(rateSet).sort(),
      checksum,
    },
  };
}

export function diffTariffLines(
  existingLines: ReadonlyArray<{
    code: string;
    duty_rate_text: string;
    duty_rate_pct: number | null;
    vat_rate_text: string | null;
    schedule_tax_rate_text: string | null;
  }>,
  incomingLines: readonly NormalizedTariffLineRecord[],
): TariffDiffResult {
  const existingMap = new Map(existingLines.map((l) => [l.code, l]));
  const incomingMap = new Map(incomingLines.map((l) => [l.code, l]));

  const added: string[] = [];
  const removed: string[] = [];
  const rateChanged: TariffDiffResult["rateChanged"] = [];

  for (const inc of incomingLines) {
    const prev = existingMap.get(inc.code);
    if (!prev) {
      added.push(inc.code);
      continue;
    }
    const oldSig = `${prev.duty_rate_text}|${prev.duty_rate_pct ?? ""}|${prev.vat_rate_text ?? ""}|${prev.schedule_tax_rate_text ?? ""}`;
    const newSig = `${inc.duty_rate_text}|${inc.duty_rate_pct ?? ""}|${inc.vat_rate_text ?? ""}|${inc.schedule_tax_rate_text ?? ""}`;
    if (oldSig !== newSig) {
      rateChanged.push({
        code: inc.code,
        oldRate: prev.duty_rate_text || String(prev.duty_rate_pct ?? ""),
        newRate: inc.duty_rate_text || String(inc.duty_rate_pct ?? ""),
      });
    }
  }

  for (const prev of existingLines) {
    if (!incomingMap.has(prev.code)) {
      removed.push(prev.code);
    }
  }

  added.sort();
  removed.sort();
  rateChanged.sort((a, b) => a.code.localeCompare(b.code));

  return { added, removed, rateChanged };
}
