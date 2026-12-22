"use server";

/**
 * Quote Request Server Actions
 *
 * 1. `submitQuoteRequestAction`: public lead submission from `/quote`.
 *    Validates input, inserts into `public.quote_requests`, notifies active
 *    admins/managers via `notifyAdmins`, and NEVER fakes success.
 * 2. `updateQuoteLeadStatusAction`: lets `admin` and `data_entry` advance a
 *    lead's status from the dashboard (`manager` remains strictly read-only).
 */

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins } from "@/lib/notifications/queries";
import {
  QUOTE_DIRECTION_LABELS,
  QUOTE_LEAD_STATUSES,
  validateQuoteFormInput,
  type QuoteFieldErrors,
  type QuoteFormInput,
  type QuoteLeadStatus,
} from "./validation";
import type { CurrentUser } from "@/types";

export interface QuoteActionResult {
  success: boolean;
  message?: string;
  error?: string;
  fieldErrors?: QuoteFieldErrors;
  leadId?: string;
  referenceCode?: string;
  summary?: {
    directionLabel: string;
    originCountry: string;
    destinationPort: string;
    goodsType: string;
    customerName: string;
    customerPhone: string;
  };
}

export interface QuoteStatusActionResult {
  success: boolean;
  message?: string;
  error?: string;
  leadId?: string;
  status?: QuoteLeadStatus;
}

export interface QuoteActionDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  notifyAdmins?: typeof notifyAdmins;
  revalidatePath?: typeof revalidatePath;
}

export interface QuoteStatusDeps {
  requireRole?: (roles: string[]) => Promise<CurrentUser>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
  revalidatePath?: typeof revalidatePath;
}

function generateReferenceCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `QR-${year}-${suffix}`;
}

export async function submitQuoteRequestAction(
  input: QuoteFormInput,
  deps?: QuoteActionDeps,
): Promise<QuoteActionResult> {
  try {
    const validation = validateQuoteFormInput(input);
    if (!validation.valid) {
      const firstError =
        validation.fieldErrors.shipmentDirection ||
        validation.fieldErrors.originCountry ||
        validation.fieldErrors.destinationPort ||
        validation.fieldErrors.goodsType ||
        validation.fieldErrors.approxWeightKg ||
        validation.fieldErrors.packagesCount ||
        validation.fieldErrors.goodsDescription ||
        validation.fieldErrors.customerName ||
        validation.fieldErrors.customerPhone ||
        validation.fieldErrors.customerEmail ||
        "يرجى مراجعة البيانات المدخلة.";
      return {
        success: false,
        error: firstError,
        fieldErrors: validation.fieldErrors,
      };
    }

    const { normalized } = validation;
    const referenceCode = generateReferenceCode();
    const admin = (deps?.createAdminClient ?? createAdminClient)();

    const { data: inserted, error: insertError } = await admin
      .from("quote_requests")
      .insert({
        reference_code: referenceCode,
        shipment_direction: normalized.shipmentDirection,
        origin_country: normalized.originCountry,
        destination_port: normalized.destinationPort,
        goods_type: normalized.goodsType,
        approx_weight_kg: normalized.approxWeightKg,
        packages_count: normalized.packagesCount,
        goods_description: normalized.goodsDescription,
        customer_name: normalized.customerName,
        customer_phone: normalized.customerPhone,
        customer_email: normalized.customerEmail,
        status: "new",
        notified_admins_count: 0,
      })
      .select("id, reference_code")
      .single();

    if (insertError || !inserted?.id) {
      console.error("[quote/actions] DB insert failed:", {
        error: insertError?.message || "missing_inserted_id",
      });
      return {
        success: false,
        error: "تعذر إرسال طلب التسعيرة حاليًا. يرجى المحاولة مرة أخرى.",
      };
    }

    const directionLabel = QUOTE_DIRECTION_LABELS[normalized.shipmentDirection];
    const parts = [
      `${directionLabel}`,
      `${normalized.originCountry} ← ${normalized.destinationPort}`,
      `البضاعة: ${normalized.goodsType}`,
      `الهاتف: ${normalized.customerPhone}`,
    ];
    if (normalized.approxWeightKg != null) {
      parts.push(`الوزن: ${normalized.approxWeightKg} كجم`);
    }
    if (normalized.packagesCount != null) {
      parts.push(`الطرود: ${normalized.packagesCount}`);
    }

    const sendNotification = deps?.notifyAdmins ?? notifyAdmins;
    const notifyRes = await sendNotification({
      shipmentId: null,
      title: `طلب تسعيرة جديد (${inserted.reference_code || referenceCode}) — ${normalized.customerName}`,
      message: parts.join(" • "),
      type: "info",
      link: "/dashboard",
    });

    if (!notifyRes.ok) {
      console.error("[quote/actions] Team notification failed:", {
        leadId: inserted.id,
        referenceCode,
        error: notifyRes.error,
      });
      return {
        success: false,
        leadId: inserted.id,
        referenceCode: inserted.reference_code || referenceCode,
        error: "تم تسجيل الطلب لكن تعذر إشعار الفريق حاليًا. يرجى المحاولة مرة أخرى.",
      };
    }

    try {
      await admin
        .from("quote_requests")
        .update({ notified_admins_count: notifyRes.sentCount })
        .eq("id", inserted.id);
    } catch {
      // Non-blocking audit counter update
    }

    try {
      (deps?.revalidatePath ?? revalidatePath)("/dashboard");
    } catch {
      // Safe outside Next.js request store in unit tests
    }

    return {
      success: true,
      leadId: inserted.id,
      referenceCode: inserted.reference_code || referenceCode,
      summary: {
        directionLabel,
        originCountry: normalized.originCountry,
        destinationPort: normalized.destinationPort,
        goodsType: normalized.goodsType,
        customerName: normalized.customerName,
        customerPhone: normalized.customerPhone,
      },
      message: "تم استلام طلب التسعيرة بنجاح وسيتواصل معك فريق OUT قريبًا.",
    };
  } catch (err) {
    console.error("[quote/actions] submitQuoteRequestAction unexpected error:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إرسال طلب التسعيرة. يرجى المحاولة مرة أخرى.",
    };
  }
}

export async function updateQuoteLeadStatusAction(
  input: { leadId: string; status: QuoteLeadStatus },
  deps?: QuoteStatusDeps,
): Promise<QuoteStatusActionResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin", "data_entry"]);
    if (!actor || (actor.role !== "admin" && actor.role !== "data_entry")) {
      return {
        success: false,
        error: "غير مصرح لك بتحديث حالة طلبات التسعيرة.",
      };
    }

    if (!input.leadId?.trim()) {
      return { success: false, error: "معرّف الطلب غير صالح." };
    }

    if (!QUOTE_LEAD_STATUSES.includes(input.status)) {
      return { success: false, error: "الحالة المختارة غير صالحة." };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const { error } = await supabase
      .from("quote_requests")
      .update({
        status: input.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.leadId);

    if (error) {
      console.error("[quote/actions] updateQuoteLeadStatusAction failed:", {
        leadId: input.leadId,
        error: error.message,
      });
      return {
        success: false,
        error: "تعذر تحديث حالة طلب التسعيرة.",
      };
    }

    (deps?.revalidatePath ?? revalidatePath)("/dashboard");

    return {
      success: true,
      leadId: input.leadId,
      status: input.status,
      message: "تم تحديث حالة طلب التسعيرة بنجاح.",
    };
  } catch (err) {
    console.error("[quote/actions] updateQuoteLeadStatusAction unexpected error:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تحديث حالة الطلب.",
    };
  }
}

export interface QuoteDeleteActionResult {
  success: boolean;
  message?: string;
  error?: string;
  deletedLeadId?: string;
  referenceCode?: string;
}

export interface QuoteDeleteDeps {
  requireRole?: (roles: string[]) => Promise<CurrentUser>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  revalidatePath?: typeof revalidatePath;
}

export async function deleteQuoteLeadAction(
  leadId: string,
  deps?: QuoteDeleteDeps,
): Promise<QuoteDeleteActionResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin", "data_entry"]);
    if (!actor || (actor.role !== "admin" && actor.role !== "data_entry")) {
      return {
        success: false,
        error: "غير مصرح لك بحذف طلبات التسعيرة.",
      };
    }

    if (!leadId?.trim()) {
      return { success: false, error: "معرّف الطلب غير صالح." };
    }

    const admin = (deps?.createAdminClient ?? createAdminClient)();

    const { data: existing, error: fetchError } = await admin
      .from("quote_requests")
      .select("id, reference_code, status")
      .eq("id", leadId)
      .maybeSingle();

    if (fetchError || !existing) {
      return { success: false, error: "طلب التسعيرة غير موجود." };
    }

    if (actor.role !== "admin" && existing.status !== "archived") {
      return {
        success: false,
        error: "يمكن حذف الطلبات المؤرشفة فقط. الحذف الكامل للطلبات النشطة متاح للمدير العام فقط.",
      };
    }

    const { error: deleteError } = await admin
      .from("quote_requests")
      .delete()
      .eq("id", leadId);

    if (deleteError) {
      console.error("[quote/actions] deleteQuoteLeadAction failed:", {
        leadId,
        error: deleteError.message,
      });
      return { success: false, error: "تعذر حذف طلب التسعيرة." };
    }

    // Remove matching notifications referencing this lead's reference_code
    if (existing.reference_code) {
      try {
        await admin
          .from("notifications")
          .delete()
          .ilike("title", `%${existing.reference_code}%`);
      } catch {
        // Non-blocking notification cleanup
      }
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/dashboard");
    revalidate("/notifications");

    return {
      success: true,
      deletedLeadId: leadId,
      referenceCode: existing.reference_code,
      message: "تم حذف طلب التسعيرة وإشعاره بنجاح.",
    };
  } catch (err) {
    console.error("[quote/actions] deleteQuoteLeadAction unexpected error:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء حذف طلب التسعيرة.",
    };
  }
}
