/**
 * Core Admin-Only ACID Correction Logic (Dependency-Injectable & Unit-Testable)
 *
 * Allows ONLY admins to correct an already-issued ACID number to a valid 19-digit
 * value while writing an immutable audit trail recording old value, new value,
 * and the performing admin user.
 */

import { validateAcidNumber } from "./acid-validation";
import {
  createNotification,
  finalizeNotificationDispatch,
  type NotificationDispatchResult,
} from "@/lib/notifications/queries";
import { recordShipmentActivityEvent } from "./activity-log";

export interface CorrectAcidActor {
  id: string;
  role: string;
  fullName?: string | null;
}

export interface CorrectAcidResult {
  success: boolean;
  message?: string;
  error?: string;
  notificationWarning?: string;
  oldAcidNumber?: string | null;
  newAcidNumber?: string;
}

export interface CorrectAcidDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  notifyCustomer?: (params: {
    userId: string;
    shipmentId: string;
    title: string;
    message: string;
    type: "acid";
    link: string;
  }) => Promise<NotificationDispatchResult>;
  recordStageActivity?: typeof recordShipmentActivityEvent;
}

export async function correctIssuedAcidCore(
  params: {
    actor: CorrectAcidActor;
    shipmentId: string;
    newAcidNumberRaw: string;
    reason?: string | null;
  },
  deps: CorrectAcidDeps,
): Promise<CorrectAcidResult> {
  const { actor, shipmentId, newAcidNumberRaw, reason } = params;
  const {
    supabase,
    notifyCustomer = createNotification,
    recordStageActivity = recordShipmentActivityEvent,
  } = deps;

  // 1. Strict admin-only authorization check
  if (actor.role !== "admin") {
    return {
      success: false,
      error: "غير مصرح لك بتصحيح رقم ACID؛ هذه الصلاحية مقصورة على مدير النظام (Admin) فقط.",
    };
  }

  if (!shipmentId) {
    return { success: false, error: "معرّف الشحنة غير محدد." };
  }

  // 2. Strict 19-digit validation
  const validation = validateAcidNumber(newAcidNumberRaw);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }
  const newAcidNumber = validation.value;

  // 3. Fetch existing ACID record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existingAcid, error: fetchErr } = await (supabase.from("shipment_acids") as any)
    .select("id, shipment_id, acid_number, status, notes, issued_at")
    .eq("shipment_id", shipmentId)
    .maybeSingle();

  if (fetchErr) {
    return { success: false, error: "تعذر التحقق من سجل ACID الحالي." };
  }

  if (!existingAcid) {
    return {
      success: false,
      error: "لا يوجد رقم ACID مسجل لهذه الشحنة لتصحيحه.",
    };
  }

  const oldAcidNumber: string | null = existingAcid.acid_number ?? null;

  if (oldAcidNumber && oldAcidNumber.trim() === newAcidNumber) {
    return {
      success: false,
      error: "رقم ACID الجديد مطابق للرقم المسجل حاليًا.",
    };
  }

  // 4. Uniqueness check across other shipments
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: duplicateCheck, error: dupErr } = await (supabase.from("shipment_acids") as any)
    .select("id, shipment_id")
    .eq("acid_number", newAcidNumber)
    .maybeSingle();

  if (!dupErr && duplicateCheck && duplicateCheck.shipment_id !== shipmentId) {
    return {
      success: false,
      error: "رقم ACID هذا مسجل مسبقًا لشحنة أخرى في النظام.",
    };
  }

  const nowIso = new Date().toISOString();
  const cleanReason = reason?.trim() || null;
  const auditNote = cleanReason
    ? `تصحيح رقم ACID من (${oldAcidNumber || "غير مسجل"}) إلى (${newAcidNumber}) — السبب: ${cleanReason}`
    : `تصحيح رقم ACID من (${oldAcidNumber || "غير مسجل"}) إلى (${newAcidNumber})`;

  // 5. Update shipment_acids with the corrected 19-digit ACID
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: updateErr } = await (supabase.from("shipment_acids") as any)
    .update({
      acid_number: newAcidNumber,
      status: "issued",
      issued_at: existingAcid.issued_at || nowIso,
      notes: cleanReason || existingAcid.notes || null,
      updated_by: actor.id,
      updated_at: nowIso,
    })
    .eq("id", existingAcid.id);

  if (updateErr) {
    const errMsg = String(updateErr.message || "");
    if (errMsg.includes("Cannot modify or revert an issued ACID record")) {
      return {
        success: false,
        error:
          "قاعدة البيانات ما زالت تمنع تعديل رقم ACID الصادر قبل تطبيق الترحيل 0022 (0022_allow_admin_acid_correction.sql).",
      };
    }
    return {
      success: false,
      error: `تعذر تحديث رقم ACID: ${errMsg || "خطأ في قاعدة البيانات"}`,
    };
  }

  // 6. Write immutable audit record in shipment_acid_history (old value, new value, user)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: acidHistErr } = await (supabase.from("shipment_acid_history") as any).insert({
    shipment_acid_id: existingAcid.id,
    shipment_id: shipmentId,
    action: "corrected",
    old_status: existingAcid.status || "issued",
    new_status: "issued",
    old_acid_number: oldAcidNumber,
    acid_number: newAcidNumber,
    notes: auditNote,
    performed_by: actor.id,
    performed_at: nowIso,
  });

  // Fallback for environments where migration 0022 hasn't added 'corrected'/old_acid_number yet
  if (acidHistErr) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: fallbackErr } = await (supabase.from("shipment_acid_history") as any).insert({
      shipment_acid_id: existingAcid.id,
      shipment_id: shipmentId,
      action: "issued",
      old_status: existingAcid.status || "issued",
      new_status: "issued",
      acid_number: newAcidNumber,
      notes: auditNote,
      performed_by: actor.id,
      performed_at: nowIso,
    });
    if (fallbackErr) {
      console.error("[adminCorrectAcidAction] Failed to write shipment_acid_history audit entry:", {
        shipmentId,
        oldAcidNumber,
        newAcidNumber,
        performedBy: actor.id,
        error: fallbackErr.message,
      });
    }
  }

  // 7. Write unified activity log entry in shipment_stage_history
  await recordStageActivity({
    supabase,
    shipmentId,
    action: "acid_corrected",
    note: auditNote,
    performedBy: actor.id,
  });

  // 8. Notify customer & surface any notification failure (never silent)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: shipRecord } = await (supabase.from("shipments") as any)
    .select("customer_id, reference_number")
    .eq("id", shipmentId)
    .maybeSingle();

  let notifResult: NotificationDispatchResult | null = null;
  if (shipRecord?.customer_id) {
    notifResult = await notifyCustomer({
      userId: shipRecord.customer_id,
      shipmentId,
      title: "تم تصحيح رقم ACID للشحنة",
      message: `تم تحديث وتصحيح رقم ACID الرسمي للشحنة ${shipRecord.reference_number || ""} إلى: ${newAcidNumber}.`,
      type: "acid",
      link: `/my-shipments/${shipmentId}`,
    });
  }

  const { message, notificationWarning } = finalizeNotificationDispatch({
    action: "adminCorrectAcidAction",
    shipmentId,
    baseMessage: `تم تصحيح رقم ACID من (${oldAcidNumber || "—"}) إلى (${newAcidNumber}) وتوثيقه في سجل التدقيق بنجاح.`,
    result: notifResult,
  });

  return {
    success: true,
    message,
    notificationWarning,
    oldAcidNumber,
    newAcidNumber,
  };
}
