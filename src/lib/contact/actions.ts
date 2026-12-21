"use server";

/**
 * Public Contact Form Server Action
 *
 * Strictly validates input server-side (requiring name + valid Egyptian phone),
 * stores the message in `public.contact_messages`, and notifies active admins/managers
 * via the existing `notifyAdmins` notification path. Never fakes success.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins } from "@/lib/notifications/queries";
import {
  validateContactFormInput,
  type ContactFieldErrors,
  type ContactFormInput,
} from "./validation";

export interface ContactActionResult {
  success: boolean;
  message?: string;
  error?: string;
  fieldErrors?: ContactFieldErrors;
  messageId?: string;
}

export interface ContactActionDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  notifyAdmins?: typeof notifyAdmins;
}

export async function submitContactMessageAction(
  input: ContactFormInput,
  deps?: ContactActionDeps,
): Promise<ContactActionResult> {
  try {
    const validation = validateContactFormInput(input);
    if (!validation.valid) {
      const firstError =
        validation.fieldErrors.name ||
        validation.fieldErrors.phone ||
        validation.fieldErrors.email ||
        validation.fieldErrors.shipmentType ||
        validation.fieldErrors.subject ||
        validation.fieldErrors.message ||
        "يرجى مراجعة البيانات المدخلة.";
      return {
        success: false,
        error: firstError,
        fieldErrors: validation.fieldErrors,
      };
    }

    const { normalized } = validation;
    const admin = (deps?.createAdminClient ?? createAdminClient)();

    // 1. Persist contact message (selected shipmentType maps to `subject` — no migration)
    const { data: inserted, error: insertError } = await admin
      .from("contact_messages")
      .insert({
        name: normalized.name,
        phone: normalized.phone,
        email: normalized.email,
        subject: normalized.subject,
        message: normalized.message,
        source: "contact_page",
        status: "new",
        notified_admins_count: 0,
      })
      .select("id")
      .single();

    if (insertError || !inserted?.id) {
      console.error("[contact/actions] DB insert failed:", {
        error: insertError?.message || "missing_inserted_id",
      });
      return {
        success: false,
        error: "الرسالة ماوصلتش. جرّب تاني.",
      };
    }

    // 2. Notify active team (admin/manager) via existing notification path
    const summaryParts = [`الهاتف: ${normalized.phone}`];
    if (normalized.email) summaryParts.push(`الإيميل: ${normalized.email}`);
    if (normalized.subject) summaryParts.push(`نوع الشحنة: ${normalized.subject}`);
    if (normalized.message) {
      const snippet =
        normalized.message.length > 240
          ? `${normalized.message.slice(0, 240)}...`
          : normalized.message;
      summaryParts.push(`الرسالة: ${snippet}`);
    }

    const sendTeamNotification = deps?.notifyAdmins ?? notifyAdmins;
    const notifyRes = await sendTeamNotification({
      shipmentId: null,
      title: `رسالة تواصل جديدة من ${normalized.name}`,
      message: summaryParts.join(" — "),
      type: "info",
      link: "/notifications",
    });

    if (!notifyRes.ok) {
      console.error("[contact/actions] Team notification failed:", {
        messageId: inserted.id,
        error: notifyRes.error,
      });
      return {
        success: false,
        error: "الرسالة ماوصلتش. جرّب تاني.",
        messageId: inserted.id,
      };
    }

    // 3. Record notification recipient count (best-effort)
    try {
      await admin
        .from("contact_messages")
        .update({ notified_admins_count: notifyRes.sentCount })
        .eq("id", inserted.id);
    } catch {
      // Non-blocking audit counter update
    }

    return {
      success: true,
      messageId: inserted.id,
      message: "وصلتنا رسالتك. فريق OUT هيتواصل معاك في أقرب وقت.",
    };
  } catch (err) {
    console.error("[contact/actions] submitContactMessageAction unexpected error:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "الرسالة ماوصلتش. جرّب تاني.",
    };
  }
}
