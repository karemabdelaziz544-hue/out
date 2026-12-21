/**
 * Action Error & Offline Resilience Helpers
 *
 * Ensures user-triggered server actions never crash the page to error.tsx
 * when the browser is offline or encounters a network failure, and provides
 * consistent Arabic error messages for global error toasts.
 */

export const NETWORK_OFFLINE_ERROR_AR =
  "تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.";

export const GENERIC_ACTION_ERROR_AR =
  "حدث خطأ غير متوقع أثناء تنفيذ العملية. يرجى المحاولة مرة أخرى.";

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }

  if (!error) return false;

  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message ?? "")
          : "";

  return /failed to fetch|fetch failed|networkerror|network request failed|load failed|net::err_|offline|err_internet_disconnected|connection refused|an unexpected response was received from the server/i.test(
    message,
  );
}

export function formatActionErrorAr(
  error: unknown,
  fallback = GENERIC_ACTION_ERROR_AR,
): string {
  if (isOfflineOrNetworkError(error)) {
    return NETWORK_OFFLINE_ERROR_AR;
  }
  if (error instanceof Error && error.message.trim()) {
    // Only expose Arabic / user-facing messages directly; avoid raw English runtime traces.
    if (/[\u0600-\u06FF]/.test(error.message)) {
      return error.message.trim();
    }
  }
  if (typeof error === "string" && error.trim() && /[\u0600-\u06FF]/.test(error)) {
    return error.trim();
  }
  return fallback;
}

export async function runSafeServerAction<T>(
  action: () => Promise<T>,
  options: {
    fallbackError?: string;
    onError?: (message: string, rawError: unknown) => void;
  } = {},
): Promise<{ ok: true; data: T } | { ok: false; error: string; isNetwork: boolean }> {
  try {
    const data = await action();
    return { ok: true, data };
  } catch (err) {
    const isNetwork = isOfflineOrNetworkError(err);
    const error = formatActionErrorAr(err, options.fallbackError);
    options.onError?.(error, err);
    return { ok: false, error, isNetwork };
  }
}
