/**
 * Tracking Feature Configuration (Server-Side)
 */

export function isPublicTrackingEnabled(): boolean {
  return Boolean(process.env.SEARATES_API_KEY?.trim());
}
