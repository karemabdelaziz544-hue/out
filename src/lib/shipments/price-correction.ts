/**
 * Pure Post-Settlement Service Price Correction Helpers
 *
 * Shared by the admin correction modal and server action so preview math
 * and validation rules stay identical and drift-free using integer piastres.
 */

import { fromPiastres, toPiastres } from "./financial-calculations";

export const PRICE_CORRECTION_MIN_REASON_LENGTH = 10;

export interface PriceCorrectionPreview {
  valid: boolean;
  oldPrice: number;
  newPrice: number | null;
  difference: number | null;
  error: string | null;
}

export function computePriceCorrectionPreview(
  oldPriceRaw: number | string | null | undefined,
  newPriceRaw: string | number | null | undefined,
): PriceCorrectionPreview {
  let oldPiastres = 0;
  try {
    oldPiastres = toPiastres(oldPriceRaw ?? 0, {
      fieldName: "old_price",
      allowNegative: false,
      allowZero: false,
    });
  } catch {
    return {
      valid: false,
      oldPrice: 0,
      newPrice: null,
      difference: null,
      error: "السعر الحالي غير صالح للتصحيح.",
    };
  }

  const oldPrice = fromPiastres(oldPiastres);
  const rawStr = newPriceRaw === null || newPriceRaw === undefined ? "" : String(newPriceRaw).trim();
  if (!rawStr) {
    return {
      valid: false,
      oldPrice,
      newPrice: null,
      difference: null,
      error: null,
    };
  }

  let newPiastres = 0;
  try {
    newPiastres = toPiastres(rawStr, {
      fieldName: "new_price",
      allowNegative: false,
      allowZero: false,
    });
  } catch {
    return {
      valid: false,
      oldPrice,
      newPrice: null,
      difference: null,
      error: "السعر الجديد يجب أن يكون قيمة رقمية أكبر من صفر.",
    };
  }

  const newPrice = fromPiastres(newPiastres);
  const difference = fromPiastres(newPiastres - oldPiastres);

  if (difference === 0) {
    return {
      valid: false,
      oldPrice,
      newPrice,
      difference: 0,
      error: "السعر الجديد مطابق للسعر الحالي تمامًا.",
    };
  }

  return {
    valid: true,
    oldPrice,
    newPrice,
    difference,
    error: null,
  };
}

export function validatePriceCorrectionInput(params: {
  oldPrice?: number | string | null;
  newPriceRaw: string | number | null | undefined;
  reason: string | null | undefined;
}):
  | { valid: true; newPrice: number; reason: string; difference: number | null }
  | { valid: false; error: string } {
  const reason = (params.reason ?? "").trim();
  const rawStr =
    params.newPriceRaw === null || params.newPriceRaw === undefined
      ? ""
      : String(params.newPriceRaw).trim();

  if (!rawStr) {
    return { valid: false, error: "يرجى إدخال السعر الجديد." };
  }

  let newPrice: number;
  try {
    newPrice = fromPiastres(
      toPiastres(rawStr, {
        fieldName: "new_price",
        allowNegative: false,
        allowZero: false,
      }),
    );
  } catch {
    return { valid: false, error: "السعر الجديد يجب أن يكون قيمة رقمية أكبر من صفر." };
  }

  let difference: number | null = null;
  if (params.oldPrice !== undefined && params.oldPrice !== null) {
    const preview = computePriceCorrectionPreview(params.oldPrice, rawStr);
    if (!preview.valid) {
      return {
        valid: false,
        error: preview.error || "السعر الجديد غير صالح للتصحيح.",
      };
    }
    difference = preview.difference;
  }

  if (reason.length < PRICE_CORRECTION_MIN_REASON_LENGTH) {
    return {
      valid: false,
      error: `يرجى إدخال سبب التصحيح (${PRICE_CORRECTION_MIN_REASON_LENGTH} أحرف على الأقل).`,
    };
  }

  return { valid: true, newPrice, reason, difference };
}

export function formatSignedMoneyDiff(diff: number, currency = "EGP"): string {
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  return `${sign}${Math.abs(diff).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export const SHIPMENT_ACTIVITY_ACTION_LABELS: Record<string, string> = {
  price_corrected_after_settlement: "تصحيح سعر الخدمة بعد التسوية",
  shipment_cancelled: "إلغاء الشحنة",
  estimate_created: "تقديم تقدير السعر المبدئي",
  negotiation_requested: "طلب التفاوض على السعر",
  final_price_set: "تحديد السعر النهائي",
  customer_approved: "اعتماد السعر من العميل",
  acid_issued: "إصدار رقم ACID",
  acid_corrected: "تصحيح رقم ACID",
  processing_started: "بدء معالجة ACID",
  awaiting_shipment_documents: "بانتظار رفع مستندات الشحنة",
  ready_for_external_stage: "جاهزة للمرحلة الخارجية",
  invoice_approved: "اعتماد الفاتورة المبدئية",
  invoice_revision_requested: "طلب تعديل الفاتورة المبدئية",
  document_uploaded: "رفع مستند",
  document_approved: "اعتماد مستند",
  document_revision_requested: "طلب تعديل مستند",
  duty_estimate_saved: "حفظ تقدير الرسوم الجمركية",
  duty_estimate_overridden: "تعديل تقدير الرسوم الجمركية",
  staff_assigned: "تعيين فريق العمل",
  stage_assigned: "تعيين مسؤول للمرحلة",
  stage_assignment_cleared: "إلغاء تعيين مسؤول المرحلة",
  form_46_confirmed: "تأكيد رقم 46 الجمركي",
  form_46_recorded: "تسجيل رقم 46 الجمركي",
  classification_changed: "تحديث تصنيف الشحنة",
  stage_activated: "تفعيل المرحلة",
  customs_in_progress: "جاري التخليص الجمركي",
  customs_cleared: "تم الإفراج الجمركي",
  customs_stage_blocked: "تعثر أو إيقاف مؤقت للمرحلة",
  port_exited: "خروج الشحنة من الميناء",
  port_exit_event_corrected: "تصحيح بيانات خروج الميناء",
  delivered_to_customer: "تم تسليم الشحنة للعميل",
  delivery_event_corrected: "تصحيح بيانات التسليم",
  reopened: "إعادة فتح المرحلة",
  status_updated: "تحديث حالة المرحلة",
  completed: "إتمام المرحلة",
  blocked: "تعليق المرحلة مؤقتًا",
};

export function formatShipmentActivityActionLabel(action: string): string {
  return SHIPMENT_ACTIVITY_ACTION_LABELS[action] || action;
}
