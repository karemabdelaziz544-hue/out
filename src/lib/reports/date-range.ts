import { REPORTS_TIMEZONE } from "./constants";
import type { ReportPresetKey, ReportPresetOption, ResolvedDateRange } from "./types";

export const PRESET_OPTIONS: readonly ReportPresetOption[] = [
  { key: "today", label: "اليوم" },
  { key: "last_7_days", label: "آخر ٧ أيام" },
  { key: "last_30_days", label: "آخر ٣٠ يوم" },
  { key: "this_month", label: "هذا الشهر" },
  { key: "last_month", label: "الشهر الماضي" },
  { key: "this_year", label: "هذا العام" },
  { key: "custom", label: "مخصص" },
] as const;

const PRESET_LABEL_MAP: Record<ReportPresetKey, string> = {
  today: "اليوم",
  last_7_days: "آخر ٧ أيام",
  last_30_days: "آخر ٣٠ يوم",
  this_month: "هذا الشهر",
  last_month: "الشهر الماضي",
  this_year: "هذا العام",
  custom: "فترة مخصصة",
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is a real Gregorian calendar date in YYYY-MM-DD format.
 */
export function isValidIsoDate(value: string | undefined | null): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const [yStr, mStr, dStr] = value.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Africa/Cairo timezone.
 */
export function getCairoTodayIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORTS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftIsoDays(iso: string, deltaDays: number): string {
  const dt = parseIsoUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcIso(dt);
}

/**
 * Computes inclusive { start, end } ISO dates for any named preset relative to `now` in Africa/Cairo.
 */
export function computePresetDateRange(
  preset: Exclude<ReportPresetKey, "custom">,
  now: Date = new Date(),
): { start: string; end: string } {
  const today = getCairoTodayIso(now);
  const [y, m] = today.split("-").map(Number);

  switch (preset) {
    case "today":
      return { start: today, end: today };
    case "last_7_days":
      return { start: shiftIsoDays(today, -6), end: today };
    case "last_30_days":
      return { start: shiftIsoDays(today, -29), end: today };
    case "this_month":
      return {
        start: `${String(y)}-${String(m).padStart(2, "0")}-01`,
        end: today,
      };
    case "last_month": {
      const firstOfThisMonth = new Date(Date.UTC(y, m - 1, 1));
      const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 86_400_000);
      const firstOfPrevMonth = new Date(
        Date.UTC(lastOfPrevMonth.getUTCFullYear(), lastOfPrevMonth.getUTCMonth(), 1),
      );
      return {
        start: formatUtcIso(firstOfPrevMonth),
        end: formatUtcIso(lastOfPrevMonth),
      };
    }
    case "this_year":
      return { start: `${String(y)}-01-01`, end: today };
  }
}

/**
 * Formats an ISO YYYY-MM-DD calendar date in Arabic (ar-EG) words.
 */
export function formatIsoDateArabicWords(iso: string): string {
  const dt = parseIsoUtc(iso);
  return new Intl.DateTimeFormat("ar-EG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

const NAMED_PRESETS: readonly Exclude<ReportPresetKey, "custom">[] = [
  "today",
  "last_7_days",
  "last_30_days",
  "this_month",
  "last_month",
  "this_year",
];

function isNamedPreset(value: string | undefined): value is Exclude<ReportPresetKey, "custom"> {
  return Boolean(value && (NAMED_PRESETS as readonly string[]).includes(value));
}

/**
 * Resolves URL searchParams into an inclusive { start, end }, active preset, and Arabic description.
 * Defaults to last 30 days when start and end are absent or invalid.
 */
export function resolveReportDateRange(
  params: { start?: string; end?: string; preset?: string },
  now: Date = new Date(),
): ResolvedDateRange {
  let preset: ReportPresetKey = "last_30_days";
  let start: string;
  let end: string;

  const hasValidStart = isValidIsoDate(params.start);
  const hasValidEnd = isValidIsoDate(params.end);

  if (hasValidStart && hasValidEnd) {
    if (params.start! <= params.end!) {
      start = params.start!;
      end = params.end!;
    } else {
      start = params.end!;
      end = params.start!;
    }

    if (params.preset === "custom") {
      preset = "custom";
    } else if (isNamedPreset(params.preset)) {
      const expected = computePresetDateRange(params.preset, now);
      preset = expected.start === start && expected.end === end ? params.preset : "custom";
    } else {
      const matched = NAMED_PRESETS.find((k) => {
        const expected = computePresetDateRange(k, now);
        return expected.start === start && expected.end === end;
      });
      preset = matched ?? "custom";
    }
  } else if (isNamedPreset(params.preset)) {
    preset = params.preset;
    ({ start, end } = computePresetDateRange(preset, now));
  } else {
    preset = "last_30_days";
    ({ start, end } = computePresetDateRange("last_30_days", now));
  }

  const presetLabelAr = PRESET_LABEL_MAP[preset];
  const rangeLabelAr =
    start === end
      ? `${presetLabelAr} — ${formatIsoDateArabicWords(start)}`
      : `${presetLabelAr} — من ${formatIsoDateArabicWords(start)} إلى ${formatIsoDateArabicWords(end)}`;

  return {
    preset,
    start,
    end,
    rangeLabelAr,
    presetLabelAr,
  };
}
