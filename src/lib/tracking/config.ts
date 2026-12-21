/**
 * Tracking Feature Configuration (Server-Side)
 */

// Flip to true once the external tracking provider is connected and funded
export const PUBLIC_TRACKING_VISIBLE = false;

export function isPublicTrackingEnabled(): boolean {
  return Boolean(
    process.env.SHIPSGO_API_TOKEN?.trim() || process.env.SEARATES_API_KEY?.trim(),
  );
}
