/**
 * Notification Preferences Schema & Normalization
 *
 * Shared between Server Page, Server Action, and Client SettingsView.
 */

export interface NotificationPreferences {
  notifyShipmentStatus: boolean;
  notifyPricing: boolean;
  notifyInvoice: boolean;
  notifyAcid: boolean;
  notifyDocs: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  notifyShipmentStatus: true,
  notifyPricing: true,
  notifyInvoice: true,
  notifyAcid: true,
  notifyDocs: true,
};

export function normalizeNotificationPreferences(
  raw: unknown,
): NotificationPreferences {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    notifyShipmentStatus:
      typeof obj.notifyShipmentStatus === "boolean"
        ? obj.notifyShipmentStatus
        : DEFAULT_NOTIFICATION_PREFERENCES.notifyShipmentStatus,
    notifyPricing:
      typeof obj.notifyPricing === "boolean"
        ? obj.notifyPricing
        : DEFAULT_NOTIFICATION_PREFERENCES.notifyPricing,
    notifyInvoice:
      typeof obj.notifyInvoice === "boolean"
        ? obj.notifyInvoice
        : DEFAULT_NOTIFICATION_PREFERENCES.notifyInvoice,
    notifyAcid:
      typeof obj.notifyAcid === "boolean"
        ? obj.notifyAcid
        : DEFAULT_NOTIFICATION_PREFERENCES.notifyAcid,
    notifyDocs:
      typeof obj.notifyDocs === "boolean"
        ? obj.notifyDocs
        : DEFAULT_NOTIFICATION_PREFERENCES.notifyDocs,
  };
}
