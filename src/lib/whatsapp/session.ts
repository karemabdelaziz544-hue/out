/**
 * WhatsApp Intake — Deterministic Conversation State Machine (SERVER ONLY)
 *
 * Collects shipment details in exact order (mirroring create-shipment-form.tsx),
 * validates numbers and customer email, stores attachments in Supabase Storage
 * (`documents` bucket), automatically provisions/links the customer account,
 * and sends the appropriate Arabic closing message.
 *
 * No AI, no template messages, no outbound messages outside the open 24h window.
 */

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  downloadMedia,
  sendText,
  markRead,
  validateWhatsAppMediaMeta,
  WhatsAppMediaValidationError,
  type DownloadedMedia,
  type SendTextResult,
  type WhatsAppRecipient,
} from "./client";
import {
  buildAccountReadyClosingMessage,
  CLOSING_MESSAGE_ACCOUNT_READY,
  CLOSING_MESSAGE_NEUTRAL,
  provisionCustomerAccount,
  type ProvisionCustomerAccountInput,
  type ProvisionCustomerAccountResult,
} from "./account";
import {
  normalizeArabicDigits,
  normalizePhone,
  validateEmailAddress,
} from "./phone";
import {
  mapIntakeDocTypeToShipmentDocument,
  type WhatsAppContactRow,
  type WhatsAppConversationRow,
  type WhatsAppIntakeDocumentType,
  type WhatsAppWebhookPayload,
} from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/whatsapp/session.ts is server-only.");
}

// ─── Questionnaire Definition (Exact Order) ───────────────────────────────────

export type IntakeStepKey =
  | "supplier_name"
  | "country_of_origin"
  | "port_of_arrival"
  | "goods_description"
  | "packages_count"
  | "package_type"
  | "gross_weight"
  | "notes"
  | "customer_email"
  | "goods_category"
  | "preliminary_invoice";

export type IntakeGoodsCategory =
  | "agricultural"
  | "industrial"
  | "food"
  | "other";

export interface IntakeQuestion {
  key: IntakeStepKey;
  prompt: string;
}

export const INTAKE_QUESTIONS: readonly IntakeQuestion[] = [
  { key: "supplier_name", prompt: "ما اسم المورد أو المصنع؟" },
  { key: "country_of_origin", prompt: "ما بلد المنشأ؟" },
  { key: "port_of_arrival", prompt: "ما ميناء الوصول في مصر؟" },
  { key: "goods_description", prompt: "اكتب وصفاً موجزاً للبضاعة." },
  { key: "packages_count", prompt: "كم عدد الطرود؟" },
  {
    key: "package_type",
    prompt: "ما نوع التغليف؟ (كراتين، طبليات، براميل...)",
  },
  { key: "gross_weight", prompt: "ما الوزن الإجمالي بالكيلوجرام؟" },
  {
    key: "notes",
    prompt: 'هل هناك ملاحظات إضافية؟ اكتب "لا" إذا لم توجد.',
  },
  {
    key: "customer_email",
    prompt: "اكتب بريدك الإلكتروني حتى ننشئ لك حساباً تتابع عليه شحنتك.",
  },
  {
    key: "goods_category",
    prompt:
      "ما نوع الشحنة؟ اختر الرقم أو اكتب النوع:\n1- زراعية\n2- صناعية\n3- غذائية\n4- أخرى",
  },
  {
    key: "preliminary_invoice",
    prompt: "أرسل صورة أو ملف الفاتورة المبدئية.",
  },
] as const;

const GREETING_PREFIX =
  "أهلاً بك في منصة OUT للتخليص الجمركي. سأطرح عليك بعض الأسئلة السريعة لتسجيل طلب شحنتك.";

const BAD_EMAIL_PROMPT =
  "البريد الإلكتروني غير صحيح. اكتبه بالشكل example@domain.com";

const BAD_GOODS_CATEGORY_PROMPT =
  "يرجى اختيار نوع الشحنة برقم من 1 إلى 4 أو كتابة النوع:\n1- زراعية\n2- صناعية\n3- غذائية\n4- أخرى";

const BAD_INTEGER_PROMPT =
  "يرجى إدخال عدد الطرود كرقم صحيح أكبر من صفر (مثال: 50).";

const BAD_WEIGHT_PROMPT =
  "يرجى إدخال الوزن الإجمالي كرقم صحيح أو عشري بالكيلوجرام (مثال: 1250).";

const UNSUPPORTED_MESSAGE_PROMPT =
  "عذراً، أتعامل حالياً مع الرسائل النصية والملفات أو الصور فقط. يرجى المتابعة بنص أو مستند.";

const EXPECT_DOCUMENT_PROMPT =
  "يرجى إرسال الفاتورة المبدئية كملف PDF أو صورة (JPG, PNG, WebP).";

const ADDITIONAL_DOC_RECEIVED_PROMPT =
  "تم استلام المستند وإرفاقه بطلبك بنجاح.";

export const SHIPMENT_MESSAGE_RECEIVED_ACK =
  "تم استلام رسالتك بنجاح، وسيتابع فريق OUT معك قريباً.";

export const SHIPMENT_ATTACHMENT_RECEIVED_ACK =
  "تم استلام المرفق وإضافته إلى ملف شحنتك بنجاح، وسيقوم فريق OUT بمراجعته قريباً.";

export const SHIPMENT_UNCLASSIFIED_ATTACHMENT_RECEIVED_ACK =
  "تم استلام المرفق وإضافته إلى ملف شحنتك، وسيقوم فريق OUT بتصنيفه ومراجعته قريباً.";

const EMAIL_CAPTURE_FAILED_REASON =
  "تعذر التحقق من البريد الإلكتروني للعميل بعد عدة محاولات.";

const MAX_EMAIL_RETRIES = 3; // On the 4th bad attempt, keep draft for manual review
const WINDOW_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

// ─── Inbound Normalized Message ───────────────────────────────────────────────

export interface InboundWhatsAppMessage {
  waMessageId: string;
  fromWaId: string | null;
  fromUserId: string | null;
  profileName?: string | null;
  type: "text" | "document" | "image" | "interactive" | "other";
  textBody?: string;
  buttonId?: string;
  buttonTitle?: string;
  mediaId?: string;
  mimeType?: string;
  fileName?: string;
  caption?: string;
}

export interface SessionDependencies {
  admin?: SupabaseClient;
  sendText?: (
    target: WhatsAppRecipient,
    body: string,
  ) => Promise<SendTextResult>;
  downloadMedia?: (mediaId: string) => Promise<DownloadedMedia>;
  markRead?: (waMessageId: string) => Promise<void>;
  provisionAccount?: (
    input: ProvisionCustomerAccountInput,
  ) => Promise<ProvisionCustomerAccountResult>;
  origin?: string;
}

export interface HandleInboundResult {
  duplicate: boolean;
  conversationId?: string;
  draftId?: string;
  shipmentId?: string | null;
  replySent?: string;
}

// ─── Pure Helpers ─────────────────────────────────────────────────────────────

export function isConversationWindowOpen(
  conversation: Pick<WhatsAppConversationRow, "window_expires_at">,
  nowMs = Date.now(),
): boolean {
  if (!conversation.window_expires_at) return false;
  const expiresMs = new Date(conversation.window_expires_at).getTime();
  return !Number.isNaN(expiresMs) && expiresMs > nowMs;
}

function getQuestionByKey(key: string | null): IntakeQuestion | undefined {
  return INTAKE_QUESTIONS.find((q) => q.key === key);
}

function getNextQuestion(currentKey: IntakeStepKey): IntakeQuestion | null {
  const idx = INTAKE_QUESTIONS.findIndex((q) => q.key === currentKey);
  if (idx < 0 || idx + 1 >= INTAKE_QUESTIONS.length) return null;
  return INTAKE_QUESTIONS[idx + 1];
}

function parsePositiveInteger(raw: string): number | null {
  const normalized = normalizeArabicDigits(raw).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const val = parseInt(normalized, 10);
  if (!Number.isFinite(val) || val <= 0 || val > 1_000_000) return null;
  return val;
}

function parsePositiveNumber(raw: string): number | null {
  const normalized = normalizeArabicDigits(raw).trim();
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const val = parseFloat(normalized);
  if (!Number.isFinite(val) || val <= 0 || val > 100_000_000) return null;
  return val;
}

function isNoneAnswer(raw: string): boolean {
  const cleaned = raw.trim().toLowerCase();
  return (
    cleaned === "لا" ||
    cleaned === "لا يوجد" ||
    cleaned === "لا توجد" ||
    cleaned === "لايوجد" ||
    cleaned === "none" ||
    cleaned === "no" ||
    cleaned === "-"
  );
}

/**
 * Parse the customer's goods-category answer into the canonical `goods_category`
 * enum (`agricultural` | `industrial` | `food` | `other`).
 * Accepts numbered choices (1–4, ASCII or Arabic-Indic) as well as typed Arabic/English words.
 */
export function parseGoodsCategoryAnswer(raw: string): IntakeGoodsCategory | null {
  const normalized = normalizeArabicDigits(raw)
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه");

  if (!normalized) return null;

  const numMatch = normalized.match(/^([1-4])(?:\s*[-.)\u200f]|$)/);
  if (numMatch) {
    switch (numMatch[1]) {
      case "1":
        return "agricultural";
      case "2":
        return "industrial";
      case "3":
        return "food";
      case "4":
        return "other";
    }
  }

  if (
    normalized === "زراعيه" ||
    normalized === "زراعي" ||
    normalized === "زراعه" ||
    normalized === "agricultural" ||
    normalized === "agriculture" ||
    normalized.includes("زراع")
  ) {
    return "agricultural";
  }

  if (
    normalized === "صناعيه" ||
    normalized === "صناعي" ||
    normalized === "صناعه" ||
    normalized === "industrial" ||
    normalized === "industry" ||
    normalized.includes("صناع")
  ) {
    return "industrial";
  }

  if (
    normalized === "غذائيه" ||
    normalized === "غذائي" ||
    normalized === "اغذيه" ||
    normalized === "غذاء" ||
    normalized === "food" ||
    normalized.includes("غذائ") ||
    normalized.includes("اغذيه")
  ) {
    return "food";
  }

  if (
    normalized === "اخرى" ||
    normalized === "اخري" ||
    normalized === "عام" ||
    normalized === "بضائع اخرى" ||
    normalized === "other"
  ) {
    return "other";
  }

  return null;
}

function sanitizeFileName(rawName: string | undefined, mimeType: string): string {
  const extFromMime: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const fallbackExt = extFromMime[mimeType] || "bin";
  const base = (rawName?.trim() || `document.${fallbackExt}`)
    .replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, "_")
    .replace(/_+/g, "_")
    .toLowerCase();

  if (!base.includes(".")) {
    return `${base}.${fallbackExt}`;
  }
  return base;
}

/**
 * Infer intake document type from caption or filename for additional uploads.
 */
export function inferIntakeDocumentType(
  stepKey: string | null,
  caption?: string,
  fileName?: string,
): WhatsAppIntakeDocumentType {
  const hint = `${caption || ""} ${fileName || ""}`.toLowerCase();

  if (
    hint.includes("packing") ||
    hint.includes("قائمة التعبئة") ||
    hint.includes("قائمة تعبئة") ||
    hint.includes("تعبئة")
  ) {
    return "packing_list";
  }
  if (
    hint.includes("bill of lading") ||
    hint.includes("bill_of_lading") ||
    hint.includes("بوليصة") ||
    /\bb\/?l\b/.test(hint)
  ) {
    return "bill_of_lading";
  }
  if (
    hint.includes("origin") ||
    hint.includes("شهادة منشأ") ||
    hint.includes("شهادة المنشأ") ||
    hint.includes("منشأ")
  ) {
    return "certificate_of_origin";
  }
  if (
    hint.includes("commercial") ||
    hint.includes("فاتورة تجارية") ||
    hint.includes("الفاتورة التجارية")
  ) {
    return "commercial_invoice";
  }
  if (stepKey === "preliminary_invoice") {
    return "preliminary_invoice";
  }
  return "preliminary_invoice";
}

// ─── Webhook Payload Parsing ──────────────────────────────────────────────────

export function extractInboundMessages(
  payload: WhatsAppWebhookPayload,
): InboundWhatsAppMessage[] {
  const result: InboundWhatsAppMessage[] = [];
  const entries = Array.isArray(payload.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change.value;
      if (!value || !Array.isArray(value.messages)) continue;

      const profileByIdentifier = new Map<string, string>();
      for (const c of value.contacts || []) {
        const name = c.profile?.name;
        if (!name) continue;
        if (c.wa_id) profileByIdentifier.set(c.wa_id, name);
        if (c.user_id) profileByIdentifier.set(c.user_id, name);
      }

      for (const msg of value.messages) {
        const fromWaId = msg.from ?? null;
        const fromUserId = msg.from_user_id ?? null;

        if (!msg.id || (!fromWaId && !fromUserId)) {
          console.error("[whatsapp/session] skipping malformed message", {
            keys: Object.keys(msg),
            hasId: Boolean(msg.id),
            hasFrom: Boolean(fromWaId),
            hasFromUserId: Boolean(fromUserId),
          });
          continue;
        }

        const profileName =
          (fromWaId ? profileByIdentifier.get(fromWaId) : undefined) ??
          (fromUserId ? profileByIdentifier.get(fromUserId) : undefined) ??
          null;

        if (msg.type === "text") {
          result.push({
            waMessageId: msg.id,
            fromWaId,
            fromUserId,
            profileName,
            type: "text",
            textBody: msg.text?.body ?? "",
          });
        } else if (msg.type === "document" && msg.document?.id) {
          result.push({
            waMessageId: msg.id,
            fromWaId,
            fromUserId,
            profileName,
            type: "document",
            mediaId: msg.document.id,
            mimeType: msg.document.mime_type,
            fileName: msg.document.filename,
            caption: msg.document.caption,
          });
        } else if (msg.type === "image" && msg.image?.id) {
          result.push({
            waMessageId: msg.id,
            fromWaId,
            fromUserId,
            profileName,
            type: "image",
            mediaId: msg.image.id,
            mimeType: msg.image.mime_type,
            caption: msg.image.caption,
          });
        } else if (
          msg.type === "interactive" &&
          msg.interactive?.button_reply?.id
        ) {
          const reply = msg.interactive.button_reply;
          result.push({
            waMessageId: msg.id,
            fromWaId,
            fromUserId,
            profileName,
            type: "interactive",
            buttonId: reply.id,
            buttonTitle: reply.title,
            textBody: reply.title || reply.id,
          });
        } else {
          result.push({
            waMessageId: msg.id,
            fromWaId,
            fromUserId,
            profileName,
            type: "other",
          });
        }
      }
    }
  }

  return result;
}

/**
 * Process delivery statuses from Meta webhooks and update whatsapp_messages.status.
 * Primary match stays on `wa_message_id`; `recipient_user_id` / `contacts[].user_id`
 * are used only to backfill a missing identity on existing rows.
 */
export async function processDeliveryStatuses(
  payload: WhatsAppWebhookPayload,
  adminClient?: SupabaseClient,
): Promise<void> {
  const admin = adminClient ?? createAdminClient();
  const entries = Array.isArray(payload.entry) ? payload.entry : [];

  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value;
      const statuses = value?.statuses;
      if (!Array.isArray(statuses)) continue;

      const userIdByWaId = new Map<string, string>();
      const waIdByUserId = new Map<string, string>();
      for (const c of value?.contacts || []) {
        if (c.wa_id && c.user_id) {
          userIdByWaId.set(c.wa_id, c.user_id);
          waIdByUserId.set(c.user_id, c.wa_id);
        }
      }

      for (const st of statuses) {
        if (!st.id || !st.status) continue;
        const mappedStatus =
          st.status === "sent" ||
          st.status === "delivered" ||
          st.status === "read" ||
          st.status === "failed"
            ? st.status
            : null;
        if (!mappedStatus) continue;

        const errText =
          st.errors && st.errors.length > 0
            ? st.errors
                .map((e) => `${e.code ?? ""}: ${e.title || e.message || ""}`.trim())
                .join("; ")
            : null;

        const { data: updatedMsg } = await admin
          .from("whatsapp_messages")
          .update({
            status: mappedStatus,
            ...(errText ? { error: errText } : {}),
          })
          .eq("wa_message_id", st.id)
          .select("conversation_id")
          .maybeSingle();

        // Backfill missing wa_user_id / wa_id on the conversation & contact when present
        const statusWaId =
          st.recipient_id?.trim() ||
          (st.recipient_user_id ? waIdByUserId.get(st.recipient_user_id) : undefined) ||
          null;
        const statusUserId =
          st.recipient_user_id?.trim() ||
          (st.recipient_id ? userIdByWaId.get(st.recipient_id) : undefined) ||
          null;

        const convId = (updatedMsg as { conversation_id?: string } | null)
          ?.conversation_id;

        if (convId && (statusUserId || statusWaId)) {
          const { data: conv } = await admin
            .from("whatsapp_conversations")
            .select("id, contact_id, wa_user_id")
            .eq("id", convId)
            .maybeSingle();

          const typedConv = conv as {
            id: string;
            contact_id: string;
            wa_user_id: string | null;
          } | null;

          if (typedConv) {
            if (statusUserId && !typedConv.wa_user_id) {
              await admin
                .from("whatsapp_conversations")
                .update({ wa_user_id: statusUserId })
                .eq("id", typedConv.id)
                .is("wa_user_id", null);
            }

            if (typedConv.contact_id) {
              const { data: contact } = await admin
                .from("whatsapp_contacts")
                .select("id, wa_id, wa_user_id, phone_e164")
                .eq("id", typedConv.contact_id)
                .maybeSingle();

              const typedContact = contact as {
                id: string;
                wa_id: string | null;
                wa_user_id: string | null;
                phone_e164: string | null;
              } | null;

              if (typedContact) {
                const contactPatch: Record<string, unknown> = {};
                if (statusUserId && !typedContact.wa_user_id) {
                  contactPatch.wa_user_id = statusUserId;
                }
                if (statusWaId && !typedContact.wa_id) {
                  const norm = normalizePhone(statusWaId);
                  if (norm.waId) {
                    contactPatch.wa_id = norm.waId;
                    if (!typedContact.phone_e164 && norm.e164) {
                      contactPatch.phone_e164 = norm.e164;
                    }
                  }
                }
                if (Object.keys(contactPatch).length > 0) {
                  await admin
                    .from("whatsapp_contacts")
                    .update(contactPatch)
                    .eq("id", typedContact.id);
                }
              }
            }
          }
        }
      }
    }
  }
}

// ─── Core Session Orchestrator ────────────────────────────────────────────────

async function upsertContact(
  admin: SupabaseClient,
  rawWaId: string | null,
  rawUserId: string | null,
  profileName?: string | null,
): Promise<WhatsAppContactRow> {
  const norm = rawWaId ? normalizePhone(rawWaId) : { waId: "", e164: "" };
  const waId = norm.waId || null;
  const e164 = norm.e164 || null;
  const waUserId = rawUserId?.trim() || null;
  const nowIso = new Date().toISOString();

  // Resolve by wa_id when present, otherwise fall back to wa_user_id (BSUID)
  let existing: WhatsAppContactRow | null = null;
  if (waId) {
    const { data } = await admin
      .from("whatsapp_contacts")
      .select("*")
      .eq("wa_id", waId)
      .maybeSingle();
    existing = (data as WhatsAppContactRow | null) ?? null;
  }

  if (!existing && waUserId) {
    const { data } = await admin
      .from("whatsapp_contacts")
      .select("*")
      .eq("wa_user_id", waUserId)
      .maybeSingle();
    existing = (data as WhatsAppContactRow | null) ?? null;
  }

  if (existing) {
    const { data: updated, error } = await admin
      .from("whatsapp_contacts")
      .update({
        last_seen_at: nowIso,
        wa_id: existing.wa_id || waId,
        wa_user_id: existing.wa_user_id || waUserId,
        phone_e164: existing.phone_e164 || e164,
        profile_name: profileName?.trim() || existing.profile_name,
      })
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error || !updated) {
      return existing;
    }
    return updated as WhatsAppContactRow;
  }

  const { data: created, error } = await admin
    .from("whatsapp_contacts")
    .insert({
      wa_id: waId,
      wa_user_id: waUserId,
      phone_e164: e164,
      profile_name: profileName?.trim() || null,
      first_seen_at: nowIso,
      last_seen_at: nowIso,
      account_status: "unknown",
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed to create WhatsApp contact: ${error?.message}`);
  }

  return created as WhatsAppContactRow;
}

async function getOrCreateConversation(
  admin: SupabaseClient,
  contact: WhatsAppContactRow,
  inboundType: InboundWhatsAppMessage["type"],
  textBody?: string,
): Promise<{ conversation: WhatsAppConversationRow; isNew: boolean }> {
  const windowExpiresAt = new Date(Date.now() + WINDOW_DURATION_MS).toISOString();

  let latestConv: WhatsAppConversationRow | null = null;
  const { data: latestByContact } = await admin
    .from("whatsapp_conversations")
    .select("*")
    .eq("contact_id", contact.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  latestConv = (latestByContact as WhatsAppConversationRow | null) ?? null;

  if (!latestConv && contact.wa_user_id) {
    const { data: latestByUserId } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("wa_user_id", contact.wa_user_id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestConv = (latestByUserId as WhatsAppConversationRow | null) ?? null;
  }

  // Resume active conversation in progress
  if (
    latestConv &&
    (latestConv.state === "greeting" ||
      latestConv.state === "asking" ||
      latestConv.state === "confirming")
  ) {
    const { data: refreshed } = await admin
      .from("whatsapp_conversations")
      .update({
        window_expires_at: windowExpiresAt,
        wa_user_id: latestConv.wa_user_id || contact.wa_user_id || null,
      })
      .eq("id", latestConv.id)
      .select("*")
      .single();
    return {
      conversation: (refreshed as WhatsAppConversationRow) || latestConv,
      isNew: false,
    };
  }

  // If latest conversation is completed and customer sends an additional document/image
  // while its draft is still open for review, reuse that conversation so all files stay together!
  if (
    latestConv &&
    latestConv.state === "completed" &&
    latestConv.intake_draft_id &&
    (inboundType === "document" || inboundType === "image")
  ) {
    const { data: draft } = await admin
      .from("whatsapp_intake_drafts")
      .select("id, status")
      .eq("id", latestConv.intake_draft_id)
      .maybeSingle();

    if (
      draft &&
      (draft.status === "ready_for_review" || draft.status === "collecting")
    ) {
      await admin
        .from("whatsapp_conversations")
        .update({
          window_expires_at: windowExpiresAt,
          wa_user_id: latestConv.wa_user_id || contact.wa_user_id || null,
        })
        .eq("id", latestConv.id);
      return { conversation: latestConv, isNew: false };
    }
  }

  // Start a fresh conversation (ignore empty textCheck)
  void textBody;
  const { data: created, error } = await admin
    .from("whatsapp_conversations")
    .insert({
      contact_id: contact.id,
      wa_user_id: contact.wa_user_id || null,
      state: "asking",
      step_key: INTAKE_QUESTIONS[0].key,
      answers: {},
      window_expires_at: windowExpiresAt,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed to create conversation: ${error?.message}`);
  }

  return { conversation: created as WhatsAppConversationRow, isNew: true };
}

async function sendAndRecordReply(
  admin: SupabaseClient,
  conversation: WhatsAppConversationRow,
  contact: Pick<WhatsAppContactRow, "wa_id" | "wa_user_id">,
  body: string,
  sender: (target: WhatsAppRecipient, body: string) => Promise<SendTextResult>,
  recordedBody?: string,
): Promise<void> {
  let waMessageId: string | null = null;
  let status: "sent" | "failed" = "sent";
  let errText: string | null = null;

  // Prefer phone number when known; fall back to BSUID only when phone is unavailable
  const usedWaId = contact.wa_id || null;
  const usedUserId = usedWaId ? null : contact.wa_user_id || null;

  try {
    const res = await sender(
      usedWaId ? { toWaId: usedWaId } : { toUserId: usedUserId },
      body,
    );
    waMessageId = res.waMessageId;
  } catch (error: unknown) {
    status = "failed";
    errText = error instanceof Error ? error.message : "send_failed";
    console.error("[whatsapp/session] sendText failed", {
      conversationId: conversation.id,
      error: errText,
    });
  }

  const { error: insertError } = await admin.from("whatsapp_messages").insert({
    conversation_id: conversation.id,
    direction: "outbound",
    wa_message_id: waMessageId,
    wa_id: usedWaId,
    from_wa_user_id: usedUserId,
    type: "text",
    body: recordedBody ?? body,
    status,
    error: errText,
  });

  if (insertError) {
    console.error("[whatsapp/session] failed to record outbound message", {
      conversationId: conversation.id,
      error: insertError.message,
    });
  }
}

async function ensureDraftForConversation(
  admin: SupabaseClient,
  conversation: WhatsAppConversationRow,
  contact: WhatsAppContactRow,
  answers: Record<string, unknown>,
  initialStatus: "collecting" | "ready_for_review" = "collecting",
): Promise<string> {
  const emailFailed = answers._email_capture_failed === true;
  const baseNotes =
    typeof answers.notes === "string" && answers.notes.trim()
      ? answers.notes.trim()
      : null;
  const emailNote = emailFailed
    ? "ملاحظة النظام: تعذر التقاط بريد إلكتروني صحيح من العميل أثناء محادثة واتساب."
    : null;
  const combinedNotes = [baseNotes, emailNote].filter(Boolean).join("\n") || null;

  const draftFields = {
    conversation_id: conversation.id,
    contact_id: contact.id,
    status: initialStatus,
    customer_email:
      typeof answers.customer_email === "string" ? answers.customer_email : null,
    supplier_name:
      typeof answers.supplier_name === "string" ? answers.supplier_name : null,
    country_of_origin:
      typeof answers.country_of_origin === "string"
        ? answers.country_of_origin
        : null,
    port_of_arrival:
      typeof answers.port_of_arrival === "string"
        ? answers.port_of_arrival
        : null,
    goods_description:
      typeof answers.goods_description === "string"
        ? answers.goods_description
        : null,
    packages_count:
      typeof answers.packages_count === "number" ? answers.packages_count : null,
    package_type:
      typeof answers.package_type === "string" ? answers.package_type : null,
    gross_weight:
      typeof answers.gross_weight === "number" ? answers.gross_weight : null,
    notes: combinedNotes,
  };

  if (conversation.intake_draft_id) {
    await admin
      .from("whatsapp_intake_drafts")
      .update(draftFields)
      .eq("id", conversation.intake_draft_id);
    return conversation.intake_draft_id;
  }

  const { data: created, error } = await admin
    .from("whatsapp_intake_drafts")
    .insert({
      ...draftFields,
      account_status: emailFailed ? "failed" : "pending",
      account_error: emailFailed ? EMAIL_CAPTURE_FAILED_REASON : null,
    })
    .select("id")
    .single();

  if (error || !created?.id) {
    throw new Error(`Failed to create intake draft: ${error?.message}`);
  }

  const draftId = String(created.id);
  await admin
    .from("whatsapp_conversations")
    .update({ intake_draft_id: draftId })
    .eq("id", conversation.id);

  return draftId;
}

async function storeIntakeAttachment(
  admin: SupabaseClient,
  draftId: string,
  msg: InboundWhatsAppMessage,
  stepKey: string | null,
  downloader: (mediaId: string) => Promise<DownloadedMedia>,
): Promise<void> {
  if (!msg.mediaId) {
    throw new WhatsAppMediaValidationError(EXPECT_DOCUMENT_PROMPT);
  }

  // Validate declared mime early when available
  if (msg.mimeType) {
    validateWhatsAppMediaMeta(msg.mimeType);
  }

  const downloaded = await downloader(msg.mediaId);
  const docId = crypto.randomUUID();
  const safeName = sanitizeFileName(msg.fileName, downloaded.mimeType);
  const storagePath = `whatsapp-intake/${draftId}/${docId}/${safeName}`;
  const docType = inferIntakeDocumentType(stepKey, msg.caption, msg.fileName);

  const { error: uploadErr } = await admin.storage
    .from("documents")
    .upload(storagePath, downloaded.buffer, {
      contentType: downloaded.mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  const { error: dbErr } = await admin.from("whatsapp_intake_documents").insert({
    id: docId,
    draft_id: draftId,
    document_type: docType,
    storage_path: storagePath,
    mime_type: downloaded.mimeType,
    file_size: downloaded.fileSize,
    original_file_name: msg.fileName?.trim() || safeName,
    media_id: msg.mediaId,
  });

  if (dbErr) {
    await admin.storage.from("documents").remove([storagePath]);
    throw new Error(`Document metadata insert failed: ${dbErr.message}`);
  }
}

export interface ShipmentAttachmentContext {
  id: string;
  customer_id: string;
  company_id: string;
}

export interface StoredShipmentAttachment {
  storagePath: string;
  documentId: string;
  mimeType: string;
  fileSize: number;
  fileName: string;
  documentType: string | null;
  unclassified: boolean;
}

/**
 * Download, validate, upload, and register an inbound WhatsApp media file
 * directly on a converted shipment's `public.documents` table.
 *
 * Avoids colliding with `documents_shipment_document_type_idx`: if a document
 * with the inferred `document_type` already exists on this shipment, the new
 * attachment is saved with `document_type = null` and an explicit unclassified
 * title, leaving the existing document untouched.
 */
export async function storeShipmentAttachment(
  admin: SupabaseClient,
  shipment: ShipmentAttachmentContext,
  msg: InboundWhatsAppMessage,
  downloader: (mediaId: string) => Promise<DownloadedMedia>,
): Promise<StoredShipmentAttachment> {
  if (!msg.mediaId) {
    throw new WhatsAppMediaValidationError(EXPECT_DOCUMENT_PROMPT);
  }

  // Validate declared mime early before hitting Meta Graph API
  if (msg.mimeType) {
    validateWhatsAppMediaMeta(msg.mimeType);
  }

  const downloaded = await downloader(msg.mediaId);
  validateWhatsAppMediaMeta(downloaded.mimeType, downloaded.fileSize);

  const docId = crypto.randomUUID();
  const safeName = sanitizeFileName(msg.fileName, downloaded.mimeType);
  const storagePath = `whatsapp-shipments/${shipment.id}/${docId}/${safeName}`;
  const mapped = mapIntakeDocTypeToShipmentDocument(
    inferIntakeDocumentType(null, msg.caption, msg.fileName),
  );
  const originalFileName = msg.fileName?.trim() || safeName;
  const unclassifiedTitle = `مرفق واتساب — بانتظار التصنيف (${originalFileName})`;

  // Check whether a document of this inferred type already exists on the shipment
  const { data: existingOfType, error: lookupErr } = await admin
    .from("documents")
    .select("id")
    .eq("shipment_id", shipment.id)
    .eq("document_type", mapped.document_type)
    .limit(1)
    .maybeSingle();

  if (lookupErr) {
    throw new Error(`Document type lookup failed: ${lookupErr.message}`);
  }

  let unclassified = Boolean(existingOfType);
  let resolvedDocType: string | null = unclassified ? null : mapped.document_type;
  let resolvedTitle = unclassified ? unclassifiedTitle : mapped.title;

  const { error: uploadErr } = await admin.storage
    .from("documents")
    .upload(storagePath, downloaded.buffer, {
      contentType: downloaded.mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  const removeUploadedObject = async () => {
    try {
      await admin.storage.from("documents").remove([storagePath]);
    } catch (cleanupErr) {
      console.error("[whatsapp/session] failed to clean up orphaned storage object", {
        shipmentId: shipment.id,
        storagePath,
        error: cleanupErr instanceof Error ? cleanupErr.message : "unknown_error",
      });
    }
  };

  try {
    const buildDocumentRow = (docType: string | null, title: string) => ({
      id: docId,
      shipment_id: shipment.id,
      customer_id: shipment.customer_id,
      company_id: shipment.company_id,
      title,
      file_name: originalFileName,
      file_path: storagePath,
      file_size: downloaded.fileSize,
      mime_type: downloaded.mimeType,
      document_type: docType,
      status: "pending",
      approved_at: null,
      approved_by: null,
    });

    let { error: dbErr } = await admin
      .from("documents")
      .insert(buildDocumentRow(resolvedDocType, resolvedTitle));

    // Handle concurrent race on documents_shipment_document_type_idx by retrying unclassified
    if (dbErr && dbErr.code === "23505" && resolvedDocType !== null) {
      unclassified = true;
      resolvedDocType = null;
      resolvedTitle = unclassifiedTitle;
      const retry = await admin
        .from("documents")
        .insert(buildDocumentRow(resolvedDocType, resolvedTitle));
      dbErr = retry.error;
    }

    if (dbErr) {
      await removeUploadedObject();
      throw new Error(`Document metadata insert failed: ${dbErr.message}`);
    }
  } catch (err) {
    if (
      !(err instanceof Error && err.message.startsWith("Document metadata insert failed:"))
    ) {
      await removeUploadedObject();
    }
    throw err;
  }

  return {
    storagePath,
    documentId: docId,
    mimeType: downloaded.mimeType,
    fileSize: downloaded.fileSize,
    fileName: originalFileName,
    documentType: resolvedDocType,
    unclassified,
  };
}

/**
 * Resolve an existing customer & shipment-linked conversation for this WhatsApp sender.
 * Returns null if the sender has an active in-progress intake or no shipment conversation.
 */
async function findShipmentConversationForContact(
  admin: SupabaseClient,
  contact: WhatsAppContactRow,
): Promise<{
  conversation: WhatsAppConversationRow;
  customerId: string | null;
} | null> {
  // Resolve customer_id from contact first, or match customer profile by phone
  let customerId = contact.customer_id || null;
  if (!customerId && (contact.wa_id || contact.phone_e164)) {
    const candidates = Array.from(
      new Set([contact.phone_e164, contact.wa_id].filter(Boolean) as string[]),
    );
    if (candidates.length > 0) {
      const { data: matchedProfile } = await admin
        .from("profiles")
        .select("id, role")
        .in("phone", candidates)
        .limit(5);
      const customerRow = (
        (matchedProfile || []) as Array<{ id: string; role: string }>
      ).find((p) => p.role === "customer");
      if (customerRow) {
        customerId = customerRow.id;
        await admin
          .from("whatsapp_contacts")
          .update({ customer_id: customerId })
          .eq("id", contact.id)
          .is("customer_id", null);
      }
    }
  }

  // If the contact has an active intake conversation in progress, keep routing to intake
  const { data: contactConvs } = await admin
    .from("whatsapp_conversations")
    .select("*")
    .eq("contact_id", contact.id)
    .order("updated_at", { ascending: false })
    .limit(10);

  const contactConvList = (contactConvs || []) as WhatsAppConversationRow[];
  const activeIntake = contactConvList.find(
    (c) =>
      !c.shipment_id &&
      (c.state === "greeting" ||
        c.state === "asking" ||
        c.state === "confirming"),
  );
  if (activeIntake) return null;

  const shipmentByContact = contactConvList.find((c) => Boolean(c.shipment_id));
  if (shipmentByContact) {
    return { conversation: shipmentByContact, customerId };
  }

  if (customerId) {
    const { data: custConvs } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("customer_id", customerId)
      .order("updated_at", { ascending: false })
      .limit(10);
    const shipmentByCustomer = (
      (custConvs || []) as WhatsAppConversationRow[]
    ).find((c) => Boolean(c.shipment_id));
    if (shipmentByCustomer) {
      return { conversation: shipmentByCustomer, customerId };
    }
  }

  if (contact.wa_user_id) {
    const { data: userIdConvs } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("wa_user_id", contact.wa_user_id)
      .order("updated_at", { ascending: false })
      .limit(10);
    const shipmentByUserId = (
      (userIdConvs || []) as WhatsAppConversationRow[]
    ).find((c) => Boolean(c.shipment_id));
    if (shipmentByUserId) {
      return { conversation: shipmentByUserId, customerId };
    }
  }

  return null;
}

/**
 * Handle a single inbound WhatsApp message deterministically and idempotently.
 */
export async function handleInboundMessage(
  msg: InboundWhatsAppMessage,
  deps: SessionDependencies = {},
): Promise<HandleInboundResult> {
  const admin = deps.admin ?? createAdminClient();
  const sender = deps.sendText ?? sendText;
  const downloader = deps.downloadMedia ?? downloadMedia;
  const markAsRead = deps.markRead ?? markRead;
  const provision = deps.provisionAccount ?? provisionCustomerAccount;

  // 1. Idempotency check BEFORE creating state or replying
  const { data: existingMsg } = await admin
    .from("whatsapp_messages")
    .select("id")
    .eq("wa_message_id", msg.waMessageId)
    .maybeSingle();

  if (existingMsg) {
    return { duplicate: true };
  }

  const contact = await upsertContact(
    admin,
    msg.fromWaId,
    msg.fromUserId,
    msg.profileName,
  );
  const inboundWaId = msg.fromWaId
    ? normalizePhone(msg.fromWaId).waId || null
    : null;

  // 1b. Route known customers with a shipment-linked conversation to shipment handling
  //     instead of starting a brand-new intake from question 1.
  const shipmentMatch = await findShipmentConversationForContact(admin, contact);
  if (shipmentMatch) {
    const { conversation: shipmentConv, customerId } = shipmentMatch;
    const windowExpiresAt = new Date(Date.now() + WINDOW_DURATION_MS).toISOString();

    await admin
      .from("whatsapp_conversations")
      .update({
        window_expires_at: windowExpiresAt,
        wa_user_id: shipmentConv.wa_user_id || contact.wa_user_id || null,
        customer_id: shipmentConv.customer_id || customerId || null,
      })
      .eq("id", shipmentConv.id);

    let storedAttachment: StoredShipmentAttachment | null = null;
    let replyText = SHIPMENT_MESSAGE_RECEIVED_ACK;

    if (msg.mediaId) {
      try {
        if (msg.mimeType) {
          validateWhatsAppMediaMeta(msg.mimeType);
        }

        const { data: shipmentData } = await admin
          .from("shipments")
          .select("id, customer_id, company_id")
          .eq("id", shipmentConv.shipment_id)
          .maybeSingle();

        const shipmentRow = shipmentData as ShipmentAttachmentContext | null;
        if (
          !shipmentRow?.id ||
          !shipmentRow.customer_id ||
          !shipmentRow.company_id
        ) {
          console.error("[whatsapp/session] shipment not found for inbound media", {
            shipmentId: shipmentConv.shipment_id,
            conversationId: shipmentConv.id,
          });
          replyText =
            "تعذر ربط المرفق بملف الشحنة حالياً. يرجى المحاولة لاحقاً أو التواصل مع فريق OUT.";
        } else {
          storedAttachment = await storeShipmentAttachment(
            admin,
            shipmentRow,
            msg,
            downloader,
          );
          replyText = storedAttachment.unclassified
            ? SHIPMENT_UNCLASSIFIED_ATTACHMENT_RECEIVED_ACK
            : SHIPMENT_ATTACHMENT_RECEIVED_ACK;
        }
      } catch (error: unknown) {
        if (error instanceof WhatsAppMediaValidationError) {
          replyText = error.userMessage;
        } else {
          console.error("[whatsapp/session] shipment attachment failed", {
            shipmentId: shipmentConv.shipment_id,
            conversationId: shipmentConv.id,
            error: error instanceof Error ? error.message : "unknown_error",
          });
          replyText =
            "تعذر حفظ الملف حالياً. يرجى إعادة الإرسال بصيغة PDF أو صورة (JPG, PNG, WebP).";
        }
      }
    }

    const { error: shipMsgErr } = await admin.from("whatsapp_messages").insert({
      conversation_id: shipmentConv.id,
      direction: "inbound",
      wa_message_id: msg.waMessageId,
      wa_id: inboundWaId,
      from_wa_user_id: msg.fromUserId,
      type: msg.type,
      body:
        msg.type === "interactive"
          ? msg.buttonTitle
            ? `${msg.buttonTitle} (${msg.buttonId})`
            : msg.buttonId ?? null
          : msg.textBody ?? msg.caption ?? null,
      media_id: msg.mediaId ?? null,
      mime_type: storedAttachment?.mimeType ?? msg.mimeType ?? null,
      file_name: storedAttachment?.fileName ?? msg.fileName ?? null,
      storage_path: storedAttachment?.storagePath ?? null,
      document_id: storedAttachment?.documentId ?? null,
      status: "received",
    });

    if (shipMsgErr) {
      if (storedAttachment) {
        await admin.from("documents").delete().eq("id", storedAttachment.documentId);
        await admin.storage.from("documents").remove([storedAttachment.storagePath]);
      }
      if (shipMsgErr.code === "23505") {
        return { duplicate: true };
      }
      throw new Error(
        `Failed to persist inbound shipment message: ${shipMsgErr.message}`,
      );
    }

    try {
      await markAsRead(msg.waMessageId);
    } catch {
      // Ignore read-receipt failures
    }

    await sendAndRecordReply(admin, shipmentConv, contact, replyText, sender);

    return {
      duplicate: false,
      conversationId: shipmentConv.id,
      shipmentId: shipmentConv.shipment_id,
      replySent: replyText,
    };
  }

  const { conversation, isNew } = await getOrCreateConversation(
    admin,
    contact,
    msg.type,
    msg.textBody,
  );

  // 2. Atomically record the inbound message (unique wa_message_id guards races)
  const { error: msgInsertErr } = await admin.from("whatsapp_messages").insert({
    conversation_id: conversation.id,
    direction: "inbound",
    wa_message_id: msg.waMessageId,
    wa_id: inboundWaId,
    from_wa_user_id: msg.fromUserId,
    type: msg.type,
    body:
      msg.type === "interactive"
        ? msg.buttonTitle || msg.buttonId || null
        : msg.textBody ?? msg.caption ?? null,
    media_id: msg.mediaId ?? null,
    mime_type: msg.mimeType ?? null,
    file_name: msg.fileName ?? null,
    status: "received",
  });

  if (msgInsertErr) {
    // Postgres unique_violation (23505): concurrent webhook duplicate
    if (msgInsertErr.code === "23505") {
      return { duplicate: true };
    }
    throw new Error(`Failed to persist inbound message: ${msgInsertErr.message}`);
  }

  // Best-effort read receipt (never fail intake if it errors)
  try {
    await markAsRead(msg.waMessageId);
  } catch {
    // Ignore read-receipt failures
  }

  // 3. Non-text, non-document, non-image messages: reply once without changing state
  if (msg.type === "other") {
    await sendAndRecordReply(
      admin,
      conversation,
      contact,
      UNSUPPORTED_MESSAGE_PROMPT,
      sender,
    );
    return {
      duplicate: false,
      conversationId: conversation.id,
      replySent: UNSUPPORTED_MESSAGE_PROMPT,
    };
  }

  // 4. Additional attachment sent after completion while draft is still open for review
  if (
    conversation.state === "completed" &&
    conversation.intake_draft_id &&
    (msg.type === "document" || msg.type === "image")
  ) {
    try {
      await storeIntakeAttachment(
        admin,
        conversation.intake_draft_id,
        msg,
        null,
        downloader,
      );
      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        ADDITIONAL_DOC_RECEIVED_PROMPT,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        draftId: conversation.intake_draft_id,
        replySent: ADDITIONAL_DOC_RECEIVED_PROMPT,
      };
    } catch (error: unknown) {
      const reply =
        error instanceof WhatsAppMediaValidationError
          ? error.userMessage
          : "تعذر حفظ الملف حالياً. يرجى إعادة الإرسال بصيغة PDF أو صورة (JPG, PNG, WebP).";
      await sendAndRecordReply(admin, conversation, contact, reply, sender);
      return {
        duplicate: false,
        conversationId: conversation.id,
        draftId: conversation.intake_draft_id,
        replySent: reply,
      };
    }
  }

  // 5. Brand-new conversation: greet and ask Question 1
  if (isNew) {
    const greetingReply = `${GREETING_PREFIX}\n\n${INTAKE_QUESTIONS[0].prompt}`;
    await sendAndRecordReply(
      admin,
      conversation,
      contact,
      greetingReply,
      sender,
    );
    return {
      duplicate: false,
      conversationId: conversation.id,
      replySent: greetingReply,
    };
  }

  const answers: Record<string, unknown> = {
    ...(conversation.answers || {}),
  };
  const currentStep = (conversation.step_key ||
    INTAKE_QUESTIONS[0].key) as IntakeStepKey;
  const currentQuestion = getQuestionByKey(currentStep) ?? INTAKE_QUESTIONS[0];

  // 6. Handle final step: preliminary_invoice (document or image upload)
  if (currentStep === "preliminary_invoice") {
    if (msg.type !== "document" && msg.type !== "image") {
      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        EXPECT_DOCUMENT_PROMPT,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        replySent: EXPECT_DOCUMENT_PROMPT,
      };
    }

    // Create draft in 'collecting' status first so the file is attached safely
    let draftId: string;
    try {
      draftId = await ensureDraftForConversation(
        admin,
        conversation,
        contact,
        answers,
        "collecting",
      );
      await storeIntakeAttachment(
        admin,
        draftId,
        msg,
        "preliminary_invoice",
        downloader,
      );
    } catch (error: unknown) {
      const reply =
        error instanceof WhatsAppMediaValidationError
          ? error.userMessage
          : "تعذر تحميل الملف. يرجى إرسال ملف PDF أو صورة (JPG, PNG, WebP) بحجم لا يتجاوز 20 ميجابايت.";
      await sendAndRecordReply(admin, conversation, contact, reply, sender);
      return {
        duplicate: false,
        conversationId: conversation.id,
        replySent: reply,
      };
    }

    // Run automatic account provisioning BEFORE sending the closing message
    let closingMessage = CLOSING_MESSAGE_NEUTRAL;
    let recordedClosingMessage: string | undefined;
    const capturedEmail =
      typeof answers.customer_email === "string"
        ? answers.customer_email
        : null;

    if (capturedEmail && answers._email_capture_failed !== true) {
      const prov = await provision({
        draftId,
        contactId: contact.id,
        email: capturedEmail,
        waId: contact.wa_id,
        profileName: contact.profile_name,
        supplierName:
          typeof answers.supplier_name === "string"
            ? answers.supplier_name
            : null,
        origin: deps.origin,
      });

      if (prov.accountStatus === "created" && prov.passwordSetupLink) {
        closingMessage = buildAccountReadyClosingMessage(prov.passwordSetupLink);
        recordedClosingMessage = buildAccountReadyClosingMessage(
          "[رابط تعيين كلمة المرور]",
        );
      } else if (prov.accountStatus === "linked_existing") {
        closingMessage = CLOSING_MESSAGE_ACCOUNT_READY;
      } else {
        closingMessage = CLOSING_MESSAGE_NEUTRAL;
      }
    } else {
      await admin
        .from("whatsapp_intake_drafts")
        .update({
          account_status: "failed",
          account_error: EMAIL_CAPTURE_FAILED_REASON,
        })
        .eq("id", draftId);
    }

    // Mark draft ready for review and conversation completed
    await admin
      .from("whatsapp_intake_drafts")
      .update({ status: "ready_for_review" })
      .eq("id", draftId);

    await admin
      .from("whatsapp_conversations")
      .update({
        state: "completed",
        step_key: null,
        intake_draft_id: draftId,
        answers,
      })
      .eq("id", conversation.id);

    await sendAndRecordReply(
      admin,
      conversation,
      contact,
      closingMessage,
      sender,
      recordedClosingMessage,
    );

    return {
      duplicate: false,
      conversationId: conversation.id,
      draftId,
      replySent: closingMessage,
    };
  }

  // 7. Text-answer (or interactive button-reply) steps (1..10)
  const effectiveText =
    msg.type === "interactive"
      ? (msg.buttonTitle || msg.buttonId || "").trim()
      : (msg.textBody || "").trim();

  if ((msg.type !== "text" && msg.type !== "interactive") || !effectiveText) {
    await sendAndRecordReply(
      admin,
      conversation,
      contact,
      currentQuestion.prompt,
      sender,
    );
    return {
      duplicate: false,
      conversationId: conversation.id,
      replySent: currentQuestion.prompt,
    };
  }

  const rawText = effectiveText;

  if (currentStep === "packages_count") {
    const parsedInt = parsePositiveInteger(rawText);
    if (parsedInt === null) {
      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        BAD_INTEGER_PROMPT,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        replySent: BAD_INTEGER_PROMPT,
      };
    }
    answers.packages_count = parsedInt;
  } else if (currentStep === "gross_weight") {
    const parsedNum = parsePositiveNumber(rawText);
    if (parsedNum === null) {
      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        BAD_WEIGHT_PROMPT,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        replySent: BAD_WEIGHT_PROMPT,
      };
    }
    answers.gross_weight = parsedNum;
  } else if (currentStep === "notes") {
    answers.notes = isNoneAnswer(rawText) ? null : rawText;
  } else if (currentStep === "customer_email") {
    const emailCheck = validateEmailAddress(rawText);
    if (!emailCheck.valid) {
      const prevAttempts =
        typeof answers._email_attempts === "number"
          ? answers._email_attempts
          : 0;
      const nextAttempts = prevAttempts + 1;
      answers._email_attempts = nextAttempts;

      if (nextAttempts <= MAX_EMAIL_RETRIES) {
        await admin
          .from("whatsapp_conversations")
          .update({ answers, step_key: "customer_email" })
          .eq("id", conversation.id);

        await sendAndRecordReply(
          admin,
          conversation,
          contact,
          BAD_EMAIL_PROMPT,
          sender,
        );
        return {
          duplicate: false,
          conversationId: conversation.id,
          replySent: BAD_EMAIL_PROMPT,
        };
      }

      // 4th failed email attempt: never lose the intake — create ready_for_review draft
      answers._email_capture_failed = true;
      answers.customer_email = null;
      const draftId = await ensureDraftForConversation(
        admin,
        conversation,
        contact,
        answers,
        "ready_for_review",
      );
      await admin
        .from("whatsapp_intake_drafts")
        .update({
          status: "ready_for_review",
          account_status: "failed",
          account_error: EMAIL_CAPTURE_FAILED_REASON,
        })
        .eq("id", draftId);

      // Still allow uploading the invoice so documents are captured
      const nextQ = getNextQuestion("customer_email")!;
      await admin
        .from("whatsapp_conversations")
        .update({
          answers,
          step_key: nextQ.key,
          intake_draft_id: draftId,
        })
        .eq("id", conversation.id);

      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        nextQ.prompt,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        draftId,
        replySent: nextQ.prompt,
      };
    }

    answers.customer_email = emailCheck.normalized;
    answers._email_capture_failed = false;
  } else if (currentStep === "goods_category") {
    const parsedCategory = parseGoodsCategoryAnswer(rawText);
    if (!parsedCategory) {
      await sendAndRecordReply(
        admin,
        conversation,
        contact,
        BAD_GOODS_CATEGORY_PROMPT,
        sender,
      );
      return {
        duplicate: false,
        conversationId: conversation.id,
        replySent: BAD_GOODS_CATEGORY_PROMPT,
      };
    }
    answers.goods_category = parsedCategory;
  } else {
    // Plain text fields: supplier_name, country_of_origin, port_of_arrival, goods_description, package_type
    answers[currentStep] = rawText;
  }

  // Advance to next question
  const nextQuestion = getNextQuestion(currentStep);
  if (!nextQuestion) {
    return { duplicate: false, conversationId: conversation.id };
  }

  await admin
    .from("whatsapp_conversations")
    .update({
      state: "asking",
      step_key: nextQuestion.key,
      answers,
    })
    .eq("id", conversation.id);

  await sendAndRecordReply(
    admin,
    conversation,
    contact,
    nextQuestion.prompt,
    sender,
  );

  return {
    duplicate: false,
    conversationId: conversation.id,
    replySent: nextQuestion.prompt,
  };
}

/**
 * Process an entire Meta webhook payload (statuses + inbound messages).
 */
export async function processWebhookPayload(
  payload: WhatsAppWebhookPayload,
  deps: SessionDependencies = {},
): Promise<void> {
  await processDeliveryStatuses(payload, deps.admin);

  const inboundMessages = extractInboundMessages(payload);
  console.log("[whatsapp/session] inbound parsed", {
    count: inboundMessages.length,
    types: inboundMessages.map((m) => m.type),
  });
  for (const msg of inboundMessages) {
    try {
      await handleInboundMessage(msg, deps);
    } catch (error: unknown) {
      console.error("[whatsapp/session] handleInboundMessage error", {
        waMessageId: msg.waMessageId,
        error: error instanceof Error ? error.message : "unknown_error",
      });
    }
  }
}
