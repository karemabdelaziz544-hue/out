/**
 * Public Contact Form Validation (Pure)
 *
 * Shared by both client-side form UX and server-side action validation.
 */

import { normalizeArabicDigits, validateEmailAddress } from "@/lib/whatsapp/phone";

export const CONTACT_SHIPMENT_TYPES = [
  "تخليص شحنة واردة",
  "تخليص شحنة صادرة",
  "استفسار عن سعر",
  "متابعة شحنة قائمة",
  "استفسار عام",
] as const;

export type ContactShipmentType = (typeof CONTACT_SHIPMENT_TYPES)[number];

export interface ContactFormInput {
  name: string;
  phone: string;
  email?: string | null;
  shipmentType?: string | null;
  /** @deprecated Mapped from `shipmentType` into `contact_messages.subject` */
  subject?: string | null;
  message?: string | null;
}

export interface ContactFieldErrors {
  name?: string;
  phone?: string;
  email?: string;
  shipmentType?: string;
  subject?: string;
  message?: string;
}

export interface NormalizedContactInput {
  name: string;
  phone: string;
  email: string | null;
  shipmentType: ContactShipmentType | null;
  subject: string | null;
  message: string | null;
}

export interface EgyptianPhoneValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const EGYPT_PHONE_ERROR = "يرجى إدخال رقم تليفون مصري صحيح (مثال: 010xxxxxxxx).";

// Egyptian mobile: 010, 011, 012, 015 + 8 digits (national 11 digits)
const EGYPT_MOBILE_LOCAL = /^01[0125]\d{8}$/;
const EGYPT_MOBILE_INTL = /^201[0125]\d{8}$/;

// Egyptian landline: 0[2-9] + 7 or 8 digits (Cairo/Alex 02/03 = 8 digits, governorates = 7 digits)
const EGYPT_LANDLINE_LOCAL = /^0[2-9]\d{7,8}$/;
const EGYPT_LANDLINE_INTL = /^20[2-9]\d{7,8}$/;

export function validateEgyptianPhone(raw: string): EgyptianPhoneValidationResult {
  const ascii = normalizeArabicDigits(raw ?? "").trim();
  const compact = ascii.replace(/[\s\-().]/g, "");

  if (!compact) {
    return { valid: false, normalized: "", error: "يرجى إدخال رقم التليفون." };
  }

  let digits = compact;
  if (digits.startsWith("+")) {
    digits = digits.slice(1);
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (!/^\d+$/.test(digits)) {
    return { valid: false, normalized: "", error: EGYPT_PHONE_ERROR };
  }

  if (EGYPT_MOBILE_LOCAL.test(digits)) {
    return { valid: true, normalized: `+2${digits}` };
  }

  if (EGYPT_MOBILE_INTL.test(digits)) {
    return { valid: true, normalized: `+${digits}` };
  }

  if (EGYPT_LANDLINE_LOCAL.test(digits)) {
    return { valid: true, normalized: `+2${digits}` };
  }

  if (EGYPT_LANDLINE_INTL.test(digits)) {
    return { valid: true, normalized: `+${digits}` };
  }

  return { valid: false, normalized: "", error: EGYPT_PHONE_ERROR };
}

export function validateContactFormInput(input: ContactFormInput): {
  valid: boolean;
  fieldErrors: ContactFieldErrors;
  normalized: NormalizedContactInput;
} {
  const fieldErrors: ContactFieldErrors = {};

  const name = (input.name ?? "").trim();
  if (name.length < 2) {
    fieldErrors.name = "يرجى إدخال الاسم (حرفين على الأقل).";
  } else if (name.length > 120) {
    fieldErrors.name = "الاسم أطول من الحد المسموح به (120 حرفًا).";
  }

  const phoneCheck = validateEgyptianPhone(input.phone ?? "");
  if (!phoneCheck.valid) {
    fieldErrors.phone = phoneCheck.error || EGYPT_PHONE_ERROR;
  }

  const rawEmail = (input.email ?? "").trim();
  let email: string | null = null;
  if (rawEmail) {
    const emailCheck = validateEmailAddress(rawEmail);
    if (!emailCheck.valid) {
      fieldErrors.email = "صيغة البريد الإلكتروني غير صحيحة.";
    } else {
      email = emailCheck.normalized;
    }
  }

  const rawShipmentType = (input.shipmentType ?? "").trim();
  const rawSubject = (input.subject ?? "").trim();
  let shipmentType: ContactShipmentType | null = null;
  let subject: string | null = null;

  if (rawShipmentType) {
    if (!(CONTACT_SHIPMENT_TYPES as readonly string[]).includes(rawShipmentType)) {
      fieldErrors.shipmentType = "يرجى اختيار نوع الشحنة.";
    } else {
      shipmentType = rawShipmentType as ContactShipmentType;
      subject = rawShipmentType;
    }
  } else if (rawSubject) {
    if (rawSubject.length > 150) {
      fieldErrors.subject = "الموضوع أطول من الحد المسموح به (150 حرفًا).";
    } else {
      subject = rawSubject;
    }
  } else {
    fieldErrors.shipmentType = "يرجى اختيار نوع الشحنة.";
  }

  const rawMessage = (input.message ?? "").trim();
  let message: string | null = null;
  if (rawMessage.length < 5) {
    fieldErrors.message = "يرجى كتابة تفاصيل رسالتك (5 أحرف على الأقل).";
  } else if (rawMessage.length > 2000) {
    fieldErrors.message = "الرسالة أطول من الحد المسموح به (2000 حرف).";
  } else {
    message = rawMessage;
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    normalized: {
      name,
      phone: phoneCheck.valid ? phoneCheck.normalized : "",
      email,
      shipmentType,
      subject,
      message,
    },
  };
}
