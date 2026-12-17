/**
 * Shared Shipment Document File Validation
 *
 * Normalizes MIME types across browsers and operating systems (including
 * `.pdf` uploads where the browser reports an empty MIME string or
 * `application/octet-stream`).
 */

export const MAX_SHIPMENT_DOCUMENT_SIZE = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const EXTENSION_TO_MIME: Record<string, (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number]> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/**
 * Resolve a valid document MIME type from `file.type` or fall back to its
 * file extension when the browser omits the MIME type or sends `application/octet-stream`.
 */
export function resolveAllowedMimeType(
  file: Pick<File, "name" | "type">,
): (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number] | null {
  const rawType = (file.type || "").trim().toLowerCase();
  if ((ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(rawType)) {
    return rawType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number];
  }

  if (!rawType || rawType === "application/octet-stream") {
    const lowerName = (file.name || "").trim().toLowerCase();
    for (const [ext, mime] of Object.entries(EXTENSION_TO_MIME)) {
      if (lowerName.endsWith(ext)) {
        return mime;
      }
    }
  }

  return null;
}

export function validateShipmentDocumentFile(
  file: Pick<File, "name" | "type" | "size"> | null | undefined,
): { valid: true; mimeType: (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number] } | { valid: false; error: string } {
  if (!file) {
    return { valid: false, error: "يرجى اختيار ملف صالح للرفع." };
  }

  if (file.size === 0) {
    return { valid: false, error: "الملف المختار فارغ (0 بايت). يرجى اختيار ملف صالح." };
  }

  if (file.size > MAX_SHIPMENT_DOCUMENT_SIZE) {
    return {
      valid: false,
      error: "حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت).",
    };
  }

  const mimeType = resolveAllowedMimeType(file);
  if (!mimeType) {
    return {
      valid: false,
      error: "نوع الملف غير مدعوم. الصيغ المقبولة هي PDF أو الصور (JPG, PNG, WebP).",
    };
  }

  return { valid: true, mimeType };
}

export function isPdfDocument(
  input?: {
    fileType?: string | null;
    mimeType?: string | null;
    fileName?: string | null;
    fileUrl?: string | null;
  } | null,
): boolean {
  if (!input) return false;
  const mime = (input.mimeType || input.fileType || "").trim().toLowerCase();
  if (mime.includes("pdf")) return true;
  const name = (input.fileName || "").trim().toLowerCase();
  if (name.endsWith(".pdf")) return true;
  const rawPath = (input.fileUrl || "").split("?")[0]?.split("#")[0]?.trim().toLowerCase() || "";
  return rawPath.endsWith(".pdf");
}

export function isImageDocument(
  input?: {
    fileType?: string | null;
    mimeType?: string | null;
    fileName?: string | null;
    fileUrl?: string | null;
  } | null,
): boolean {
  if (!input) return false;
  const mime = (input.mimeType || input.fileType || "").trim().toLowerCase();
  if (mime.startsWith("image/")) return true;
  const name = (input.fileName || "").trim().toLowerCase();
  if (/\.(jpeg|jpg|gif|png|webp|svg)$/i.test(name)) return true;
  const rawPath = (input.fileUrl || "").split("?")[0]?.split("#")[0]?.trim().toLowerCase() || "";
  return /\.(jpeg|jpg|gif|png|webp|svg)$/i.test(rawPath);
}
