/**
 * Arabic-First Client & Shared Form Validation Helpers
 *
 * Used across auth forms and the new-shipment request form so no form falls back
 * to English browser-native validation tooltips (`noValidate` on all `<form>` elements).
 */

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EGYPTIAN_PHONE_REGEX = /^01[0125]\d{8}$/;

export interface FormValidationResult<TField extends string = string> {
  valid: boolean;
  errors: Partial<Record<TField, string>>;
  errorList: string[];
}

function finalize<TField extends string>(
  errors: Partial<Record<TField, string>>,
): FormValidationResult<TField> {
  const errorList = Object.values(errors).filter(
    (msg): msg is string => typeof msg === "string" && msg.length > 0,
  );
  return {
    valid: errorList.length === 0,
    errors,
    errorList,
  };
}

export function validateLoginForm(input: {
  email: string;
  password: string;
}): FormValidationResult<"email" | "password"> {
  const errors: Partial<Record<"email" | "password", string>> = {};
  const email = input.email.trim();
  const password = input.password;

  if (!email) {
    errors.email = "يرجى إدخال البريد الإلكتروني.";
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = "يرجى إدخال بريد إلكتروني صحيح.";
  }

  if (!password) {
    errors.password = "يرجى إدخال كلمة المرور.";
  }

  return finalize(errors);
}

export function validateRegisterForm(input: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}): FormValidationResult<
  "fullName" | "phone" | "email" | "password" | "confirmPassword" | "terms"
> {
  const errors: Partial<
    Record<
      "fullName" | "phone" | "email" | "password" | "confirmPassword" | "terms",
      string
    >
  > = {};

  const fullName = input.fullName.trim();
  const phone = input.phone.trim().replace(/[\s-]/g, "");
  const email = input.email.trim();

  if (!fullName) {
    errors.fullName = "يرجى إدخال الاسم بالكامل.";
  } else if (fullName.length < 3) {
    errors.fullName = "يجب أن يتكون الاسم من 3 أحرف على الأقل.";
  }

  if (!phone) {
    errors.phone = "يرجى إدخال رقم الموبايل.";
  } else if (!EGYPTIAN_PHONE_REGEX.test(phone)) {
    errors.phone = "يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقمًا (يبدأ بـ 01).";
  }

  if (!email) {
    errors.email = "يرجى إدخال البريد الإلكتروني.";
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = "يرجى إدخال بريد إلكتروني صحيح.";
  }

  if (!input.password) {
    errors.password = "يرجى إدخال كلمة المرور.";
  } else if (input.password.length < 8) {
    errors.password = "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.";
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = "يرجى تأكيد كلمة المرور.";
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = "كلمتا المرور غير متطابقتين.";
  }

  if (!input.terms) {
    errors.terms = "يرجى الموافقة على الشروط والأحكام وسياسة الخصوصية للمتابعة.";
  }

  return finalize(errors);
}

export function validateForgotPasswordForm(input: {
  email: string;
}): FormValidationResult<"email"> {
  const errors: Partial<Record<"email", string>> = {};
  const email = input.email.trim();

  if (!email) {
    errors.email = "يرجى إدخال البريد الإلكتروني.";
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = "يرجى إدخال بريد إلكتروني صحيح.";
  }

  return finalize(errors);
}

export function validateResetPasswordForm(input: {
  password: string;
  confirmPassword: string;
}): FormValidationResult<"password" | "confirmPassword"> {
  const errors: Partial<Record<"password" | "confirmPassword", string>> = {};

  if (!input.password) {
    errors.password = "يرجى إدخال كلمة المرور الجديدة.";
  } else if (input.password.length < 8) {
    errors.password = "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.";
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = "يرجى تأكيد كلمة المرور الجديدة.";
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = "كلمتا المرور غير متطابقتين.";
  }

  return finalize(errors);
}

export type NewShipmentField =
  | "goodsCategory"
  | "goodsDescription"
  | "supplierName"
  | "countryOfOrigin"
  | "portOfArrival"
  | "invoice";

export function validateNewShipmentForm(input: {
  goodsCategory: string;
  goodsDescription: string;
  supplierName: string;
  countryOfOrigin: string;
  portOfArrival: string;
  hasInvoice: boolean;
}): FormValidationResult<NewShipmentField> {
  const errors: Partial<Record<NewShipmentField, string>> = {};

  if (!input.goodsCategory.trim()) {
    errors.goodsCategory = "يرجى اختيار نوع الشحنة (زراعية أو صناعية).";
  }
  if (!input.goodsDescription.trim()) {
    errors.goodsDescription = "يرجى إدخال وصف مختصر للبضاعة.";
  }
  if (!input.supplierName.trim()) {
    errors.supplierName = "يرجى إدخال اسم المورد.";
  }
  if (!input.countryOfOrigin.trim()) {
    errors.countryOfOrigin = "يرجى إدخال بلد المنشأ.";
  }
  if (!input.portOfArrival.trim()) {
    errors.portOfArrival = "يرجى إدخال ميناء الوصول.";
  }
  if (!input.hasInvoice) {
    errors.invoice = "يرجى رفع الفاتورة المبدئية لإتمام إرسال طلب التخليص.";
  }

  return finalize(errors);
}
