"use client";

/**
 * Root-Level Login Transition Overlay
 *
 * Mounted in RootLayout so it persists seamlessly across the route transition
 * from /login -> /dashboard (or any post-login target) with zero blank frame.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AppShellDashboardSkeleton } from "@/components/ui/skeleton";

export const LOGIN_TRANSITION_START_EVENT = "out:login-transition-start";
export const LOGIN_TRANSITION_CANCEL_EVENT = "out:login-transition-cancel";
const LOGIN_TRANSITION_SAFETY_MS = 15000;

interface LoginTransitionDetail {
  target: string;
}

export function startLoginTransition(target: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<LoginTransitionDetail>(LOGIN_TRANSITION_START_EVENT, {
        detail: { target },
      }),
    );
  }
}

export function cancelLoginTransition(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOGIN_TRANSITION_CANCEL_EVENT));
  }
}

function normalizePathname(raw: string): string {
  try {
    return new URL(raw, "http://localhost").pathname;
  } catch {
    return raw.split("?")[0] || "/";
  }
}

function LoginTransitionOverlayInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentRouteKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [active, setActive] = useState(false);
  const startPathnameRef = useRef<string | null>(null);
  const targetPathnameRef = useRef<string | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissRafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (dismissRafRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(dismissRafRef.current);
      dismissRafRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimers();
    startPathnameRef.current = null;
    targetPathnameRef.current = null;
    setActive(false);
  }, [clearTimers]);

  useEffect(() => {
    const onStart = (event: Event) => {
      const detail = (event as CustomEvent<LoginTransitionDetail>).detail;
      clearTimers();
      startPathnameRef.current = window.location.pathname;
      targetPathnameRef.current = detail?.target ? normalizePathname(detail.target) : null;
      setActive(true);
      safetyTimerRef.current = setTimeout(() => {
        hide();
      }, LOGIN_TRANSITION_SAFETY_MS);
    };

    const onCancel = () => {
      hide();
    };

    window.addEventListener(LOGIN_TRANSITION_START_EVENT, onStart);
    window.addEventListener(LOGIN_TRANSITION_CANCEL_EVENT, onCancel);

    return () => {
      window.removeEventListener(LOGIN_TRANSITION_START_EVENT, onStart);
      window.removeEventListener(LOGIN_TRANSITION_CANCEL_EVENT, onCancel);
      clearTimers();
    };
  }, [clearTimers, hide]);

  useEffect(() => {
    if (!active) return;

    const startPath = startPathnameRef.current;
    const targetPath = targetPathnameRef.current;
    const leftOrigin = startPath !== null && pathname !== startPath;
    const reachedTarget = targetPath !== null && pathname === targetPath;

    if (!leftOrigin && !reachedTarget) return;

    // Wait until the destination shell has actually rendered into the DOM
    // before removing the persistent skeleton overlay.
    let attempts = 0;
    const checkDestinationReady = () => {
      attempts += 1;
      const hasShell = Array.from(
        document.querySelectorAll(".app-shell__content, .dashboard-content, main"),
      ).some((el) => !el.closest(".login-transition-overlay"));
      if (hasShell || attempts >= 20) {
        dismissRafRef.current = requestAnimationFrame(() => {
          hide();
        });
        return;
      }
      dismissTimerRef.current = setTimeout(checkDestinationReady, 30);
    };

    dismissRafRef.current = requestAnimationFrame(checkDestinationReady);

    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      if (dismissRafRef.current !== null) {
        cancelAnimationFrame(dismissRafRef.current);
        dismissRafRef.current = null;
      }
    };
  }, [active, pathname, currentRouteKey, hide]);

  if (!active) return null;

  return (
    <div
      className="login-transition-overlay"
      role="status"
      aria-live="polite"
      aria-label="جاري تحميل لوحة التحكم"
    >
      <AppShellDashboardSkeleton signalLoading={false} />
    </div>
  );
}

export function LoginTransitionOverlay() {
  return (
    <Suspense fallback={null}>
      <LoginTransitionOverlayInner />
    </Suspense>
  );
}
