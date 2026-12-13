/**
 * Phone & Email Normalization Helpers for WhatsApp Intake
 *
 * Single source of truth used by both customer matching and account creation
 * so phone comparisons always agree.
 */

export interface NormalizedPhone {
  /** Digits-only format as Meta sends in `wa_id` (no leading `+`) */
  waId: string;
  /** E.164 format with leading `+` */
  e164: string;
}

/**
 * Normalize any phone number string into both Meta `wa_id` (digits only)
 * and E.164 (`+<digits>`).
 *
 * Strips whitespace, dashes, brackets, dots, and converts leading `00` to `+`.
 */
export function normalizePhone(input: string): NormalizedPhone {
  const cleaned = input
    .trim()
    .replace(/[\s\-().]/g, "");

  let digits = cleaned.replace(/^\+/, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  digits = digits.replace(/\D/g, "");

  return {
    waId: digits,
    e164: digits ? `+${digits}` : "",
  };
}

/**
 * Convert Arabic-Indic / Eastern Arabic numerals (٠-٩, ۰-۹) to ASCII digits
 * so numeric answers typed on Arabic keyboards parse cleanly.
 */
export function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٬,]/g, "")
    .replace(/٫/g, ".");
}

const STRICT_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
}

/**
 * Validate and normalize a customer email address collected via WhatsApp.
 * Rejects spaces in local part, missing dot in domain, consecutive dots,
 * and leading/trailing dots in local or domain parts.
 */
export function validateEmailAddress(raw: string): EmailValidationResult {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) {
    return { valid: false, normalized: trimmed };
  }

  if (!STRICT_EMAIL_PATTERN.test(trimmed)) {
    return { valid: false, normalized: trimmed };
  }

  const parts = trimmed.split("@");
  if (parts.length !== 2) {
    return { valid: false, normalized: trimmed };
  }

  const [local, domain] = parts;
  if (
    !local ||
    !domain ||
    /\s/.test(local) ||
    !domain.includes(".") ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    local.includes("..") ||
    domain.includes("..")
  ) {
    return { valid: false, normalized: trimmed };
  }

  return { valid: true, normalized: trimmed };
}
