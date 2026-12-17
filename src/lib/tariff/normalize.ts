/**
 * Pure Arabic Text & HS Code Normalization Helpers for Tariff Search & Import
 */

const HS_CODE_PATTERN = /^\d{2}\/\d{2}\/\d{2}\/\d{2}\/\d{2}$/;

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

/**
 * Normalizes Arabic text for pg_trgm indexing & matching:
 * - Converts Arabic-Indic digits to ASCII
 * - Strips diacritics (tashkeel) and tatweel
 * - Unifies أ إ آ ٱ -> ا
 * - Unifies ى -> ي
 * - Unifies ة -> ه
 * - Collapses repeated whitespace and trims
 */
export function normalizeArabicForTariffSearch(input: string): string {
  return normalizeDigits(input)
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(TATWEEL_REGEX, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidHsCodeFormat(code: string): boolean {
  return HS_CODE_PATTERN.test(normalizeDigits(code).trim());
}

/**
 * Attempts to turn a raw 10-digit string or dotted/dashed HS code into NN/NN/NN/NN/NN.
 * Returns null if it does not contain exactly 10 digits or already match NN/NN/NN/NN/NN.
 */
export function normalizeHsCode(code: string): string | null {
  const ascii = normalizeDigits(code).trim();
  if (HS_CODE_PATTERN.test(ascii)) return ascii;
  const digits = ascii.replace(/\D/g, "");
  if (digits.length !== 10) return null;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)}/${digits.slice(8, 10)}`;
}

export function buildTariffSearchText(code: string, descriptionAr: string): string {
  const normalizedCode = normalizeDigits(code).trim();
  const compactDigits = normalizedCode.replace(/\//g, "");
  const normalizedDesc = normalizeArabicForTariffSearch(descriptionAr);
  return `${normalizedCode} ${compactDigits} ${normalizedDesc}`.trim();
}
