"use client";

/**
 * Global Toast Notification System
 *
 * Single application-wide toast provider rendered above every layout.
 * - Variants: success (4s auto-dismiss), info (4s auto-dismiss), error (persists until dismissed)
 * - Max 3 stacked toasts (oldest evicted)
 * - Bottom-center RTL-safe container using semantic/state design tokens only
 * - Accessible: aria-live="polite" / role="status" for success & info,
 *   aria-live="assertive" / role="alert" for errors
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  durationMs: number | null;
}

export interface ToastOptions {
  variant?: ToastVariant;
  durationMs?: number | null;
}

export interface ToastContextValue {
  toast: (message: string, options?: ToastOptions) => string;
  success: (message: string, durationMs?: number) => string;
  error: (message: string) => string;
  info: (message: string, durationMs?: number) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const TOAST_AUTO_DISMISS_MS = 4000;
export const TOAST_MAX_STACK = 3;
const TOAST_DEDUPE_WINDOW_MS = 300;

const NOOP_TOAST_CONTEXT: ToastContextValue = {
  toast: () => "",
  success: () => "",
  error: () => "",
  info: () => "",
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function enqueueToast(
  current: ToastItem[],
  item: ToastItem,
  maxStack = TOAST_MAX_STACK,
): ToastItem[] {
  const next = [...current, item];
  if (next.length > maxStack) {
    return next.slice(next.length - maxStack);
  }
  return next;
}

export function resolveToastDuration(
  variant: ToastVariant,
  override?: number | null,
): number | null {
  if (variant === "error") {
    return null;
  }
  if (override !== undefined) {
    return override;
  }
  return TOAST_AUTO_DISMISS_MS;
}

function renderToastIcon(variant: ToastVariant) {
  switch (variant) {
    case "success":
      return <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />;
    case "error":
      return <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />;
    case "info":
      return <Info size={18} strokeWidth={2} aria-hidden="true" />;
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const counterRef = useRef(0);
  const lastFiredRef = useRef<{ key: string; at: number } | null>(null);

  const dismiss = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setItems([]);
  }, []);

  const toast = useCallback(
    (message: string, options?: ToastOptions): string => {
      const trimmed = message.trim();
      if (!trimmed) return "";

      const variant: ToastVariant = options?.variant ?? "info";
      const dedupeKey = `${variant}:${trimmed}`;
      const now = Date.now();
      if (
        lastFiredRef.current &&
        lastFiredRef.current.key === dedupeKey &&
        now - lastFiredRef.current.at < TOAST_DEDUPE_WINDOW_MS
      ) {
        return "";
      }
      lastFiredRef.current = { key: dedupeKey, at: now };

      counterRef.current += 1;
      const id = `toast-${now}-${counterRef.current}`;
      const durationMs = resolveToastDuration(variant, options?.durationMs);
      const item: ToastItem = { id, variant, message: trimmed, durationMs };

      setItems((prev) => {
        const next = enqueueToast(prev, item, TOAST_MAX_STACK);
        const keptIds = new Set(next.map((entry) => entry.id));
        for (const [timerId, timer] of timersRef.current.entries()) {
          if (!keptIds.has(timerId)) {
            clearTimeout(timer);
            timersRef.current.delete(timerId);
          }
        }
        return next;
      });

      if (durationMs !== null && durationMs > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss],
  );

  const success = useCallback(
    (message: string, durationMs?: number) =>
      toast(message, { variant: "success", durationMs }),
    [toast],
  );

  const error = useCallback(
    (message: string) => toast(message, { variant: "error", durationMs: null }),
    [toast],
  );

  const info = useCallback(
    (message: string, durationMs?: number) =>
      toast(message, { variant: "info", durationMs }),
    [toast],
  );

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach((timer) => clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toast, success, error, info, dismiss, clear }),
    [toast, success, error, info, dismiss, clear],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="global-toast-region" aria-label="الإشعارات">
        {items.map((item) => {
          const isError = item.variant === "error";
          return (
            <div
              key={item.id}
              className={`global-toast global-toast--${item.variant}`}
              role={isError ? "alert" : "status"}
              aria-live={isError ? "assertive" : "polite"}
              aria-atomic="true"
            >
              <span className="global-toast__icon">{renderToastIcon(item.variant)}</span>
              <span className="global-toast__message">{item.message}</span>
              <button
                type="button"
                className="global-toast__close"
                onClick={() => dismiss(item.id)}
                aria-label="إغلاق الإشعار"
              >
                <X size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  return ctx ?? NOOP_TOAST_CONTEXT;
}
