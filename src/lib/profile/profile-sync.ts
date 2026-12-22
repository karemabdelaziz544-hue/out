/**
 * Client-side profile display name synchronization helper.
 *
 * Keeps the dashboard header and sidebar user name/avatar immediately in sync
 * after saving account settings without requiring a full page reload.
 */

export const PROFILE_NAME_UPDATED_EVENT = "out:profile-name-updated";

export function dispatchProfileNameUpdated(fullName: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<string>(PROFILE_NAME_UPDATED_EVENT, {
      detail: fullName,
    }),
  );
}
