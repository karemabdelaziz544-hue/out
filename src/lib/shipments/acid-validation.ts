/**
 * Strict Egyptian Nafeza ACID Number Validation
 *
 * Official Egyptian Nafeza ACID numbers consist of exactly 19 ASCII digits.
 */

export const ACID_EXACT_LENGTH = 19;
export const ACID_REGEX = /^\d{19}$/;

export type AcidValidationResult =
  | { valid: true; value: string }
  | { valid: false; error: string };

export function validateAcidNumber(raw: string | null | undefined): AcidValidationResult {
  const cleaned = (raw ?? "").trim();

  if (!cleaned) {
    return {
      valid: false,
      error: "يرجى إدخال رقم ACID الصادر (19 رقمًا).",
    };
  }

  if (!ACID_REGEX.test(cleaned)) {
    return {
      valid: false,
      error: "رقم ACID غير صالح، يجب أن يتكون من 19 رقمًا بالضبط.",
    };
  }

  return { valid: true, value: cleaned };
}

export function isValidAcidNumber(raw: string | null | undefined): boolean {
  return validateAcidNumber(raw).valid;
}
