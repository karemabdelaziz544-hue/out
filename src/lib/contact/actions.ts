"use server";

/**
 * Public Contact Form Server Action
 *
 * Strictly validates input server-side (requiring name + valid Egyptian phone),
 * stores the message in `public.contact_messages`, and notifies active admins/managers
 * via the existing `notifyAdmins` notification path. Never fakes success.
 */

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins } from "@/lib/notifications/queries";
import {
  validateContactFormInput,
  type ContactFieldErrors,
  type ContactFormInput,
} from "./validation";
import type { CurrentUser } from "@/types";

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
      link: `/messages?open=${inserted.id}`,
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

export interface ContactMessageMutationResult {
  success: boolean;
  message?: string;
  error?: string;
  messageId?: string;
  deletedId?: string;
  readAt?: string;
  unreadCount?: number;
}

export interface ContactMessageMutationDeps {
  requireRole?: (roles: string[]) => Promise<CurrentUser>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  revalidatePath?: typeof revalidatePath;
}

export async function markContactMessageReadAction(
  messageId: string,
  deps?: ContactMessageMutationDeps,
): Promise<ContactMessageMutationResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin", "manager"]);
    if (!actor || (actor.role !== "admin" && actor.role !== "manager")) {
      return { success: false, error: "غير مصرح لك بتعديل حالة الرسائل." };
    }

    if (!messageId?.trim()) {
      return { success: false, error: "معرّف الرسالة غير صالح." };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const nowIso = new Date().toISOString();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updateError } = await (supabase.from("contact_messages") as any)
      .update({
        read_at: nowIso,
        read_by: actor.id,
        status: "reviewed",
      })
      .eq("id", messageId);

    if (updateError) {
      console.error("[contact/actions] markContactMessageReadAction failed:", {
        messageId,
        error: updateError.message,
      });
      return { success: false, error: "تعذر تمييز الرسالة كمقروءة." };
    }

    let unreadCount: number | undefined;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { count } = await (supabase.from("contact_messages") as any)
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      if (typeof count === "number") unreadCount = count;
    } catch {
      // Non-blocking badge count recompute
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/messages");
    revalidate("/dashboard");

    return {
      success: true,
      messageId,
      readAt: nowIso,
      unreadCount,
      message: "تم تمييز الرسالة كمقروءة.",
    };
  } catch (err) {
    console.error("[contact/actions] markContactMessageReadAction exception:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return { success: false, error: "تعذر تمييز الرسالة كمقروءة." };
  }
}

export async function deleteContactMessageAction(
  messageId: string,
  deps?: ContactMessageMutationDeps,
): Promise<ContactMessageMutationResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actor || actor.role !== "admin") {
      return { success: false, error: "غير مصرح لك بحذف رسائل التواصل." };
    }

    if (!messageId?.trim()) {
      return { success: false, error: "معرّف الرسالة غير صالح." };
    }

    const admin = (deps?.createAdminClient ?? createAdminClient)();

    const { data: existing, error: fetchError } = await admin
      .from("contact_messages")
      .select("id")
      .eq("id", messageId)
      .maybeSingle();

    if (fetchError || !existing) {
      return { success: false, error: "الرسالة غير موجودة." };
    }

    const { error: deleteError } = await admin
      .from("contact_messages")
      .delete()
      .eq("id", messageId);

    if (deleteError) {
      console.error("[contact/actions] deleteContactMessageAction failed:", {
        messageId,
        error: deleteError.message,
      });
      return { success: false, error: "تعذر حذف الرسالة." };
    }

    // Best-effort cleanup of linked notifications
    try {
      await admin
        .from("notifications")
        .delete()
        .eq("link", `/messages?open=${messageId}`);
    } catch {
      // Non-blocking notification cleanup
    }

    let unreadCount: number | undefined;
    try {
      const { count } = await admin
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      if (typeof count === "number") unreadCount = count;
    } catch {
      // Non-blocking badge count recompute
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/messages");
    revalidate("/notifications");
    revalidate("/dashboard");

    return {
      success: true,
      deletedId: messageId,
      unreadCount,
      message: "تم حذف الرسالة بنجاح.",
    };
  } catch (err) {
    console.error("[contact/actions] deleteContactMessageAction exception:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return { success: false, error: "تعذر حذف الرسالة." };
  }
}
