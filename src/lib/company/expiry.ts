/**
 * Pure Company Document Expiry & Reminder Helpers
 *
 * Kept free of `"use server"` and Node-only APIs so both client components,
 * server actions, cron handlers, and unit tests can share one source of truth
 * using Africa/Cairo calendar dates.
 */

import type { Company, CompanyDocument, CompanyDocumentType } from "@/types";

export const EXPIRY_WARNING_WINDOW_DAYS = 30;
export const EXPIRY_REMINDER_THRESHOLDS = [30, 14, 7, 1] as const;
export type ExpiryReminderThreshold = (typeof EXPIRY_REMINDER_THRESHOLDS)[number] | 0;

export type CompanyPaperExpiryColumn =
  | "commercial_registration_expiry"
  | "tax_card_expiry"
  | "import_card_expiry"
  | "vat_expiry";

export type CompanyExpiryState = "expired" | "expiring" | "valid" | "missing";

export interface CompanyExpiryPaperDef {
  documentKey: CompanyDocumentType;
  column: CompanyPaperExpiryColumn;
  labelAr: string;
}

export const COMPANY_EXPIRY_PAPER_DEFS: readonly CompanyExpiryPaperDef[] = [
  {
    documentKey: "commercial_registration",
    column: "commercial_registration_expiry",
    labelAr: "السجل التجاري",
  },
  {
    documentKey: "tax_card",
    column: "tax_card_expiry",
    labelAr: "البطاقة الضريبية",
  },
  {
    documentKey: "import_card",
    column: "import_card_expiry",
    labelAr: "البطاقة الاستيرادية",
  },
  {
    documentKey: "vat",
    column: "vat_expiry",
    labelAr: "شهادة القيمة المضافة",
  },
] as const;

export interface CompanyExpiryAlertItem {
  documentKey: string;
  labelAr: string;
  expiresOn: string;
  daysLeft: number;
  state: "expired" | "expiring";
  source: "company_profile" | "company_document" | "customer_document";
}

export interface CustomerDocumentExpiryInput {
  id: string;
  title?: string | null;
  document_type?: string | null;
  expires_at?: string | null;
}

export type CompanyExpiryInputs = Partial<
  Record<CompanyPaperExpiryColumn, string | null | undefined>
>;

/**
 * Returns today's YYYY-MM-DD calendar date in Africa/Cairo timezone.
 */
export function getCairoTodayIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Validates and normalizes an optional YYYY-MM-DD date string.
 */
export function parseOptionalIsoDate(
  raw: FormDataEntryValue | string | null | undefined,
  fieldLabel = "تاريخ الانتهاء",
): { valid: true; value: string | null } | { valid: false; error: string } {
  if (raw === null || raw === undefined) {
    return { valid: true, value: null };
  }
  const str = String(raw).trim();
  if (!str) {
    return { valid: true, value: null };
  }
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    return { valid: false, error: `${fieldLabel} غير صالح؛ يجب أن يكون بصيغة YYYY-MM-DD.` };
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return { valid: false, error: `${fieldLabel} غير صالح.` };
  }

  return { valid: true, value: str };
}

function parseIsoDateUtcMs(isoDate: string): number | null {
  const clean = isoDate.trim().slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/**
 * Computes signed calendar day difference (`targetIso - todayIso`).
 * Negative or 0 means expired on or before today.
 */
export function diffCalendarDays(targetIso: string, todayIso: string): number | null {
  const targetMs = parseIsoDateUtcMs(targetIso);
  const todayMs = parseIsoDateUtcMs(todayIso);
  if (targetMs === null || todayMs === null) return null;
  return Math.round((targetMs - todayMs) / 86_400_000);
}

/**
 * Classifies days left into expired / expiring (1..30) / valid (>30) / missing.
 */
export function classifyExpiryDays(daysLeft: number | null): CompanyExpiryState {
  if (daysLeft === null) return "missing";
  if (daysLeft <= 0) return "expired";
  if (daysLeft <= EXPIRY_WARNING_WINDOW_DAYS) return "expiring";
  return "valid";
}

/**
 * Resolves whether a paper with `daysLeft` triggers a reminder:
 * - exact match on 30, 14, 7, 1 -> that threshold
 * - <= 0 -> final expiry threshold `0` (sent once per expiry date)
 * - otherwise -> null
 */
export function resolveReminderThreshold(
  daysLeft: number,
): ExpiryReminderThreshold | null {
  if (daysLeft <= 0) return 0;
  if (daysLeft === 30 || daysLeft === 14 || daysLeft === 7 || daysLeft === 1) {
    return daysLeft;
  }
  return null;
}

export interface ExpiredCompanyPaper {
  documentKey: CompanyDocumentType;
  column: CompanyPaperExpiryColumn;
  labelAr: string;
  expiresOn: string;
  daysExpired: number;
}

/**
 * Checks the 4 core company papers against today in Cairo time.
 * Any paper whose expiry date is today or earlier (daysLeft <= 0) is considered expired.
 */
export function getExpiredCompanyPapers(
  company: Pick<
    Company,
    | "commercial_registration_expiry"
    | "tax_card_expiry"
    | "import_card_expiry"
    | "vat_expiry"
  > | CompanyExpiryInputs | null | undefined,
  todayIso: string = getCairoTodayIso(),
): ExpiredCompanyPaper[] {
  if (!company) return [];
  const expired: ExpiredCompanyPaper[] = [];

  for (const def of COMPANY_EXPIRY_PAPER_DEFS) {
    const rawDate = company[def.column];
    if (!rawDate) continue;
    const cleanDate = String(rawDate).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(cleanDate, todayIso);
    if (daysLeft !== null && daysLeft <= 0) {
      expired.push({
        documentKey: def.documentKey,
        column: def.column,
        labelAr: def.labelAr,
        expiresOn: cleanDate,
        daysExpired: Math.abs(daysLeft),
      });
    }
  }

  return expired;
}

/**
 * Builds the Arabic shipment-creation blocking error naming every expired paper & its date,
 * plus the company name for staff/admin flows.
 */
export function buildExpiredPapersBlockMessage(
  expiredPapers: readonly ExpiredCompanyPaper[],
  options: { companyName?: string | null; isAdmin?: boolean } = {},
): string {
  const paperParts = expiredPapers.map(
    (p) => `«${p.labelAr}» (منتهي بتاريخ ${p.expiresOn})`,
  );
  const listText = paperParts.join("، ");
  const companyLabel = options.companyName?.trim()
    ? `شركة ${options.companyName.trim()}`
    : "الشركة المختارة";

  if (options.isAdmin) {
    return `لا يمكن إنشاء شحنة جديدة لـ${companyLabel} لوجود مستندات منتهية الصلاحية: ${listText}. يرجى تحديث تواريخ الصلاحية من صفحة صلاحية الشركات أو بيانات الشركة أولًا.`;
  }

  return `لا يمكن إنشاء شحنة جديدة لوجود مستندات منتهية الصلاحية في بيانات شركتك: ${listText}. يرجى تحديث تواريخ الصلاحية في صفحة بيانات الشركة (/company) أولًا.`;
}

const UPLOADED_DOC_LABELS: Record<CompanyDocumentType, string> = {
  commercial_registration: "ملف السجل التجاري",
  tax_card: "ملف البطاقة الضريبية",
  import_card: "ملف البطاقة الاستيرادية",
  vat: "ملف شهادة القيمة المضافة",
};

/**
 * Collects every expired or <= 30-day expiring paper across the 4 company profile dates,
 * uploaded company_documents.expires_at rows, and uploaded documents.expires_at rows,
 * sorted nearest expiry first.
 */
export function getCompanyExpiryAlerts(
  company: Company | null | undefined,
  companyDocuments: readonly CompanyDocument[] = [],
  todayIso: string = getCairoTodayIso(),
  customerDocuments: readonly CustomerDocumentExpiryInput[] = [],
): CompanyExpiryAlertItem[] {
  if (!company) return [];
  const alerts: CompanyExpiryAlertItem[] = [];

  for (const def of COMPANY_EXPIRY_PAPER_DEFS) {
    const rawDate = company[def.column];
    if (!rawDate) continue;
    const cleanDate = String(rawDate).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(cleanDate, todayIso);
    if (daysLeft === null) continue;
    if (daysLeft <= EXPIRY_WARNING_WINDOW_DAYS) {
      alerts.push({
        documentKey: def.documentKey,
        labelAr: def.labelAr,
        expiresOn: cleanDate,
        daysLeft,
        state: daysLeft <= 0 ? "expired" : "expiring",
        source: "company_profile",
      });
    }
  }

  for (const doc of companyDocuments) {
    if (!doc.expires_at) continue;
    const cleanDate = String(doc.expires_at).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(cleanDate, todayIso);
    if (daysLeft === null) continue;
    if (daysLeft <= EXPIRY_WARNING_WINDOW_DAYS) {
      alerts.push({
        documentKey: `document:${doc.id}`,
        labelAr: UPLOADED_DOC_LABELS[doc.document_type] || "مستند شركة مرفوع",
        expiresOn: cleanDate,
        daysLeft,
        state: daysLeft <= 0 ? "expired" : "expiring",
        source: "company_document",
      });
    }
  }

  for (const doc of customerDocuments) {
    if (!doc.expires_at) continue;
    const cleanDate = String(doc.expires_at).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(cleanDate, todayIso);
    if (daysLeft === null) continue;
    if (daysLeft <= EXPIRY_WARNING_WINDOW_DAYS) {
      alerts.push({
        documentKey: `document:${doc.id}`,
        labelAr: doc.title?.trim() || doc.document_type?.trim() || "مستند مرفوع",
        expiresOn: cleanDate,
        daysLeft,
        state: daysLeft <= 0 ? "expired" : "expiring",
        source: "customer_document",
      });
    }
  }

  return alerts.sort((a, b) => a.daysLeft - b.daysLeft);
}

/**
 * Exact reminder copy required for WhatsApp free-form text and notifications.
 */
export function buildDocumentExpiryReminderText(params: {
  companyName: string;
  documentName: string;
  expiryDate: string;
  daysLeft: number;
}): string {
  const company = params.companyName.trim() || "العميل";
  const docName = params.documentName.trim();
  const dateStr = params.expiryDate.trim().slice(0, 10);

  if (params.daysLeft <= 0) {
    return `${docName} الخاص بشركة ${company} منتهي الصلاحية بتاريخ ${dateStr}. يرجى تجديده فورًا لتفادي إيقاف إنشاء الشحنات الجديدة.`;
  }

  return `${docName} الخاص بشركة ${company} ينتهي بتاريخ ${dateStr}، باقي ${params.daysLeft} يوم. يرجى تجديده.`;
}

export type AdminExpiryFilter = "all" | "expired" | "expiring";

/**
 * Checks whether a company has at least one paper in the given state (`expired` or `expiring`).
 */
export function hasCompanyPaperInState(
  papers: Record<string, { state: CompanyExpiryState }>,
  state: "expired" | "expiring",
): boolean {
  return Object.values(papers).some((paper) => paper.state === state);
}

/**
 * Filters company expiry rows by paper state rather than overall worst state:
 * a company with an expired paper AND an expiring paper matches both filters.
 */
export function matchesCompanyExpiryFilter(
  row: { papers: Record<string, { state: CompanyExpiryState }> },
  filter: AdminExpiryFilter,
): boolean {
  if (filter === "all") return true;
  return hasCompanyPaperInState(row.papers, filter);
}

/**
 * Computes filter pill and header counts matching `matchesCompanyExpiryFilter`.
 */
export function countCompanyExpiryFilters<
  T extends {
    papers: Record<string, { state: CompanyExpiryState }>;
    overallState: "expired" | "expiring" | "valid";
  },
>(rows: readonly T[]): {
  all: number;
  expired: number;
  expiring: number;
  valid: number;
} {
  let expired = 0;
  let expiring = 0;
  let valid = 0;

  for (const row of rows) {
    if (hasCompanyPaperInState(row.papers, "expired")) expired++;
    if (hasCompanyPaperInState(row.papers, "expiring")) expiring++;
    if (row.overallState === "valid") valid++;
  }

  return {
    all: rows.length,
    expired,
    expiring,
    valid,
  };
}

export interface HeaderExpiryAlert {
  state: "expired" | "expiring";
  expiredCount: number;
  expiringCount: number;
  href: string;
  label: string;
  title: string;
}

/**
 * Builds the dashboard header expiry badge/link for a customer company.
 */
export function buildHeaderExpiryAlertFromAlerts(
  alerts: readonly CompanyExpiryAlertItem[],
  href = "/company",
): HeaderExpiryAlert | null {
  if (alerts.length === 0) return null;
  let expiredCount = 0;
  let expiringCount = 0;
  for (const a of alerts) {
    if (a.state === "expired") expiredCount++;
    else expiringCount++;
  }

  const namesSummary = alerts
    .slice(0, 4)
    .map((a) =>
      a.daysLeft <= 0
        ? a.daysLeft === 0
          ? `${a.labelAr} (ينتهي اليوم)`
          : `${a.labelAr} (منتهي منذ ${Math.abs(a.daysLeft)} يوم)`
        : `${a.labelAr} (باقي ${a.daysLeft} يوم)`,
    )
    .join("، ");

  if (expiredCount > 0) {
    return {
      state: "expired",
      expiredCount,
      expiringCount,
      href,
      label: `مستندات منتهية (${expiredCount})`,
      title: `مستندات الشركة منتهية أو قريبة الانتهاء: ${namesSummary}`,
    };
  }

  return {
    state: "expiring",
    expiredCount: 0,
    expiringCount,
    href,
    label: `صلاحية قريبة (${expiringCount})`,
    title: `مستندات شركة تنتهي خلال ${EXPIRY_WARNING_WINDOW_DAYS} يومًا: ${namesSummary}`,
  };
}

/**
 * Builds the dashboard header expiry badge/link for admin, manager, and data_entry staff.
 */
export function buildAdminHeaderExpiryAlert(
  counts: { expired: number; expiring: number },
  href = "/company-expiry",
): HeaderExpiryAlert | null {
  if (counts.expired === 0 && counts.expiring === 0) return null;

  if (counts.expired > 0) {
    const extra =
      counts.expiring > 0 ? ` و${counts.expiring} شركة قريبة الانتهاء` : "";
    return {
      state: "expired",
      expiredCount: counts.expired,
      expiringCount: counts.expiring,
      href,
      label: `شركات منتهية (${counts.expired})`,
      title: `توجد ${counts.expired} شركة لديها مستندات منتهية الصلاحية${extra}`,
    };
  }

  return {
    state: "expiring",
    expiredCount: 0,
    expiringCount: counts.expiring,
    href,
    label: `صلاحية قريبة (${counts.expiring})`,
    title: `توجد ${counts.expiring} شركة لديها مستندات تنتهي خلال ${EXPIRY_WARNING_WINDOW_DAYS} يومًا`,
  };
}

/**
 * Computes an immediate inline field warning when an expiry date is in the past,
 * today, or within the 30-day warning window. Past dates are explicitly allowed.
 */
export function getExpiryFieldFlag(
  rawDate: string | null | undefined,
  todayIso: string = getCairoTodayIso(),
): { state: "expired" | "expiring"; message: string } | null {
  const parsed = parseOptionalIsoDate(rawDate);
  if (!parsed.valid || !parsed.value) return null;

  const daysLeft = diffCalendarDays(parsed.value, todayIso);
  if (daysLeft === null) return null;

  if (daysLeft <= 0) {
    return {
      state: "expired",
      message:
        daysLeft === 0
          ? "ينتهي اليوم — يُسمح بالحفظ ولكن يُنصح بالتجديد فورًا لتجنب إيقاف إنشاء الشحنات."
          : `منتهي منذ ${Math.abs(daysLeft)} يوم — يُسمح بالحفظ ولكن سيتوقف إنشاء الشحنات الجديدة حتى التجديد.`,
    };
  }

  if (daysLeft <= EXPIRY_WARNING_WINDOW_DAYS) {
    return {
      state: "expiring",
      message: `ينتهي خلال ${daysLeft} يوم — يُنصح بالتجديد قريبًا.`,
    };
  }

  return null;
}
