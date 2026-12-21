import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PasswordInput } from "@/components/ui/password-input";
import { PasswordInput as ReExportedPasswordInput } from "@/components/auth/password-input";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function walkSourceFiles(dirRel: string): string[] {
  const absDir = path.join(REPO_ROOT, dirRel);
  const out: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const childRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(childRel));
    } else if (entry.isFile() && /\.(tsx?|jsx?)$/.test(entry.name)) {
      out.push(childRel);
    }
  }
  return out.sort();
}

describe("Part B1 — Shared PasswordInput & inline-end reveal toggle", () => {
  it("keeps a single canonical PasswordInput re-exported from ui and auth", () => {
    assert.equal(PasswordInput, ReExportedPasswordInput);

    const uiIndex = readRepoFile("src/components/ui/index.ts");
    assert.match(uiIndex, /export \* from "\.\/password-input";/);

    const authReExport = readRepoFile("src/components/auth/password-input.tsx");
    assert.match(authReExport, /export \{ PasswordInput, type PasswordInputProps \} from "@\/components\/ui\/password-input";/);
    assert.doesNotMatch(authReExport, /useState|<input|<button/);
  });

  it("has zero raw type='password' inputs outside src/components/ui/password-input.tsx", () => {
    const files = walkSourceFiles("src").filter(
      (rel) =>
        rel !== "src/components/ui/password-input.tsx" &&
        !rel.includes("__tests__"),
    );

    const offenders: string[] = [];
    for (const rel of files) {
      const src = readRepoFile(rel);
      if (/type\s*=\s*["']password["']/.test(src)) {
        offenders.push(rel);
      }
    }

    assert.deepEqual(offenders, [], `Found duplicate password inputs: ${offenders.join(", ")}`);
  });

  it("renders the reveal toggle button inside .password-input-wrapper after the label with a focusable aria-pressed button", () => {
    const html = renderToStaticMarkup(
      React.createElement(PasswordInput, {
        id: "password",
        name: "password",
        label: "كلمة المرور",
        placeholder: "أدخل كلمة المرور",
      }),
    );

    const labelIdx = html.indexOf("<label");
    const wrapperIdx = html.indexOf('class="password-input-wrapper"');
    const inputIdx = html.indexOf('type="password"');
    const buttonIdx = html.indexOf('class="password-toggle-btn"');
    const wrapperCloseIdx = html.indexOf("</div>", buttonIdx);

    assert.ok(labelIdx !== -1 && wrapperIdx > labelIdx, "Label must precede .password-input-wrapper");
    assert.ok(inputIdx > wrapperIdx && buttonIdx > inputIdx && wrapperCloseIdx > buttonIdx, "Input and toggle button must sit inside .password-input-wrapper");
    assert.match(html, /aria-label="إظهار كلمة المرور"/);
    assert.match(html, /aria-pressed="false"/);
    assert.doesNotMatch(html, /tabindex="-1"/i, "Toggle button must be keyboard focusable");
  });

  it("wires Eye/EyeOff toggle semantics and uses PasswordInput in login, register, and reset-password forms", () => {
    const canonical = readRepoFile("src/components/ui/password-input.tsx");
    assert.match(canonical, /showPassword \? "text" : "password"/);
    assert.match(canonical, /showPassword \? "إخفاء كلمة المرور" : "إظهار كلمة المرور"/);
    assert.match(canonical, /aria-pressed=\{showPassword\}/);
    assert.match(canonical, /<EyeOff size=\{18\}/);
    assert.match(canonical, /<Eye size=\{18\}/);

    for (const rel of [
      "src/app/(auth)/login/login-form.tsx",
      "src/app/(auth)/register/register-form.tsx",
      "src/app/(auth)/reset-password/reset-password-form.tsx",
    ]) {
      const src = readRepoFile(rel);
      assert.match(src, /<PasswordInput\b/, `${rel} must use shared PasswordInput`);
    }
  });

  it("styles .password-toggle-btn as a 44px inline-end target with matching RTL/LTR input padding", () => {
    const css = readRepoFile("src/styles/globals.css");

    const wrapperMatch = css.match(/\.password-input-wrapper\s*\{([\s\S]*?)\}/);
    assert.ok(wrapperMatch, "Missing .password-input-wrapper rule");
    assert.match(wrapperMatch[1], /position:\s*relative;/);
    assert.match(wrapperMatch[1], /display:\s*block;/);

    const btnMatch = css.match(/\.password-toggle-btn\s*\{([\s\S]*?)\}/);
    assert.ok(btnMatch, "Missing .password-toggle-btn rule");
    assert.match(btnMatch[1], /position:\s*absolute;/);
    assert.match(btnMatch[1], /inset-block:\s*0;/);
    assert.match(btnMatch[1], /inset-inline-end:\s*0;/);
    assert.match(btnMatch[1], /width:\s*44px;/);
    assert.match(btnMatch[1], /min-height:\s*44px;/);

    assert.match(
      css,
      /\.input-group \.password-input-field[\s\S]*?padding-inline-end:\s*calc\(44px \+ var\(--space-2\)\);/,
    );
    assert.match(
      css,
      /\[dir="rtl"\] \.input-group \.password-input-field\[dir="ltr"\][\s\S]*?padding-inline-start:\s*calc\(44px \+ var\(--space-2\)\);/,
    );
  });
});

describe("Part B2 — Auth pages motion, landing imagery treatment, and submit loading state", () => {
  it("reuses the landing page duotone port image backdrop inside AuthShell", () => {
    const shell = readRepoFile("src/components/auth/auth-shell.tsx");
    assert.match(shell, /className="auth-shell__backdrop"\s+aria-hidden="true"/);
    assert.match(shell, /src="\/marketing\/ports\/01\.jpg"/);
    assert.match(shell, /className="auth-shell__backdrop-img"/);
    assert.match(shell, /className="auth-shell__backdrop-tint"/);
    assert.match(shell, /className="auth-shell__backdrop-scrim"/);
    assert.match(shell, /className="auth-shell__ambient-glow"/);
  });

  it("wires AuthSubmitButton into all four auth forms with accessible loading state", () => {
    for (const rel of [
      "src/app/(auth)/login/login-form.tsx",
      "src/app/(auth)/register/register-form.tsx",
      "src/app/(auth)/forgot-password/forgot-password-form.tsx",
      "src/app/(auth)/reset-password/reset-password-form.tsx",
    ]) {
      const src = readRepoFile(rel);
      assert.match(src, /<AuthSubmitButton\b/, `${rel} must use AuthSubmitButton`);
    }

    const idleHtml = renderToStaticMarkup(
      React.createElement(
        AuthSubmitButton,
        {
          id: "test-submit",
          isLoading: false,
          loadingText: "جارٍ الإرسال...",
        } as Parameters<typeof AuthSubmitButton>[0],
        "إرسال",
      ),
    );
    assert.match(idleHtml, /aria-busy="false"/);
    assert.match(idleHtml, />إرسال</);

    const loadingHtml = renderToStaticMarkup(
      React.createElement(
        AuthSubmitButton,
        {
          id: "test-submit",
          isLoading: true,
          loadingText: "جارٍ الإرسال...",
        } as Parameters<typeof AuthSubmitButton>[0],
        "إرسال",
      ),
    );
    assert.match(loadingHtml, /disabled=""/);
    assert.match(loadingHtml, /aria-busy="true"/);
    assert.match(loadingHtml, /data-loading="true"/);
    assert.match(loadingHtml, /auth-submit__spinner/);
    assert.match(loadingHtml, />جارٍ الإرسال...</);
  });

  it("keeps entrance animations <= 600ms and disables all auth motion under prefers-reduced-motion: reduce", () => {
    const css = readRepoFile("src/styles/globals.css");

    const cardAnimMatch = css.match(/\.login-card\s*\{[\s\S]*?animation:\s*authCardEnter\s+(\d+)ms/);
    const heroAnimMatch = css.match(/\.auth-shell__hero\s*\{[\s\S]*?animation:\s*authHeroEnter\s+(\d+)ms/);

    assert.ok(cardAnimMatch, "Missing authCardEnter animation on .login-card");
    assert.ok(heroAnimMatch, "Missing authHeroEnter animation on .auth-shell__hero");
    assert.ok(Number(cardAnimMatch[1]) <= 600, `.login-card animation too slow: ${cardAnimMatch[1]}ms`);
    assert.ok(Number(heroAnimMatch[1]) <= 600, `.auth-shell__hero animation too slow: ${heroAnimMatch[1]}ms`);

    const reducedMotionStart = css.indexOf("@keyframes authSubmitShimmer");
    assert.ok(reducedMotionStart > 0, "Missing auth keyframes section");
    const reducedBlock = css.slice(reducedMotionStart);
    assert.match(
      reducedBlock,
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.login-card[\s\S]*?\.auth-shell__hero[\s\S]*?\.auth-shell__backdrop-img[\s\S]*?\.auth-shell__ambient-glow[\s\S]*?\.auth-shell__main::before[\s\S]*?\.auth-submit__spinner[\s\S]*?animation:\s*none;/,
    );
    assert.match(
      reducedBlock,
      /\.login-form__submit--loading::after\s*\{[\s\S]*?animation:\s*none;[\s\S]*?display:\s*none;/,
    );
  });
});
