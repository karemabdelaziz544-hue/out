/**
 * Client-side unread contact messages count synchronization helper.
 *
 * Keeps the sidebar unread badge on «رسايل التواصل» immediately in sync
 * after marking a message read or deleting a message without waiting for reload.
 */

export const CONTACT_MESSAGES_UNREAD_EVENT = "out:contact-messages-unread";

export function dispatchUnreadContactMessagesCount(count: number): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<number>(CONTACT_MESSAGES_UNREAD_EVENT, {
      detail: Math.max(0, count),
    }),
  );
}
