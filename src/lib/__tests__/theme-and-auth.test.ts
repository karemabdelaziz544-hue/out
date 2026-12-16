import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildThemeCookieString,
  getThemeInitScript,
  parseThemeCookie,
  THEME_COOKIE_NAME,
} from "../theme";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("Dark & Light Theme Tokens, Persistence & Rebuilt Auth Pages", () => {
  it("parses theme cookie strictly and builds persistent cookie header string", () => {
    assert.equal(parseThemeCookie("light"), "light");
    assert.equal(parseThemeCookie("dark"), "dark");
    assert.equal(parseThemeCookie("invalid"), null);
    assert.equal(parseThemeCookie(null), null);
    assert.equal(parseThemeCookie(undefined), null);

    const cookie = buildThemeCookieString("dark");
    assert.ok(cookie.startsWith(`${THEME_COOKIE_NAME}=dark;`));
    assert.ok(cookie.includes("Path=/"));
    assert.ok(cookie.includes("SameSite=Lax"));

    const script = getThemeInitScript();
    assert.ok(script.includes(THEME_COOKIE_NAME));
    assert.ok(script.includes("prefers-color-scheme: dark"));
    assert.ok(script.includes("dataset.theme"));
  });

  it("preserves light :root tokens and adds html[data-theme='dark'] semantic/state overrides + reduced-motion rule", () => {
    const css = readRepoFile("src/styles/globals.css");

    // Light :root tokens preserved
    assert.match(css, /:root\s*\{[\s\S]*?--color-black:\s*#0a0a0a;/);
    assert.match(css, /:root\s*\{[\s\S]*?--color-background:\s*var\(--color-white\);/);
    assert.match(css, /:root\s*\{[\s\S]*?--color-surface:\s*#ffffff;/);

    // State tokens defined in both themes
    for (const token of [
      "--color-success:",
      "--color-warning:",
      "--color-danger:",
      "--color-info:",
    ]) {
      assert.ok(css.includes(token), `Missing state token ${token}`);
    }

    // Dark semantic overrides
    assert.match(css, /html\[data-theme="dark"\]\s*\{[\s\S]*?--color-background:\s*#0a0a0a;/);
    assert.match(css, /html\[data-theme="dark"\]\s*\{[\s\S]*?--color-surface:\s*#141414;/);
    assert.match(css, /html\[data-theme="dark"\]\s*\{[\s\S]*?--color-text-primary:\s*#f5f5f5;/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it("renders cookie-based theme on SSR in root layout and embeds synchronous init script before paint", () => {
    const layout = readRepoFile("src/app/layout.tsx");
    assert.match(layout, /parseThemeCookie/);
    assert.match(layout, /data-theme=\{cookieTheme \?\? undefined\}/);
    assert.match(layout, /getThemeInitScript\(\)/);
    assert.match(layout, /<ThemeProvider initialCookieTheme=\{cookieTheme\}>/);
  });

  it("wires Arabic accessible ThemeToggle into dashboard header and all four auth pages via AuthShell", () => {
    const header = readRepoFile("src/components/layout/header.tsx");
    assert.match(header, /<ThemeToggle variant="icon"/);

    const authShell = readRepoFile("src/components/auth/auth-shell.tsx");
    assert.match(authShell, /<ThemeToggle variant="pill"/);

    for (const pagePath of [
      "src/app/(auth)/login/page.tsx",
      "src/app/(auth)/register/page.tsx",
      "src/app/(auth)/forgot-password/page.tsx",
      "src/app/(auth)/reset-password/page.tsx",
    ]) {
      const src = readRepoFile(pagePath);
      assert.match(src, /<AuthShell\b/, `${pagePath} should render inside AuthShell`);
    }

    const toggle = readRepoFile("src/components/theme/theme-toggle.tsx");
    assert.match(toggle, /التبديل إلى الوضع الفاتح/);
    assert.match(toggle, /التبديل إلى الوضع الداكن/);
  });
});
