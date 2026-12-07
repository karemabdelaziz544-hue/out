/**
 * Validation helper for Egyptian Customs Form 46 (رقم 46 الجمركي)
 */

export type Form46ValidationResult =
  | { valid: true; value: string }
  | { valid: false; error: string };

export function validateForm46Number(raw: string | null | undefined): Form46ValidationResult {
  const cleaned = (raw ?? "").trim();

  if (!cleaned) {
    return {
      valid: false,
      error: "يرجى إدخال رقم 46 الجمركي.",
    };
  }

  if (cleaned.length < 3) {
    return {
      valid: false,
      error: "رقم 46 الجمركي قصير جدًا، يرجى إدخال الرقم الرسمي كاملاً.",
    };
  }

  if (cleaned.length > 50) {
    return {
      valid: false,
      error: "رقم 46 الجمركي يتجاوز الحد الأقصى المسموح به (50 حرفًا).",
    };
  }

  if (!/^[A-Za-z0-9\-/\s]+$/.test(cleaned)) {
    return {
      valid: false,
      error: "رقم 46 الجمركي يجب أن يحتوي على أرقام أو أحرف إنجليزية وشرطات فقط.",
    };
  }

  return { valid: true, value: cleaned };
}
