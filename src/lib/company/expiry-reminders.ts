/**
 * Automated Company Document Expiry Reminder Engine
 *
 * Scans companies (4 core papers) and uploaded company_documents (`expires_at`),
 * evaluates days remaining against Africa/Cairo calendar today for thresholds
 * 30, 14, 7, 1 and final expired (<= 0, recorded with threshold_days = 0),
 * deduplicates strictly via `public.document_reminders`, creates in-app
 * notifications for the company's customers, and dispatches WhatsApp messages
 * using free-form text when the 24h conversation window is open or the
 * `document_expiry` template when the window is closed.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { createNotification } from "@/lib/notifications/queries";
import {
  sendText,
  sendTemplate,
} from "@/lib/whatsapp/client";
import { normalizePhone } from "@/lib/whatsapp/phone";
import { isConversationWindowOpen } from "@/lib/whatsapp/session";
import {
  buildDocumentExpiryTemplateComponents,
  getWhatsAppTemplateByKey,
} from "@/config/whatsapp-templates";
import {
  COMPANY_EXPIRY_PAPER_DEFS,
  buildDocumentExpiryReminderText,
  diffCalendarDays,
  getCairoTodayIso,
  resolveReminderThreshold,
} from "./expiry";
import type { CompanyDocumentType } from "@/types";

const UPLOADED_COMPANY_DOC_NAMES: Record<CompanyDocumentType, string> = {
  commercial_registration: "ملف السجل التجاري",
  tax_card: "ملف البطاقة الضريبية",
  import_card: "ملف البطاقة الاستيرادية",
  vat: "ملف شهادة القيمة المضافة",
};

export interface DocumentExpiryReminderItemResult {
  companyId: string;
  companyName: string;
  documentKey: string;
  documentName: string;
  expiresOn: string;
  daysLeft: number;
  thresholdDays: number;
  notificationsSent: number;
  whatsappMode: "text" | "template" | "skipped" | "failed";
  whatsappError?: string;
}

export interface DocumentExpiryCronResult {
  ok: boolean;
  todayCairo: string;
  scannedPapers: number;
  sentCount: number;
  skippedAlreadySent: number;
  notificationsCreated: number;
  whatsappSent: number;
  whatsappFailed: number;
  items: DocumentExpiryReminderItemResult[];
}

export interface DocumentExpiryReminderDeps {
  now?: Date;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin?: any;
  createNotification?: typeof createNotification;
  sendText?: typeof sendText;
  sendTemplate?: typeof sendTemplate;
}

interface CandidatePaper {
  companyId: string;
  companyName: string;
  companyPhone: string | null;
  documentKey: string;
  documentName: string;
  expiresOn: string;
  daysLeft: number;
  thresholdDays: number;
  link: string;
}

function resolveCompanyWhatsAppTarget(rawPhone: string | null): { toWaId: string } | null {
  if (!rawPhone || !rawPhone.trim()) return null;
  const normalized = normalizePhone(rawPhone);
  let waId = normalized.waId;
  if (!waId) return null;
  // Convert Egyptian local mobile format `01XXXXXXXXX` to `201XXXXXXXXX`
  if (/^01\d{9}$/.test(waId)) {
    waId = `20${waId.slice(1)}`;
  }
  return { toWaId: waId };
}

export async function runDocumentExpiryReminders(
  deps?: DocumentExpiryReminderDeps,
): Promise<DocumentExpiryCronResult> {
  const now = deps?.now ?? new Date();
  const nowMs = now.getTime();
  const todayCairo = getCairoTodayIso(now);
  const admin = deps?.admin ?? createAdminClient();
  const notifyCustomer = deps?.createNotification ?? createNotification;
  const waSendText = deps?.sendText ?? sendText;
  const waSendTemplate = deps?.sendTemplate ?? sendTemplate;

  const safeCustomerDocsQuery = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return await (admin.from("documents") as any)
        .select("id, customer_id, company_id, title, document_type, expires_at")
        .not("expires_at", "is", null);
    } catch {
      return { data: [], error: null };
    }
  };

  const [
    companiesRes,
    companyDocsRes,
    customerDocsRes,
    customersRes,
    existingRemindersRes,
    waConversationsRes,
  ] =
    await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("companies") as any).select(
        "id, name, phone, commercial_registration_expiry, tax_card_expiry, import_card_expiry, vat_expiry",
      ),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("company_documents") as any)
        .select("id, company_id, document_type, expires_at")
        .not("expires_at", "is", null),
      safeCustomerDocsQuery(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("profiles") as any)
        .select("id, company_id, phone, is_active")
        .eq("role", "customer")
        .not("company_id", "is", null),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("document_reminders") as any).select(
        "company_id, document_key, expires_on, threshold_days",
      ),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("whatsapp_conversations") as any)
        .select("id, wa_id, wa_user_id, window_expires_at, updated_at")
        .order("updated_at", { ascending: false }),
    ]);

  if (companiesRes.error) {
    throw new Error(`Failed to load companies: ${companiesRes.error.message}`);
  }

  const companies = (companiesRes.data ?? []) as Array<{
    id: string;
    name: string;
    phone: string | null;
    commercial_registration_expiry?: string | null;
    tax_card_expiry?: string | null;
    import_card_expiry?: string | null;
    vat_expiry?: string | null;
  }>;

  const companyById = new Map(companies.map((c) => [c.id, c]));

  const customersByCompany = new Map<string, Array<{ id: string; phone: string | null }>>();
  const companyIdByCustomerId = new Map<string, string>();
  for (const cust of (customersRes.data ?? []) as Array<{
    id: string;
    company_id: string | null;
    phone: string | null;
    is_active?: boolean;
  }>) {
    if (!cust.company_id || cust.is_active === false) continue;
    companyIdByCustomerId.set(cust.id, cust.company_id);
    const list = customersByCompany.get(cust.company_id) ?? [];
    list.push({ id: cust.id, phone: cust.phone ?? null });
    customersByCompany.set(cust.company_id, list);
  }

  const sentSet = new Set<string>();
  for (const rem of (existingRemindersRes.data ?? []) as Array<{
    company_id: string;
    document_key: string;
    expires_on: string;
    threshold_days: number;
  }>) {
    const cleanDate = String(rem.expires_on).trim().slice(0, 10);
    sentSet.add(`${rem.company_id}|${rem.document_key}|${cleanDate}|${rem.threshold_days}`);
  }

  const latestConversationByWaId = new Map<
    string,
    { window_expires_at: string | null; wa_user_id?: string | null }
  >();
  for (const conv of (waConversationsRes.data ?? []) as Array<{
    wa_id: string | null;
    wa_user_id: string | null;
    window_expires_at: string | null;
  }>) {
    if (!conv.wa_id) continue;
    const norm = normalizePhone(conv.wa_id).waId;
    if (norm && !latestConversationByWaId.has(norm)) {
      latestConversationByWaId.set(norm, conv);
    }
  }

  const candidates: CandidatePaper[] = [];

  for (const company of companies) {
    for (const def of COMPANY_EXPIRY_PAPER_DEFS) {
      const rawDate = company[def.column];
      if (!rawDate) continue;
      const expiresOn = String(rawDate).trim().slice(0, 10);
      const daysLeft = diffCalendarDays(expiresOn, todayCairo);
      if (daysLeft === null) continue;
      const thresholdDays = resolveReminderThreshold(daysLeft);
      if (thresholdDays === null) continue;

      candidates.push({
        companyId: company.id,
        companyName: company.name,
        companyPhone: company.phone ?? null,
        documentKey: def.documentKey,
        documentName: def.labelAr,
        expiresOn,
        daysLeft,
        thresholdDays,
        link: "/company",
      });
    }
  }

  for (const doc of (companyDocsRes.data ?? []) as Array<{
    id: string;
    company_id: string;
    document_type: CompanyDocumentType;
    expires_at: string | null;
  }>) {
    if (!doc.expires_at) continue;
    const company = companyById.get(doc.company_id);
    if (!company) continue;
    const expiresOn = String(doc.expires_at).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(expiresOn, todayCairo);
    if (daysLeft === null) continue;
    const thresholdDays = resolveReminderThreshold(daysLeft);
    if (thresholdDays === null) continue;

    candidates.push({
      companyId: company.id,
      companyName: company.name,
      companyPhone: company.phone ?? null,
      documentKey: `document:${doc.id}`,
      documentName: UPLOADED_COMPANY_DOC_NAMES[doc.document_type] || "مستند شركة مرفوع",
      expiresOn,
      daysLeft,
      thresholdDays,
      link: "/company",
    });
  }

  for (const doc of (customerDocsRes?.data ?? []) as Array<{
    id: string;
    customer_id: string | null;
    company_id: string | null;
    title: string | null;
    document_type: string | null;
    expires_at: string | null;
  }>) {
    if (!doc.expires_at) continue;
    const resolvedCompanyId =
      doc.company_id || (doc.customer_id ? companyIdByCustomerId.get(doc.customer_id) : null) || null;
    if (!resolvedCompanyId) continue;
    const company = companyById.get(resolvedCompanyId);
    if (!company) continue;
    const expiresOn = String(doc.expires_at).trim().slice(0, 10);
    const daysLeft = diffCalendarDays(expiresOn, todayCairo);
    if (daysLeft === null) continue;
    const thresholdDays = resolveReminderThreshold(daysLeft);
    if (thresholdDays === null) continue;

    candidates.push({
      companyId: company.id,
      companyName: company.name,
      companyPhone: company.phone ?? null,
      documentKey: `document:${doc.id}`,
      documentName: doc.title?.trim() || doc.document_type?.trim() || "مستند مرفوع",
      expiresOn,
      daysLeft,
      thresholdDays,
      link: "/my-documents",
    });
  }

  let sentCount = 0;
  let skippedAlreadySent = 0;
  let notificationsCreated = 0;
  let whatsappSent = 0;
  let whatsappFailed = 0;
  const items: DocumentExpiryReminderItemResult[] = [];

  const templateDef = getWhatsAppTemplateByKey("document_expiry");

  for (const item of candidates) {
    const dedupeKey = `${item.companyId}|${item.documentKey}|${item.expiresOn}|${item.thresholdDays}`;
    if (sentSet.has(dedupeKey)) {
      skippedAlreadySent++;
      continue;
    }

    // Reserve deduplication slot atomically in document_reminders
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: insertErr } = await (admin.from("document_reminders") as any).insert({
      company_id: item.companyId,
      document_key: item.documentKey,
      expires_on: item.expiresOn,
      threshold_days: item.thresholdDays,
      sent_at: now.toISOString(),
    });

    if (insertErr) {
      if (insertErr.code === "23505") {
        sentSet.add(dedupeKey);
        skippedAlreadySent++;
        continue;
      }
      console.error("[document-expiry] Failed to insert reminder row:", {
        companyId: item.companyId,
        documentKey: item.documentKey,
        error: insertErr.message,
      });
      continue;
    }

    sentSet.add(dedupeKey);
    sentCount++;

    const reminderBody = buildDocumentExpiryReminderText({
      companyName: item.companyName,
      documentName: item.documentName,
      expiryDate: item.expiresOn,
      daysLeft: item.daysLeft,
    });

    // 1. In-app notifications to all active customer accounts of the company
    const customers = customersByCompany.get(item.companyId) ?? [];
    let notifCountForItem = 0;
    for (const cust of customers) {
      const notifRes = await notifyCustomer({
        userId: cust.id,
        shipmentId: null,
        title:
          item.daysLeft <= 0
            ? `انتهت صلاحية ${item.documentName}`
            : `تنبيه تجديد ${item.documentName}`,
        message: reminderBody,
        type: "warning",
        link: item.link,
      });
      if (notifRes.ok) {
        notifCountForItem++;
        notificationsCreated++;
      }
    }

    // 2. WhatsApp dispatch to company phone (free text if 24h window open, else approved template)
    const fallbackCustomerPhone =
      customers.find((c) => Boolean(c.phone?.trim()))?.phone ?? null;
    const waTarget = resolveCompanyWhatsAppTarget(item.companyPhone || fallbackCustomerPhone);

    let whatsappMode: DocumentExpiryReminderItemResult["whatsappMode"] = "skipped";
    let whatsappError: string | undefined;

    if (waTarget && waTarget.toWaId) {
      const conv = latestConversationByWaId.get(waTarget.toWaId) ?? null;
      const isWindowOpen = conv ? isConversationWindowOpen(conv, nowMs) : false;

      try {
        if (isWindowOpen) {
          await waSendText(waTarget, reminderBody);
          whatsappMode = "text";
          whatsappSent++;
        } else {
          const components = buildDocumentExpiryTemplateComponents({
            company_name: item.companyName,
            document_name: item.documentName,
            expiry_date: item.expiresOn,
            days_left: Math.max(0, item.daysLeft),
          });
          await waSendTemplate(
            waTarget,
            templateDef?.metaName || "document_expiry",
            templateDef?.languageCode || "ar_EG",
            components,
          );
          whatsappMode = "template";
          whatsappSent++;
        }
      } catch (err) {
        whatsappMode = "failed";
        whatsappFailed++;
        whatsappError = err instanceof Error ? err.message : String(err);
        console.error("[document-expiry] WhatsApp reminder dispatch failed:", {
          companyId: item.companyId,
          documentKey: item.documentKey,
          error: whatsappError,
        });
      }
    }

    items.push({
      companyId: item.companyId,
      companyName: item.companyName,
      documentKey: item.documentKey,
      documentName: item.documentName,
      expiresOn: item.expiresOn,
      daysLeft: item.daysLeft,
      thresholdDays: item.thresholdDays,
      notificationsSent: notifCountForItem,
      whatsappMode,
      ...(whatsappError ? { whatsappError } : {}),
    });
  }

  return {
    ok: true,
    todayCairo,
    scannedPapers: candidates.length,
    sentCount,
    skippedAlreadySent,
    notificationsCreated,
    whatsappSent,
    whatsappFailed,
    items,
  };
}
