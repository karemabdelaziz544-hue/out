/**
 * Document Display & Type Normalization Helpers
 *
 * Ensures consistent Arabic document type labels across admin and customer tables,
 * and replaces raw machine/storage filenames with clear human-readable Arabic titles.
 */

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  // English canonical keys
  proforma_invoice: "فاتورة مبدئية",
  preliminary_invoice: "فاتورة مبدئية",
  invoice: "فاتورة مبدئية",
  commercial_invoice: "فاتورة تجارية",
  packing_list: "قائمة التعبئة",
  bill_of_lading: "بوليصة شحن",
  certificate_of_origin: "شهادة منشأ",
  delivery_order: "إذن تسليم",
  customs_declaration: "بيان جمركي",
  commercial_registration: "السجل التجاري",
  tax_card: "البطاقة الضريبية",
  import_card: "بطاقة الاستيراد",
  vat: "شهادة القيمة المضافة",
  general: "مستند عام",
  other: "مستند عام",
  // Arabic aliases normalized to unified labels
  "الفاتورة المبدئية": "فاتورة مبدئية",
  "فاتورة مبدئية": "فاتورة مبدئية",
  "الفاتورة التجارية": "فاتورة تجارية",
  "فاتورة تجارية": "فاتورة تجارية",
  "قائمة التعبئة": "قائمة التعبئة",
  "بيان العبوة": "قائمة التعبئة",
  "بوليصة الشحن": "بوليصة شحن",
  "بوليصة شحن": "بوليصة شحن",
  "شهادة المنشأ": "شهادة منشأ",
  "شهادة منشأ": "شهادة منشأ",
  "إذن تسليم": "إذن تسليم",
  "بيان جمركي": "بيان جمركي",
  "مستند عام": "مستند عام",
};

/**
 * Normalize any English or Arabic document_type value into a unified Arabic label.
 */
export function formatDocumentTypeLabel(rawType: string | null | undefined): string {
  const trimmed = (rawType || "").trim();
  if (!trimmed) return "مستند عام";

  if (DOCUMENT_TYPE_LABELS[trimmed]) {
    return DOCUMENT_TYPE_LABELS[trimmed];
  }

  const lower = trimmed.toLowerCase();
  if (DOCUMENT_TYPE_LABELS[lower]) {
    return DOCUMENT_TYPE_LABELS[lower];
  }

  return trimmed;
}

/**
 * Find all stored `document_type` raw values (English keys and Arabic aliases)
 * whose normalized Arabic label or raw key matches the search query.
 */
export function findMatchingDocumentTypeKeys(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches = new Set<string>();
  for (const [rawKey, arLabel] of Object.entries(DOCUMENT_TYPE_LABELS)) {
    if (rawKey.toLowerCase().includes(q) || arLabel.toLowerCase().includes(q)) {
      matches.add(rawKey);
    }
  }
  return Array.from(matches);
}

/**
 * Detect machine-generated, social-media, camera, UUID, or raw storage filenames
 * (e.g. `393596534_654558853425656_3061231584951320630_n`, `1712345678_file.pdf`, UUIDs).
 */
export function isRawStorageFilename(rawTitle: string | null | undefined): boolean {
  const value = (rawTitle || "").trim();
  if (!value) return true;

  // Strip common file extension for pattern inspection
  const withoutExt = value.replace(/\.(pdf|png|jpe?g|webp|gif|docx?|xlsx?)$/i, "");

  // Contains any Arabic letters -> likely human-authored title
  if (/[\u0600-\u06FF]/.test(withoutExt)) {
    return false;
  }

  // UUID pattern
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(withoutExt)) {
    return true;
  }

  // Long numeric / underscore / hyphen blob (Facebook/WhatsApp/camera/storage hash)
  if (/^[\d_-]+[a-z]?$/i.test(withoutExt) && withoutExt.replace(/\D/g, "").length >= 6) {
    return true;
  }

  // Starts with long unix timestamp or camera prefix followed by separator
  if (/^(img|dsc|pxl|whatsapp|screenshot|scan|doc|file|\d{10,})[_-\s]/i.test(withoutExt)) {
    return true;
  }

  // Single token containing underscores/hyphens and at least 8 digits (storage slug)
  if (!/\s/.test(withoutExt) && /[_-]/.test(withoutExt) && (withoutExt.match(/\d/g) || []).length >= 8) {
    return true;
  }

  // Raw file name with extension and no spaces
  if (/\.(pdf|png|jpe?g|webp|gif|docx?|xlsx?)$/i.test(value) && !/\s/.test(value)) {
    return true;
  }

  return false;
}

/**
 * Build a clean human-readable Arabic title for a document row,
 * falling back to its normalized document type + shipment reference when the
 * stored title is blank or a raw storage filename.
 */
export function formatDocumentDisplayTitle(doc: {
  title?: string | null;
  file_name?: string | null;
  document_type?: string | null;
  shipment_number?: string | null;
}): string {
  const rawTitle = (doc.title || "").trim();
  const typeLabel = formatDocumentTypeLabel(doc.document_type);

  if (!rawTitle || isRawStorageFilename(rawTitle)) {
    return doc.shipment_number ? `${typeLabel} — ${doc.shipment_number}` : typeLabel;
  }

  return rawTitle;
}
