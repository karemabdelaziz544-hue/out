"use server";

/**
 * Shipment Lifecycle Actions — Admin Delete & Admin Cancel
 *
 * - adminDeleteShipmentAction: permanently removes a zero-activity draft
 *   shipment and writes an immutable audit row to `shipment_deletions`.
 * - adminCancelShipmentAction: marks an active shipment as `cancelled`,
 *   preserves every related row, writes an activity audit row, and notifies
 *   the customer.
 */

import { revalidatePath } from "next/cache";
import { authorizeActionRole, requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createNotification,
  finalizeNotificationDispatch,
} from "@/lib/notifications/queries";
import { recordShipmentActivityEvent } from "./activity-log";
import {
  evaluateShipmentDeleteEligibility,
  isShipmentCancelled,
} from "./cancelled-guard";

export interface ShipmentLifecycleActionResult {
  success: boolean;
  message?: string;
  error?: string;
  notificationWarning?: string;
  blockers?: string[];
  shipmentId?: string;
  referenceNumber?: string;
}

export interface ShipmentLifecycleActionDeps {
  requireRole?: typeof requireRole;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  revalidatePath?: typeof revalidatePath;
  createNotification?: typeof createNotification;
  recordShipmentActivityEvent?: typeof recordShipmentActivityEvent;
}

const NON_FINANCIAL_DEPENDENT_TABLES = [
  "notifications",
  "shipment_customs_stage_history",
  "shipment_customs_stages",
  "shipment_stage_history",
  "shipment_regulatory_procedures",
  "shipment_external_operations",
  "shipment_invoice_reviews",
  "shipment_document_reviews",
  "shipment_acid_history",
  "shipment_acids",
] as const;

async function resolveAdminActorProfile(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  adminUser: { id: string; fullName?: string | null; email?: string | null },
): Promise<{ name: string | null; email: string | null }> {
  let profileName = adminUser.fullName?.trim() || null;
  let profileEmail = adminUser.email?.trim() || null;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profileRow } = await (admin.from("profiles") as any)
      .select("full_name, email")
      .eq("id", adminUser.id)
      .maybeSingle();

    if (profileRow) {
      if (typeof profileRow.full_name === "string" && profileRow.full_name.trim()) {
        profileName = profileRow.full_name.trim();
      }
      if (typeof profileRow.email === "string" && profileRow.email.trim()) {
        profileEmail = profileRow.email.trim();
      }
    }
  } catch {
    // Fallback cleanly to session-derived actor identity
  }

  return { name: profileName, email: profileEmail };
}

function formatActorLabel(actor: { name: string | null; email: string | null }): string {
  if (actor.name && actor.email) {
    return `${actor.name} (${actor.email})`;
  }
  return actor.name || actor.email || "مدير النظام";
}

export async function adminDeleteShipmentAction(
  formData: FormData,
  deps?: ShipmentLifecycleActionDeps,
): Promise<ShipmentLifecycleActionResult> {
  try {
    const auth = await authorizeActionRole(
      ["admin"],
      deps?.requireRole,
      "الحذف النهائي للشحنة مقصور على مدير النظام فقط.",
    );
    if (!auth.ok) {
      return {
        success: false,
        error: auth.error,
      };
    }
    const adminUser = auth.user;

    const shipmentId = (formData.get("shipment_id") as string | null)?.trim() || "";
    const confirmReference =
      (formData.get("confirm_reference") as string | null)?.trim() || "";
    const reason = (formData.get("reason") as string | null)?.trim() || "";

    if (!shipmentId) {
      return { success: false, error: "معرّف الشحنة مطلوب." };
    }

    if (reason.length < 3) {
      return {
        success: false,
        error: "يرجى إدخال سبب الحذف (3 أحرف على الأقل).",
      };
    }

    const admin = (deps?.createAdminClient ?? createAdminClient)();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: shipment, error: shipErr } = await (admin.from("shipments") as any)
      .select("id, reference_number, status, company_id, customer_id")
      .eq("id", shipmentId)
      .maybeSingle();

    if (shipErr || !shipment) {
      return { success: false, error: "الشحنة غير موجودة." };
    }

    if (!confirmReference || confirmReference !== shipment.reference_number) {
      return {
        success: false,
        error: "يرجى كتابة الرقم المرجعي للشحنة مطابقًا تمامًا لتأكيد الحذف النهائي.",
      };
    }

    const [docsRes, completedStagesRes, pricingRes, obligationsRes, transactionsRes] =
      await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (admin.from("documents") as any)
          .select("id", { count: "exact", head: true })
          .eq("shipment_id", shipmentId),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (admin.from("shipment_customs_stages") as any)
          .select("id", { count: "exact", head: true })
          .eq("shipment_id", shipmentId)
          .eq("status", "completed"),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (admin.from("shipment_pricing") as any)
          .select("id", { count: "exact", head: true })
          .eq("shipment_id", shipmentId),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (admin.from("shipment_customs_obligations") as any)
          .select("id", { count: "exact", head: true })
          .eq("shipment_id", shipmentId),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (admin.from("shipment_financial_transactions") as any)
          .select("id", { count: "exact", head: true })
          .eq("shipment_id", shipmentId),
      ]);

    if (
      docsRes.error ||
      completedStagesRes.error ||
      pricingRes.error ||
      obligationsRes.error ||
      transactionsRes.error
    ) {
      return {
        success: false,
        error: "تعذر التحقق من شروط أهلية الحذف في قاعدة البيانات.",
      };
    }

    const eligibility = evaluateShipmentDeleteEligibility({
      status: shipment.status,
      documentsCount: docsRes.count ?? 0,
      completedStagesCount: completedStagesRes.count ?? 0,
      pricingCount: pricingRes.count ?? 0,
      obligationsCount: obligationsRes.count ?? 0,
      transactionsCount: transactionsRes.count ?? 0,
    });

    if (!eligibility.eligible) {
      return {
        success: false,
        error: eligibility.errorMessage,
        blockers: eligibility.blockers,
      };
    }

    // Delete non-financial dependent rows explicitly before removing the shipment
    for (const tableName of NON_FINANCIAL_DEPENDENT_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: depErr } = await (admin.from(tableName) as any)
        .delete()
        .eq("shipment_id", shipmentId);

      if (depErr) {
        console.error("[adminDeleteShipmentAction] Dependent delete failed:", {
          tableName,
          shipmentId,
          error: depErr.message,
        });
        return {
          success: false,
          error: `تعذر حذف السجلات المرتبطة بالشحنة (${tableName}).`,
        };
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: delErr } = await (admin.from("shipments") as any)
      .delete()
      .eq("id", shipmentId);

    if (delErr) {
      console.error("[adminDeleteShipmentAction] Shipment delete failed:", {
        shipmentId,
        error: delErr.message,
      });
      return {
        success: false,
        error: "تعذر حذف الشحنة من قاعدة البيانات.",
      };
    }

    const actorProfile = await resolveAdminActorProfile(admin, adminUser);
    const deletedAt = new Date().toISOString();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: auditErr } = await (admin.from("shipment_deletions") as any).insert({
      shipment_id: shipment.id,
      reference: shipment.reference_number,
      company_id: shipment.company_id ?? null,
      customer_id: shipment.customer_id ?? null,
      deleted_by: adminUser.id,
      deleted_by_name: actorProfile.name,
      deleted_by_email: actorProfile.email,
      reason,
      deleted_at: deletedAt,
    });

    if (auditErr) {
      console.error("[adminDeleteShipmentAction] Audit row insert failed:", {
        shipmentId,
        reference: shipment.reference_number,
        error: auditErr.message,
      });
      return {
        success: false,
        error: "تم حذف الشحنة ولكن تعذر حفظ سجل التدقيق.",
      };
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/shipments");
    revalidate("/my-shipments");
    revalidate("/dashboard");
    revalidate("/reports");

    return {
      success: true,
      shipmentId: shipment.id,
      referenceNumber: shipment.reference_number,
      message: `تم حذف الشحنة ${shipment.reference_number} نهائيًا وتسجيل عملية الحذف في سجل التدقيق.`,
    };
  } catch (err) {
    console.error("[adminDeleteShipmentAction] Exception:", err);
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء محاولة حذف الشحنة.",
    };
  }
}

export async function adminCancelShipmentAction(
  formData: FormData,
  deps?: ShipmentLifecycleActionDeps,
): Promise<ShipmentLifecycleActionResult> {
  try {
    const auth = await authorizeActionRole(
      ["admin"],
      deps?.requireRole,
      "إلغاء الشحنة مقصور على مدير النظام فقط.",
    );
    if (!auth.ok) {
      return {
        success: false,
        error: auth.error,
      };
    }
    const adminUser = auth.user;

    const shipmentId = (formData.get("shipment_id") as string | null)?.trim() || "";
    const reason = (formData.get("reason") as string | null)?.trim() || "";

    if (!shipmentId) {
      return { success: false, error: "معرّف الشحنة مطلوب." };
    }

    if (reason.length < 3) {
      return {
        success: false,
        error: "يرجى إدخال سبب الإلغاء (3 أحرف على الأقل).",
      };
    }

    const admin = (deps?.createAdminClient ?? createAdminClient)();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: shipment, error: shipErr } = await (admin.from("shipments") as any)
      .select("id, reference_number, status, company_id, customer_id")
      .eq("id", shipmentId)
      .maybeSingle();

    if (shipErr || !shipment) {
      return { success: false, error: "الشحنة غير موجودة." };
    }

    if (isShipmentCancelled(shipment.status)) {
      return {
        success: false,
        error: "هذه الشحنة ملغاة بالفعل.",
      };
    }

    const nowIso = new Date().toISOString();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updErr } = await (admin.from("shipments") as any)
      .update({
        status: "cancelled",
        cancelled_at: nowIso,
        cancelled_by: adminUser.id,
        cancellation_reason: reason,
        updated_by: adminUser.id,
        updated_at: nowIso,
      })
      .eq("id", shipmentId);

    if (updErr) {
      console.error("[adminCancelShipmentAction] Update failed:", {
        shipmentId,
        error: updErr.message,
      });
      return {
        success: false,
        error: "تعذر تحديث حالة الشحنة إلى ملغاة.",
      };
    }

    const actorProfile = await resolveAdminActorProfile(admin, adminUser);
    const actorLabel = formatActorLabel(actorProfile);

    const recordActivity =
      deps?.recordShipmentActivityEvent ?? recordShipmentActivityEvent;
    await recordActivity({
      supabase: admin,
      shipmentId: shipment.id,
      action: "shipment_cancelled",
      note: `تم إلغاء الشحنة بواسطة ${actorLabel} — السبب: ${reason}`,
      performedBy: adminUser.id,
      useAdminClient: true,
    });

    let notifResult = null;
    if (shipment.customer_id) {
      const notify = deps?.createNotification ?? createNotification;
      notifResult = await notify({
        userId: shipment.customer_id,
        shipmentId: shipment.id,
        title: "تم إلغاء الشحنة",
        message: `تم إلغاء الشحنة رقم ${shipment.reference_number}. السبب: ${reason}`,
        type: "warning",
        link: `/my-shipments/${shipment.id}`,
      });
    }

    const baseMessage = `تم إلغاء الشحنة ${shipment.reference_number} بنجاح مع الاحتفاظ بكافة السجلات المرتبطة.`;
    const notifDispatch = shipment.customer_id
      ? finalizeNotificationDispatch({
          action: "shipment_cancelled",
          shipmentId: shipment.id,
          baseMessage,
          result: notifResult,
        })
      : { message: baseMessage, notificationWarning: undefined };

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/shipments");
    revalidate(`/shipments/${shipment.id}`);
    revalidate("/my-shipments");
    revalidate(`/my-shipments/${shipment.id}`);
    revalidate("/dashboard");
    revalidate("/reports");

    return {
      success: true,
      shipmentId: shipment.id,
      referenceNumber: shipment.reference_number,
      message: notifDispatch.message,
      notificationWarning: notifDispatch.notificationWarning,
    };
  } catch (err) {
    console.error("[adminCancelShipmentAction] Exception:", err);
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء محاولة إلغاء الشحنة.",
    };
  }
}
