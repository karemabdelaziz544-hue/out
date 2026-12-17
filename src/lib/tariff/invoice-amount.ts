/**
 * Local-Only Best-Effort Invoice Amount Prefill
 *
 * Inspects a PDF invoice already stored in Supabase Storage using `pdfjs-dist`
 * to suggest an EGP goods value on the WhatsApp intake review screen.
 * Never calls any external service; returns null silently if unreadable or non-PDF.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeDigits } from "./normalize";

export interface ExtractedInvoiceAmount {
  amount: number | null;
  currency: string | null;
}

export function extractAmountFromInvoiceText(rawText: string): ExtractedInvoiceAmount {
  const text = normalizeDigits(rawText).replace(/,/g, "");

  // Look for labeled total lines in Arabic or English
  const patterns: RegExp[] = [
    /(?:grand\s*total|invoice\s*total|total\s*amount|total\s*value|cif\s*total|total|الإجمالي|الاجمالي|إجمالي\s*الفاتورة)\s*[:=\-]?\s*(?:(USD|EUR|EGP|SAR|AED|ج\.?م)\s*)?(\d+(?:\.\d{1,2})?)\s*(USD|EUR|EGP|SAR|AED|ج\.?م)?/gi,
    /(\d+(?:\.\d{1,2})?)\s*(EGP|ج\.?م|جنيه)/gi,
  ];

  for (const rx of patterns) {
    const matches = Array.from(text.matchAll(rx));
    if (matches.length > 0) {
      const last = matches[matches.length - 1];
      const numCandidate = last[2] ?? last[1];
      const currCandidate = (last[1] && !/^\d/.test(last[1]) ? last[1] : last[3] ?? last[2]) || null;
      const n = Number(numCandidate);
      if (Number.isFinite(n) && n > 0) {
        const normalizedCurr = currCandidate
          ? currCandidate.includes("ج")
            ? "EGP"
            : currCandidate.toUpperCase()
          : null;
        return { amount: n, currency: normalizedCurr };
      }
    }
  }

  return { amount: null, currency: null };
}

export async function tryExtractPreliminaryInvoiceAmount(
  storagePath: string,
  mimeType: string | null | undefined,
): Promise<ExtractedInvoiceAmount> {
  if (!storagePath) return { amount: null, currency: null };
  if (mimeType && !mimeType.toLowerCase().includes("pdf")) {
    return { amount: null, currency: null };
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from("documents").download(storagePath);
    if (error || !data) {
      return { amount: null, currency: null };
    }

    const arrayBuffer = await data.arrayBuffer();
    const uint8 = new Uint8Array(arrayBuffer);

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: uint8, useSystemFonts: true }).promise;
    const maxPages = Math.min(doc.numPages, 3);
    let combinedText = "";
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item && typeof item.str === "string") {
          combinedText += ` ${item.str}`;
        }
      }
    }

    return extractAmountFromInvoiceText(combinedText);
  } catch {
    return { amount: null, currency: null };
  }
}
