"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  buildThemeCookieString,
  parseThemeCookie,
  THEME_COOKIE_NAME,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  isHydrated: boolean;
  setTheme: (next: ResolvedTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_EVENT = "out-theme-change";

function readExplicitCookie(): ResolvedTheme | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${THEME_COOKIE_NAME}=(light|dark)(?:;|$)`),
  );
  return parseThemeCookie(match?.[1]);
}

function readExplicitStorage(): ResolvedTheme | null {
  if (typeof window === "undefined") return null;
  try {
    return parseThemeCookie(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function getSystemResolvedTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyThemeToDocument(
  theme: ResolvedTheme,
  source: "explicit" | "system",
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeSource = source;
  root.style.colorScheme = theme;
}

function subscribeTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");

  const handleStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) {
      const explicit = parseThemeCookie(e.newValue);
      if (explicit) {
        applyThemeToDocument(explicit, "explicit");
        document.cookie = buildThemeCookieString(explicit);
      }
      callback();
    }
  };

  const handleMediaChange = () => {
    const explicit = readExplicitCookie() ?? readExplicitStorage();
    if (!explicit) {
      applyThemeToDocument(getSystemResolvedTheme(), "system");
      callback();
    }
  };

  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  media?.addEventListener("change", handleMediaChange);

  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
    media?.removeEventListener("change", handleMediaChange);
  };
}

function getClientSnapshot(): string {
  const explicit = readExplicitCookie() ?? readExplicitStorage();
  if (explicit) {
    return `${explicit}:explicit`;
  }
  const domTheme =
    typeof document !== "undefined"
      ? parseThemeCookie(document.documentElement.dataset.theme)
      : null;
  return `${domTheme ?? getSystemResolvedTheme()}:system`;
}

const subscribeHydrated = () => () => {};
const getHydratedClient = () => true;
const getHydratedServer = () => false;

export function ThemeProvider({
  initialCookieTheme = null,
  children,
}: {
  initialCookieTheme?: ResolvedTheme | null;
  children: React.ReactNode;
}) {
  const isHydrated = useSyncExternalStore(
    subscribeHydrated,
    getHydratedClient,
    getHydratedServer,
  );

  const serverSnapshot = initialCookieTheme
    ? `${initialCookieTheme}:explicit`
    : "light:system";

  const snapshot = useSyncExternalStore(
    subscribeTheme,
    getClientSnapshot,
    () => serverSnapshot,
  );

  const [resolvedPart, sourcePart] = snapshot.split(":");
  const resolvedTheme: ResolvedTheme =
    resolvedPart === "dark" ? "dark" : "light";
  const preference: ThemePreference =
    sourcePart === "explicit" ? resolvedTheme : "system";

  useEffect(() => {
    const source = sourcePart === "explicit" ? "explicit" : "system";
    applyThemeToDocument(resolvedTheme, source);
    if (source === "explicit") {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, resolvedTheme);
        document.cookie = buildThemeCookieString(resolvedTheme);
      } catch {
        // ignore storage errors
      }
    }
  }, [resolvedTheme, sourcePart]);

  const setTheme = useCallback((next: ResolvedTheme) => {
    applyThemeToDocument(next, "explicit");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      document.cookie = buildThemeCookieString(next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const toggleTheme = useCallback(() => {
    const current = getClientSnapshot().startsWith("dark:") ? "dark" : "light";
    setTheme(current === "dark" ? "light" : "dark");
  }, [setTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, isHydrated, setTheme, toggleTheme }),
    [preference, resolvedTheme, isHydrated, setTheme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}

export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
