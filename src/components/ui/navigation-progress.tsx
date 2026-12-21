"use client";

/**
 * Global Slim Top Navigation Progress Bar
 *
 * Appears only after 150ms so fast client-side navigations never flash.
 * Stays alive across Next.js App Router `loading.tsx` boundaries via
 * `<RouteLoadingSignal />`, and covers internal <Link> / <a> transitions,
 * popstate, and programmatic triggers via `triggerNavigationProgress()`.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export const NAVIGATION_DELAY_MS = 150;
export const NAVIGATION_START_EVENT = "out:nav-start";
export const ROUTE_LOADING_START_EVENT = "out:route-loading-start";
export const ROUTE_LOADING_END_EVENT = "out:route-loading-end";
const NAVIGATION_SAFETY_RESET_MS = 12000;

export function triggerNavigationProgress(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NAVIGATION_START_EVENT));
  }
}

/**
 * Mounted inside page-level skeleton boundaries (`loading.tsx` / Suspense fallbacks)
 * so NavigationProgress knows a route segment is actively streaming and does not
 * cancel its 150ms timer prematurely when `pathname` updates.
 */
export function RouteLoadingSignal() {
  useEffect(() => {
    window.dispatchEvent(new Event(ROUTE_LOADING_START_EVENT));
    return () => {
      window.dispatchEvent(new Event(ROUTE_LOADING_END_EVENT));
    };
  }, []);

  return null;
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trickleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRafRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const loadingCountRef = useRef(0);
  const prevRouteRef = useRef(routeKey);

  const clearTimers = useCallback(() => {
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (trickleTimerRef.current) {
      clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (settleRafRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(settleRafRef.current);
      settleRafRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    clearTimers();
    if (!activeRef.current) return;
    activeRef.current = false;
    setProgress(100);
    finishTimerRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 180);
  }, [clearTimers]);

  const start = useCallback(() => {
    // If already running (e.g. click fired start() and then RouteLoadingSignal mounted),
    // keep the existing timer/progress so we never reset the 150ms delay back to zero.
    if (activeRef.current) return;
    clearTimers();
    activeRef.current = true;
    setVisible(false);
    setProgress(0);

    delayTimerRef.current = setTimeout(() => {
      if (!activeRef.current) return;
      setVisible(true);
      setProgress(18);
      trickleTimerRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 85) return prev;
          const step = prev < 45 ? 10 : prev < 70 ? 5 : 2;
          return Math.min(85, prev + step);
        });
      }, 260);
    }, NAVIGATION_DELAY_MS);

    safetyTimerRef.current = setTimeout(() => {
      loadingCountRef.current = 0;
      finish();
    }, NAVIGATION_SAFETY_RESET_MS);
  }, [clearTimers, finish]);

  // Complete progress bar when route settles AND no loading.tsx boundary is active
  useEffect(() => {
    if (prevRouteRef.current !== routeKey) {
      prevRouteRef.current = routeKey;
      if (settleRafRef.current !== null) {
        cancelAnimationFrame(settleRafRef.current);
      }
      settleRafRef.current = requestAnimationFrame(() => {
        settleRafRef.current = null;
        if (loadingCountRef.current === 0) {
          finish();
        }
      });
    }
  }, [routeKey, finish]);

  // Global link click, popstate, manual trigger, and loading-boundary listeners
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }

      let destination: URL;
      try {
        destination = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (destination.origin !== window.location.origin) return;

      const currentPath = `${window.location.pathname}${window.location.search}`;
      const nextPath = `${destination.pathname}${destination.search}`;
      if (currentPath === nextPath) return;

      start();
    };

    const handlePopState = () => {
      start();
    };

    const handleManualStart = () => {
      start();
    };

    const handleRouteLoadingStart = () => {
      loadingCountRef.current += 1;
      if (!activeRef.current) {
        start();
      }
    };

    const handleRouteLoadingEnd = () => {
      loadingCountRef.current = Math.max(0, loadingCountRef.current - 1);
      if (loadingCountRef.current === 0 && activeRef.current) {
        finish();
      }
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener(NAVIGATION_START_EVENT, handleManualStart);
    window.addEventListener(ROUTE_LOADING_START_EVENT, handleRouteLoadingStart);
    window.addEventListener(ROUTE_LOADING_END_EVENT, handleRouteLoadingEnd);

    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener(NAVIGATION_START_EVENT, handleManualStart);
      window.removeEventListener(ROUTE_LOADING_START_EVENT, handleRouteLoadingStart);
      window.removeEventListener(ROUTE_LOADING_END_EVENT, handleRouteLoadingEnd);
      clearTimers();
    };
  }, [start, finish, clearTimers]);

  if (!visible) return null;

  return (
    <div
      className="nav-progress"
      role="progressbar"
      aria-label="جاري تحميل الصفحة"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
    >
      <div className="nav-progress__bar" style={{ width: `${progress}%` }} />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
