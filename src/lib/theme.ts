/**
 * Theme Configuration, Persistence & First-Paint Init Script
 *
 * - Default follows operating system (`prefers-color-scheme: dark`)
 * - Explicit toggle sets `out_theme` cookie + localStorage so SSR & new tabs agree
 * - Synchronous inline head script prevents flash of wrong theme before first paint
 */

export const THEME_COOKIE_NAME = "out_theme";
export const THEME_STORAGE_KEY = "out_theme";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export function parseThemeCookie(
  value: string | undefined | null,
): ResolvedTheme | null {
  if (value === "light" || value === "dark") {
    return value;
  }
  return null;
}

export function buildThemeCookieString(theme: ResolvedTheme): string {
  return `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/**
 * Returns a synchronous self-contained script executed inside <head>
 * before first paint to align `data-theme`, `data-theme-source`, and `colorScheme`
 * across cookie, localStorage, and OS preference without flashing.
 */
export function getThemeInitScript(): string {
  return `(function(){try{var d=document.documentElement;var m=document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE_NAME}=(light|dark)(?:;|$)/);var t=m?m[1]:null;var s=t?"explicit":"system";if(!t){try{var ls=window.localStorage.getItem("${THEME_STORAGE_KEY}");if(ls==="light"||ls==="dark"){t=ls;s="explicit";document.cookie="${THEME_COOKIE_NAME}="+ls+"; Path=/; Max-Age=31536000; SameSite=Lax";}}catch(e){}}if(!t){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}d.dataset.theme=t;d.dataset.themeSource=s;d.style.colorScheme=t;}catch(e){}})();`;
}
