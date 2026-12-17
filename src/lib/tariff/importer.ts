import { createHash } from "node:crypto";
import {
  buildTariffSearchText,
  isValidHsCodeFormat,
  normalizeDigits,
  normalizeHsCode,
} from "./normalize";
import type { DutyRateType } from "../../types/tariff";

export interface RawTariffTxEntry {
  t?: string | null;
  le?: string | null;
  la?: string | null;
  r?: string | number | null;
  rn?: string | null;
}

export interface RawTariffJsonLine {
  // Verbose field names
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

  // Compact customs.gov.eg export keys (egypt-customs-tariff-8802-lines.json)
  c?: string;
  ch?: string;
  d?: string;
  s?: string;
  dn?: number | string | null;
  vn?: number | string | null;
  tx?: RawTariffTxEntry[];
  ix?: unknown[];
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
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = normalizeDigits(String(raw)).trim();
  if (!s) return null;
  const n = Number(s.replace(/%/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function classifyRateText(
  dutyText: string,
  explicitPct: number | null,
  explicitUnitText: string | null,
): {
  duty_rate_type: DutyRateType;
  duty_rate_pct: number | null;
  duty_rate_text: string;
  specific_unit_text: string | null;
} {
  const cleanText = dutyText.trim();
  const normText = normalizeDigits(cleanText);

  if (!cleanText && explicitPct === null) {
    return {
      duty_rate_type: "none",
      duty_rate_pct: null,
      duty_rate_text: "",
      specific_unit_text: explicitUnitText,
    };
  }

  if (/تخفيض|خصم|discount/i.test(normText)) {
    return {
      duty_rate_type: "discount",
      duty_rate_pct: explicitPct,
      duty_rate_text: cleanText,
      specific_unit_text: explicitUnitText,
    };
  }

  if (
    explicitUnitText ||
    (/كجم|كيلو|طن|لتر|وحدة|قطعة|جني[هة]/.test(normText) && !/%/.test(normText))
  ) {
    const m = normText.match(/(\d+(?:\.\d+)?)/);
    return {
      duty_rate_type: "specific",
      duty_rate_pct: explicitPct ?? (m ? Number(m[1]) : null),
      duty_rate_text: cleanText,
      specific_unit_text: explicitUnitText || cleanText || null,
    };
  }

  if (/^\d+(?:\.\d+)?%$/.test(normText) || /%/.test(normText) || explicitPct !== null) {
    const m = normText.match(/(\d+(?:\.\d+)?)/);
    const pct = explicitPct ?? (m ? Number(m[1]) : null);
    return {
      duty_rate_type: "ad_valorem",
      duty_rate_pct: pct,
      duty_rate_text: cleanText || (pct !== null ? `${pct}%` : ""),
      specific_unit_text: explicitUnitText,
    };
  }

  if (/معف|لا\s*يوجد|^-$|^—$/.test(normText)) {
    return {
      duty_rate_type: "none",
      duty_rate_pct: null,
      duty_rate_text: cleanText,
      specific_unit_text: explicitUnitText,
    };
  }

  return {
    duty_rate_type: "none",
    duty_rate_pct: explicitPct,
    duty_rate_text: cleanText,
    specific_unit_text: explicitUnitText,
  };
}

function inferDutyAndTaxes(raw: RawTariffJsonLine): {
  duty_rate_type: DutyRateType;
  duty_rate_pct: number | null;
  duty_rate_text: string;
  specific_unit_text: string | null;
  vat_rate_text: string | null;
  vat_rate_pct: number | null;
  schedule_tax_rate_text: string | null;
  schedule_tax_note: string | null;
  chamber_fee_text: string | null;
  health_insurance_text: string | null;
  agreements: unknown[];
} {
  if (Array.isArray(raw.tx)) {
    const txs = raw.tx;
    const mainDuty = txs.find((t) => t.t === "tax" && t.le === "Import Duty");
    const vatEntry = txs.find((t) => t.t === "tax" && t.le === "VAT");
    const tableEntry = txs.find(
      (t) => t.t === "tax" && (t.le === "Table Tax" || t.la === "ضريبة الجدول"),
    );
    const chamberEntry = txs.find(
      (t) => t.t === "tax" && String(t.le ?? "").includes("Chamber Fee"),
    );
    const healthEntry = txs.find(
      (t) => t.t === "tax" && String(t.le ?? "").includes("Health Insurance"),
    );

    const agreements = txs.filter(
      (t) =>
        t.t === "agreement" ||
        (t.t === "tax" && String(t.le ?? "").startsWith("Import Duty (")),
    );

    const dutyText = mainDuty?.r != null ? String(mainDuty.r).trim() : "";
    const explicitPct = parseNullableNumber(raw.dn ?? raw.duty_rate_pct);
    const explicitUnitText = raw.specific_unit_text
      ? String(raw.specific_unit_text).trim()
      : null;

    const classified = !mainDuty && !dutyText
      ? {
          duty_rate_type: "none" as DutyRateType,
          duty_rate_pct: null,
          duty_rate_text: "",
          specific_unit_text: explicitUnitText,
        }
      : classifyRateText(dutyText, explicitPct, explicitUnitText);

    const vatText =
      vatEntry?.r != null
        ? String(vatEntry.r).trim()
        : raw.vat_rate_text
          ? String(raw.vat_rate_text).trim()
          : null;
    // Preserve numeric 0 (e.g. vn: 0.0 / VAT: "0%")
    const rawVn = raw.vn !== undefined ? raw.vn : raw.vat_rate_pct;
    const vatPct =
      parseNullableNumber(rawVn) ?? (vatText !== null ? parseNullableNumber(vatText) : null);

    return {
      ...classified,
      vat_rate_text: vatText,
      vat_rate_pct: vatPct,
      schedule_tax_rate_text: tableEntry?.r != null ? String(tableEntry.r).trim() : null,
      schedule_tax_note: tableEntry?.rn != null ? String(tableEntry.rn).trim() : null,
      chamber_fee_text: chamberEntry?.r != null ? String(chamberEntry.r).trim() : null,
      health_insurance_text: healthEntry?.r != null ? String(healthEntry.r).trim() : null,
      agreements,
    };
  }

  // Fallback for verbose JSON objects
  const dutyText = (raw.duty_rate_text ?? raw.duty_rate ?? "").trim();
  const explicitType = raw.duty_rate_type?.trim() as DutyRateType | undefined;
  const explicitPct = parseNullableNumber(raw.duty_rate_pct ?? raw.dn);
  const explicitUnitText = raw.specific_unit_text ? String(raw.specific_unit_text).trim() : null;

  let classified;
  if (explicitType && VALID_RATE_TYPES.has(explicitType)) {
    let pct = explicitPct;
    if (pct === null && explicitType === "ad_valorem") {
      const m = normalizeDigits(dutyText).match(/(\d+(?:\.\d+)?)/);
      if (m) pct = Number(m[1]);
    }
    classified = {
      duty_rate_type: explicitType,
      duty_rate_pct: pct,
      duty_rate_text: dutyText,
      specific_unit_text: explicitUnitText,
    };
  } else {
    classified = classifyRateText(dutyText, explicitPct, explicitUnitText);
  }

  const vatText = raw.vat_rate_text ? String(raw.vat_rate_text).trim() : null;
  const rawVn = raw.vat_rate_pct !== undefined ? raw.vat_rate_pct : raw.vn;
  const vatPct =
    parseNullableNumber(rawVn) ?? (vatText !== null ? parseNullableNumber(vatText) : null);

  return {
    ...classified,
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
    const rawCode = String(raw.code ?? raw.hs_code ?? raw.c ?? "").trim();
    const formattedCode = isValidHsCodeFormat(rawCode)
      ? normalizeDigits(rawCode)
      : normalizeHsCode(rawCode);
    if (!formattedCode || !isValidHsCodeFormat(formattedCode)) {
      throw new Error(
        `البند رقم ${i + 1} يحتوي على كود غير صالح: "${rawCode}" (المتوقع NN/NN/NN/NN/NN).`,
      );
    }

    if (seenCodes.has(formattedCode)) {
      throw new Error(`كود البند مكرر في الملف: ${formattedCode}`);
    }
    seenCodes.add(formattedCode);

    const descriptionAr = String(
      raw.description_ar ?? raw.description ?? raw.d ?? "",
    ).trim();
    if (!descriptionAr) {
      throw new Error(`البند ${formattedCode} لا يحتوي على وصف عربي.`);
    }

    const chapter = String(raw.chapter ?? raw.ch ?? formattedCode.slice(0, 2)).trim();
    const taxes = inferDutyAndTaxes(raw);

    if (!taxes.duty_rate_text.trim()) {
      linesWithNoDutyEntry++;
      rateSet.add("(بدون فئة)");
    } else {
      rateSet.add(taxes.duty_rate_text.trim());
      if (taxes.duty_rate_type !== "ad_valorem") {
        linesWithNonPercentageDuty++;
      }
    }

    const instructions = Array.isArray(raw.instructions)
      ? raw.instructions
      : Array.isArray(raw.ix)
        ? raw.ix
        : [];

    normalized.push({
      code: formattedCode,
      chapter,
      description_ar: descriptionAr,
      duty_rate_text: taxes.duty_rate_text,
      duty_rate_pct: taxes.duty_rate_pct,
      duty_rate_type: taxes.duty_rate_type,
      specific_unit_text: taxes.specific_unit_text,
      vat_rate_text: taxes.vat_rate_text,
      vat_rate_pct: taxes.vat_rate_pct,
      schedule_tax_rate_text: taxes.schedule_tax_rate_text,
      schedule_tax_note: taxes.schedule_tax_note,
      chamber_fee_text: taxes.chamber_fee_text,
      health_insurance_text: taxes.health_insurance_text,
      agreements: taxes.agreements,
      instructions,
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
