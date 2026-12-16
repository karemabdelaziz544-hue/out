"use server";

/**
 * Operator WhatsApp Messaging from the Shipment Page (SERVER ACTIONS)
 *
 * Enforces:
 * - Admin role only (`requireRole(["admin"])`)
 * - Honest 24h customer-service window check via `isConversationWindowOpen`
 *   BEFORE calling Meta Cloud API (refusing with the Arabic closed-window message)
 * - Records outbound `whatsapp_messages` row and checks `{ error }`
 */

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  sendTemplate,
  sendText,
  WhatsAppGraphError,
  type SendTextResult,
  type WhatsAppRecipient,
} from "./client";
import {
  getWhatsAppTemplateByKey,
  renderWhatsAppTemplateBody,
} from "@/config/whatsapp-templates";
import { isConversationWindowOpen } from "./session";
import type {
  WhatsAppContactRow,
  WhatsAppConversationRow,
} from "./types";

const WHATSAPP_WINDOW_CLOSED_ERROR = "مغلقة — لن يصل إلا قالب معتمد";

export interface SendShipmentWhatsAppResult {
  success: boolean;
  message?: string;
  error?: string;
  waMessageId?: string | null;
}

export interface SendShipmentWhatsAppDeps {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
  sendText?: (
    target: WhatsAppRecipient,
    body: string,
  ) => Promise<SendTextResult>;
  revalidatePath?: typeof revalidatePath;
  nowMs?: number;
}

/**
 * Send a free-form operator WhatsApp text message on a shipment's conversation.
 * Refuses before calling Meta if the 24-hour window is closed.
 */
export async function sendShipmentWhatsAppMessageAction(
  shipmentId: string,
  body: string,
  deps?: SendShipmentWhatsAppDeps,
): Promise<SendShipmentWhatsAppResult> {
  try {
    await (deps?.requireRole ?? requireRole)(["admin"]);

    const trimmedBody = (body || "").trim();
    if (!trimmedBody) {
      return {
        success: false,
        error: "يرجى كتابة نص الرسالة قبل الإرسال.",
      };
    }

    const admin = deps?.admin ?? createAdminClient();
    const sender = deps?.sendText ?? sendText;

    // Locate the shipment's linked WhatsApp conversation
    const { data: convData } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("shipment_id", shipmentId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const conversation = convData as WhatsAppConversationRow | null;
    if (!conversation) {
      return {
        success: false,
        error: "لا توجد محادثة واتساب مرتبطة بهذه الشحنة.",
      };
    }

    // Enforce the 24h window BEFORE calling Meta
    if (!isConversationWindowOpen(conversation, deps?.nowMs ?? Date.now())) {
      return {
        success: false,
        error: WHATSAPP_WINDOW_CLOSED_ERROR,
      };
    }

    const { data: contactData } = await admin
      .from("whatsapp_contacts")
      .select("*")
      .eq("id", conversation.contact_id)
      .maybeSingle();

    const contact = contactData as WhatsAppContactRow | null;
    const usedWaId = contact?.wa_id || null;
    const usedUserId = usedWaId
      ? null
      : contact?.wa_user_id || conversation.wa_user_id || null;

    if (!usedWaId && !usedUserId) {
      return {
        success: false,
        error: "لا يتوفر معرف واتساب صالح للعميل.",
      };
    }

    let waMessageId: string | null = null;
    let status: "sent" | "failed" = "sent";
    let errText: string | null = null;

    try {
      const sent = await sender(
        usedWaId ? { toWaId: usedWaId } : { toUserId: usedUserId },
        trimmedBody,
      );
      waMessageId = sent.waMessageId;
    } catch (error: unknown) {
      status = "failed";
      errText = error instanceof Error ? error.message : "send_failed";
      console.error("[whatsapp/shipment-messaging] sendText failed", {
        shipmentId,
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
      body: trimmedBody,
      status,
      error: errText,
    });

    if (insertError) {
      console.error(
        "[whatsapp/shipment-messaging] failed to record outbound message",
        {
          shipmentId,
          conversationId: conversation.id,
          error: insertError.message,
        },
      );
    }

    (deps?.revalidatePath ?? revalidatePath)(`/shipments/${shipmentId}`);

    if (status === "failed") {
      return {
        success: false,
        error: "تعذر إرسال الرسالة عبر واتساب. يرجى المحاولة لاحقاً.",
      };
    }

    return {
      success: true,
      message: "تم إرسال الرسالة عبر واتساب بنجاح.",
      waMessageId,
    };
  } catch (error: unknown) {
    console.error("[whatsapp/shipment-messaging] unexpected error", {
      shipmentId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إرسال رسالة واتساب.",
    };
  }
}

/**
 * Send a free-form operator WhatsApp text message to a specific conversation.
 * Refuses before calling Meta if the 24-hour window is closed on that conversation.
 */
export async function sendWhatsAppMessageToConversationAction(
  conversationId: string,
  body: string,
  deps?: SendShipmentWhatsAppDeps,
): Promise<SendShipmentWhatsAppResult> {
  try {
    await (deps?.requireRole ?? requireRole)(["admin"]);

    const trimmedConversationId = (conversationId || "").trim();
    if (!trimmedConversationId) {
      return {
        success: false,
        error: "لا توجد محادثة واتساب مطابقة للمعرف المحدد.",
      };
    }

    const trimmedBody = (body || "").trim();
    if (!trimmedBody) {
      return {
        success: false,
        error: "يرجى كتابة نص الرسالة قبل الإرسال.",
      };
    }

    const admin = deps?.admin ?? createAdminClient();
    const sender = deps?.sendText ?? sendText;

    const { data: convData } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("id", trimmedConversationId)
      .maybeSingle();

    const conversation = convData as WhatsAppConversationRow | null;
    if (!conversation) {
      return {
        success: false,
        error: "لا توجد محادثة واتساب مطابقة للمعرف المحدد.",
      };
    }

    // Enforce the 24h window BEFORE calling Meta
    if (!isConversationWindowOpen(conversation, deps?.nowMs ?? Date.now())) {
      return {
        success: false,
        error: WHATSAPP_WINDOW_CLOSED_ERROR,
      };
    }

    const { data: contactData } = await admin
      .from("whatsapp_contacts")
      .select("*")
      .eq("id", conversation.contact_id)
      .maybeSingle();

    const contact = contactData as WhatsAppContactRow | null;
    const usedWaId = contact?.wa_id || null;
    const usedUserId = usedWaId
      ? null
      : contact?.wa_user_id || conversation.wa_user_id || null;

    if (!usedWaId && !usedUserId) {
      return {
        success: false,
        error: "لا يتوفر معرف واتساب صالح للعميل.",
      };
    }

    let waMessageId: string | null = null;
    let status: "sent" | "failed" = "sent";
    let errText: string | null = null;

    try {
      const sent = await sender(
        usedWaId ? { toWaId: usedWaId } : { toUserId: usedUserId },
        trimmedBody,
      );
      waMessageId = sent.waMessageId;
    } catch (error: unknown) {
      status = "failed";
      errText = error instanceof Error ? error.message : "send_failed";
      console.error("[whatsapp/shipment-messaging] sendText failed", {
        shipmentId: conversation.shipment_id,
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
      body: trimmedBody,
      status,
      error: errText,
    });

    if (insertError) {
      console.error(
        "[whatsapp/shipment-messaging] failed to record outbound message",
        {
          shipmentId: conversation.shipment_id,
          conversationId: conversation.id,
          error: insertError.message,
        },
      );
    }

    if (conversation.shipment_id) {
      (deps?.revalidatePath ?? revalidatePath)(
        `/shipments/${conversation.shipment_id}`,
      );
    }

    if (status === "failed") {
      return {
        success: false,
        error: "تعذر إرسال الرسالة عبر واتساب. يرجى المحاولة لاحقاً.",
      };
    }

    return {
      success: true,
      message: "تم إرسال الرسالة عبر واتساب بنجاح.",
      waMessageId,
    };
  } catch (error: unknown) {
    console.error("[whatsapp/shipment-messaging] unexpected error", {
      conversationId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إرسال رسالة واتساب.",
    };
  }
}

export interface SendWhatsAppTemplateDeps {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
  sendTemplate?: (
    target: WhatsAppRecipient,
    templateName: string,
    languageCode: string,
    components?: Array<Record<string, unknown>>,
  ) => Promise<SendTextResult>;
  revalidatePath?: typeof revalidatePath;
}

function formatMetaGraphError(error: unknown): string {
  if (error instanceof WhatsAppGraphError) {
    const codeLabel = error.code
      ? error.subcode
        ? `Meta ${error.code}/${error.subcode}`
        : `Meta ${error.code}`
      : `HTTP ${error.status}`;
    return `[${codeLabel}] ${error.message}`;
  }
  if (error && typeof error === "object") {
    const maybe = error as {
      code?: number | string;
      subcode?: number | string;
      status?: number | string;
      message?: string;
    };
    const msg = maybe.message || "send_template_failed";
    if (maybe.code) {
      const codeLabel = maybe.subcode
        ? `Meta ${maybe.code}/${maybe.subcode}`
        : `Meta ${maybe.code}`;
      return `[${codeLabel}] ${msg}`;
    }
    if (maybe.status) {
      return `[HTTP ${maybe.status}] ${msg}`;
    }
    return msg;
  }
  return error instanceof Error ? error.message : "send_template_failed";
}

/**
 * Explicitly send a Meta-approved WhatsApp template message to a conversation.
 * Bypasses the 24-hour window check so admins can reopen a closed customer thread.
 * Admin only.
 */
export async function sendWhatsAppTemplateToConversationAction(
  conversationId: string,
  templateKey: string,
  deps?: SendWhatsAppTemplateDeps,
): Promise<SendShipmentWhatsAppResult> {
  try {
    await (deps?.requireRole ?? requireRole)(["admin"]);

    const trimmedConversationId = (conversationId || "").trim();
    if (!trimmedConversationId) {
      return {
        success: false,
        error: "لا توجد محادثة واتساب مطابقة للمعرف المحدد.",
      };
    }

    const template = getWhatsAppTemplateByKey((templateKey || "").trim());
    if (!template) {
      return {
        success: false,
        error: "القالب المحدد غير موجود في قائمة القوالب المعتمدة.",
      };
    }

    const admin = deps?.admin ?? createAdminClient();
    const sender = deps?.sendTemplate ?? sendTemplate;

    const { data: convData } = await admin
      .from("whatsapp_conversations")
      .select("*")
      .eq("id", trimmedConversationId)
      .maybeSingle();

    const conversation = convData as WhatsAppConversationRow | null;
    if (!conversation) {
      return {
        success: false,
        error: "لا توجد محادثة واتساب مطابقة للمعرف المحدد.",
      };
    }

    if (!conversation.shipment_id) {
      return {
        success: false,
        error: "لا يمكن إرسال قالب تحديث شحنة لأن هذه المحادثة غير مرتبطة بشحنة.",
      };
    }

    const { data: shipmentData } = await admin
      .from("shipments")
      .select("id, reference_number")
      .eq("id", conversation.shipment_id)
      .maybeSingle();

    const shipmentRow = shipmentData as {
      id: string;
      reference_number: string | null;
    } | null;

    if (!shipmentRow || !(shipmentRow.reference_number || "").trim()) {
      return {
        success: false,
        error: "تعذر العثور على رقم الشحنة المرجعي المرتبط بهذه المحادثة.",
      };
    }

    const { data: contactData } = await admin
      .from("whatsapp_contacts")
      .select("*")
      .eq("id", conversation.contact_id)
      .maybeSingle();

    const contact = contactData as WhatsAppContactRow | null;
    const usedWaId = contact?.wa_id || null;
    const usedUserId = usedWaId
      ? null
      : contact?.wa_user_id || conversation.wa_user_id || null;

    if (!usedWaId && !usedUserId) {
      return {
        success: false,
        error: "لا يتوفر معرف واتساب صالح للعميل.",
      };
    }

    const components = template.buildComponents({
      reference_number: shipmentRow.reference_number,
    });
    const renderedBody = renderWhatsAppTemplateBody(template, {
      reference_number: shipmentRow.reference_number,
    });

    let waMessageId: string | null = null;
    let status: "sent" | "failed" = "sent";
    let errText: string | null = null;

    try {
      const sent = await sender(
        usedWaId ? { toWaId: usedWaId } : { toUserId: usedUserId },
        template.metaName,
        template.languageCode,
        components,
      );
      waMessageId = sent.waMessageId;
    } catch (error: unknown) {
      status = "failed";
      errText = formatMetaGraphError(error);
      console.error("[whatsapp/shipment-messaging] sendTemplate failed", {
        shipmentId: conversation.shipment_id,
        conversationId: conversation.id,
        templateKey: template.key,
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
      body: renderedBody,
      status,
      error: errText,
    });

    if (insertError) {
      console.error(
        "[whatsapp/shipment-messaging] failed to record outbound template message",
        {
          shipmentId: conversation.shipment_id,
          conversationId: conversation.id,
          templateKey: template.key,
          error: insertError.message,
        },
      );
    }

    (deps?.revalidatePath ?? revalidatePath)(
      `/shipments/${conversation.shipment_id}`,
    );

    if (status === "failed") {
      return {
        success: false,
        error: "تعذر إرسال القالب عبر واتساب. يرجى المحاولة لاحقاً.",
      };
    }

    return {
      success: true,
      message: "تم إرسال القالب المعتمد عبر واتساب بنجاح.",
      waMessageId,
    };
  } catch (error: unknown) {
    console.error("[whatsapp/shipment-messaging] template unexpected error", {
      conversationId,
      templateKey,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إرسال القالب عبر واتساب.",
    };
  }
}
