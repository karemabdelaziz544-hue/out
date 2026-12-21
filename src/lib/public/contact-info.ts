/**
 * Single source of truth for public OUT contact information.
 *
 * Keep values as `null` until real, verified details are approved.
 * While a value is `null`, public pages render a clear status label and
 * generate NO `tel:`, `mailto:`, `wa.me`, or Maps links.
 */

export interface ContactInfoConfig {
  /** International digits only, e.g. "2010..." */
  whatsappNumber: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  workingHours: string | null;
  whatsappDefaultMessage: string;
}

export const contactInfo: ContactInfoConfig = {
  whatsappNumber: null,
  phone: null,
  email: null,
  address: null,
  workingHours: null,
  whatsappDefaultMessage: "السلام عليكم، عايز أستفسر عن تخليص شحنة.",
};

export function getWhatsAppUrl(
  config: ContactInfoConfig = contactInfo,
): string | null {
  const digits = (config.whatsappNumber ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const text = encodeURIComponent(config.whatsappDefaultMessage);
  return `https://wa.me/${digits}?text=${text}`;
}

export function getPhoneHref(
  config: ContactInfoConfig = contactInfo,
): string | null {
  const raw = (config.phone ?? "").trim();
  if (!raw) return null;
  const normalized = raw.replace(/[^\d+]/g, "");
  return normalized ? `tel:${normalized}` : null;
}

export function getEmailHref(
  config: ContactInfoConfig = contactInfo,
): string | null {
  const raw = (config.email ?? "").trim();
  return raw ? `mailto:${raw}` : null;
}

export function getMapsHref(
  config: ContactInfoConfig = contactInfo,
): string | null {
  const raw = (config.address ?? "").trim();
  return raw
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(raw)}`
    : null;
}
