export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidShipmentUuid(id: string): boolean {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

/**
 * Distinguishes an existing shipment that the signed-in user is not permitted
 * to view (`"unauthorized"`) from a shipment ID that genuinely does not exist
 * (`"not_found"`).
 */
export function resolveMissingShipmentOutcome(
  existsInDb: boolean,
): "unauthorized" | "not_found" {
  return existsInDb ? "unauthorized" : "not_found";
}
