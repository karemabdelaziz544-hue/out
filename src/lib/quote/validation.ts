/**
 * Public Quote Request Validation (Pure)
 *
 * Shared between the `/quote` client form and the server action.
 */

import { normalizeArabicDigits, validateEmailAddress } from "@/lib/whatsapp/phone";
import { validateEgyptianPhone } from "@/lib/contact/validation";

export type QuoteDirection = "import" | "export";

export type QuoteLeadStatus =
  | "new"
  | "contacted"
  | "quoted"
  | "converted"
  | "archived";

export const QUOTE_LEAD_STATUSES: readonly QuoteLeadStatus[] = [
  "new",
  "contacted",
  "quoted",
  "converted",
  "archived",
] as const;

export const QUOTE_LEAD_STATUS_LABELS: Record<QuoteLeadStatus, string> = {
  new: "جديد",
  contacted: "تم التواصل",
  quoted: "تم إرسال العرض",
  converted: "تم التحويل لشحنة",
  archived: "مؤرشف",
};

export const QUOTE_DIRECTION_LABELS: Record<QuoteDirection, string> = {
  import: "وارد",
  export: "صادر",
};

export interface QuoteFormInput {
  shipmentDirection: QuoteDirection | string;
  originCountry: string;
  destinationPort: string;
  goodsType: string;
  approxWeightKg?: string | number | null;
  packagesCount?: string | number | null;
  goodsDescription?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
}

export interface QuoteFieldErrors {
  shipmentDirection?: string;
  originCountry?: string;
  destinationPort?: string;
  goodsType?: string;
  approxWeightKg?: string;
  packagesCount?: string;
  goodsDescription?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
}

export interface NormalizedQuoteInput {
  shipmentDirection: QuoteDirection;
  originCountry: string;
  destinationPort: string;
  goodsType: string;
  approxWeightKg: number | null;
  packagesCount: number | null;
  goodsDescription: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
}

export interface QuoteLeadRecord {
  id: string;
  reference_code: string;
  shipment_direction: QuoteDirection;
  origin_country: string;
  destination_port: string;
  goods_type: string;
  approx_weight_kg: number | null;
  packages_count: number | null;
  goods_description: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  status: QuoteLeadStatus;
  notified_admins_count: number;
  created_at: string;
  updated_at: string;
}

export function validateQuoteFormInput(input: QuoteFormInput): {
  valid: boolean;
  fieldErrors: QuoteFieldErrors;
  normalized: NormalizedQuoteInput;
} {
  const fieldErrors: QuoteFieldErrors = {};

  const direction = input.shipmentDirection;
  const validDirection: QuoteDirection =
    direction === "export" ? "export" : "import";
  if (direction !== "import" && direction !== "export") {
    fieldErrors.shipmentDirection = "يرجى اختيار نوع الشحنة (وارد أو صادر).";
  }

  const originCountry = (input.originCountry ?? "").trim();
  if (originCountry.length < 2) {
    fieldErrors.originCountry = "يرجى إدخال بلد المنشأ.";
  } else if (originCountry.length > 120) {
    fieldErrors.originCountry = "اسم بلد المنشأ أطول من الحد المسموح به.";
  }

  const destinationPort = (input.destinationPort ?? "").trim();
  if (destinationPort.length < 2) {
    fieldErrors.destinationPort = "يرجى إدخال ميناء الوصول.";
  } else if (destinationPort.length > 120) {
    fieldErrors.destinationPort = "اسم ميناء الوصول أطول من الحد المسموح به.";
  }

  const goodsType = (input.goodsType ?? "").trim();
  if (goodsType.length < 2) {
    fieldErrors.goodsType = "يرجى اختيار أو كتابة نوع البضاعة.";
  } else if (goodsType.length > 120) {
    fieldErrors.goodsType = "نوع البضاعة أطول من الحد المسموح به.";
  }

  let approxWeightKg: number | null = null;
  const rawWeight =
    input.approxWeightKg === null || input.approxWeightKg === undefined
      ? ""
      : normalizeArabicDigits(String(input.approxWeightKg)).trim();
  if (rawWeight) {
    const parsed = Number(rawWeight);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      fieldErrors.approxWeightKg = "يرجى إدخال وزن تقريبي صحيح أكبر من صفر.";
    } else if (parsed > 100_000_000) {
      fieldErrors.approxWeightKg = "قيمة الوزن أكبر من الحد المنطقي المسموح به.";
    } else {
      approxWeightKg = Math.round(parsed * 100) / 100;
    }
  }

  let packagesCount: number | null = null;
  const rawPackages =
    input.packagesCount === null || input.packagesCount === undefined
      ? ""
      : normalizeArabicDigits(String(input.packagesCount)).trim();
  if (rawPackages) {
    const parsed = Number(rawPackages);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      fieldErrors.packagesCount = "يرجى إدخال عدد طرود صحيح أكبر من صفر.";
    } else if (parsed > 10_000_000) {
      fieldErrors.packagesCount = "عدد الطرود أكبر من الحد المنطقي المسموح به.";
    } else {
      packagesCount = parsed;
    }
  }

  const rawDesc = (input.goodsDescription ?? "").trim();
  let goodsDescription: string | null = null;
  if (rawDesc) {
    if (rawDesc.length > 2000) {
      fieldErrors.goodsDescription = "وصف البضاعة أطول من الحد المسموح به (2000 حرف).";
    } else {
      goodsDescription = rawDesc;
    }
  }

  const customerName = (input.customerName ?? "").trim();
  if (customerName.length < 2) {
    fieldErrors.customerName = "يرجى إدخال الاسم (حرفين على الأقل).";
  } else if (customerName.length > 120) {
    fieldErrors.customerName = "الاسم أطول من الحد المسموح به (120 حرفًا).";
  }

  const phoneCheck = validateEgyptianPhone(input.customerPhone ?? "");
  if (!phoneCheck.valid) {
    fieldErrors.customerPhone =
      phoneCheck.error || "يرجى إدخال رقم تليفون مصري صحيح (مثال: 010xxxxxxxx).";
  }

  const rawEmail = (input.customerEmail ?? "").trim();
  let customerEmail: string | null = null;
  if (rawEmail) {
    const emailCheck = validateEmailAddress(rawEmail);
    if (!emailCheck.valid) {
      fieldErrors.customerEmail = "صيغة البريد الإلكتروني غير صحيحة.";
    } else {
      customerEmail = emailCheck.normalized;
    }
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    normalized: {
      shipmentDirection: validDirection,
      originCountry,
      destinationPort,
      goodsType,
      approxWeightKg,
      packagesCount,
      goodsDescription,
      customerName,
      customerPhone: phoneCheck.valid ? phoneCheck.normalized : "",
      customerEmail,
    },
  };
}
