/**
 * Client-side expiry alert synchronization helper.
 *
 * Keeps the dashboard header expiry badge and the /company page warning strip
 * strictly in sync immediately after saving/uploading/deleting a company
 * paper without requiring a full page reload.
 */

import type { HeaderExpiryAlert } from "./expiry";

export const COMPANY_EXPIRY_UPDATED_EVENT = "out:company-expiry-updated";

export function dispatchCompanyExpiryAlert(alert: HeaderExpiryAlert | null): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<HeaderExpiryAlert | null>(COMPANY_EXPIRY_UPDATED_EVENT, {
      detail: alert,
    }),
  );
}
