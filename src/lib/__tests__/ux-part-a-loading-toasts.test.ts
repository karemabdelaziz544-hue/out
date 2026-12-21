import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  enqueueToast,
  resolveToastDuration,
  TOAST_AUTO_DISMISS_MS,
  TOAST_MAX_STACK,
  ToastProvider,
  type ToastItem,
} from "@/components/ui/toast";
import {
  NAVIGATION_DELAY_MS,
  NavigationProgress,
} from "@/components/ui/navigation-progress";
import { SiteHeader } from "@/components/marketing/site-header";
import { ThemeProvider } from "@/components/theme/theme-provider";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function collectPages(dirRel: string): string[] {
  const absDir = path.join(REPO_ROOT, dirRel);
  const out: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const childRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectPages(childRel));
    } else if (entry.isFile() && entry.name === "page.tsx") {
      out.push(childRel);
    }
  }
  return out.sort();
}

function hasLoadingBoundary(pageRel: string): boolean {
  let current = path.dirname(pageRel);
  while (current.startsWith("src/app")) {
    if (fs.existsSync(path.join(REPO_ROOT, current, "loading.tsx"))) {
      return true;
    }
    if (current === "src/app") break;
    current = path.dirname(current);
  }
  return false;
}

describe("Part A1 — Global loading skeletons & slim top navigation progress bar", () => {
  it("provides a loading.tsx skeleton boundary for every route segment with a page.tsx", () => {
    const pages = collectPages("src/app");
    assert.ok(pages.length >= 25, `Expected app pages, found ${pages.length}`);

    for (const pageRel of pages) {
      assert.ok(
        hasLoadingBoundary(pageRel),
        `Route missing loading.tsx boundary: ${pageRel}`,
      );
    }

    const explicitLoadingFiles = [
      "src/app/loading.tsx",
      "src/app/(auth)/loading.tsx",
      "src/app/(dashboard)/loading.tsx",
      "src/app/(dashboard)/dashboard/loading.tsx",
      "src/app/(dashboard)/customers/loading.tsx",
      "src/app/(dashboard)/customers/[id]/loading.tsx",
      "src/app/(dashboard)/documents/loading.tsx",
      "src/app/(dashboard)/my-documents/loading.tsx",
      "src/app/(dashboard)/company-documents/loading.tsx",
      "src/app/(dashboard)/company-expiry/loading.tsx",
      "src/app/(dashboard)/calculator/loading.tsx",
      "src/app/(dashboard)/intake/loading.tsx",
      "src/app/(dashboard)/intake/[id]/loading.tsx",
      "src/app/(dashboard)/reports/loading.tsx",
      "src/app/(dashboard)/tasks/loading.tsx",
      "src/app/(dashboard)/team/loading.tsx",
      "src/app/(dashboard)/settings/loading.tsx",
      "src/app/(dashboard)/profile/loading.tsx",
      "src/app/track/loading.tsx",
      "src/app/unauthorized/loading.tsx",
    ];
    for (const rel of explicitLoadingFiles) {
      assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing ${rel}`);
      const content = readRepoFile(rel);
      assert.match(content, /Skeleton/, `${rel} must render a Skeleton component`);
      assert.doesNotMatch(content, /btn__spinner/, `${rel} must not use a spinner`);
    }
  });

  it("mounts NavigationProgress in RootLayout with a 150ms delay so fast navigations never flash", () => {
    assert.equal(NAVIGATION_DELAY_MS, 150);
    const layoutSrc = readRepoFile("src/app/layout.tsx");
    assert.match(layoutSrc, /<NavigationProgress\s*\/>/);

    const progressSrc = readRepoFile("src/components/ui/navigation-progress.tsx");
    assert.match(progressSrc, /NAVIGATION_DELAY_MS\s*=\s*150/);
    assert.match(progressSrc, /usePathname/);
    assert.match(progressSrc, /useSearchParams/);
    assert.match(progressSrc, /popstate/);
    assert.match(progressSrc, /clearTimeout/);

    const html = renderToStaticMarkup(React.createElement(NavigationProgress));
    assert.equal(html, "");
  });
});

describe("Part A2 — Continuous login-to-dashboard transition", () => {
  it("returns redirectTo from loginAction, renders dashboard skeleton immediately on client, and streams dashboard inside Suspense", () => {
    const actionsSrc = readRepoFile("src/lib/auth/actions.ts");
    const loginFn = actionsSrc.slice(
      actionsSrc.indexOf("export async function loginAction"),
      actionsSrc.indexOf("export async function registerAction"),
    );
    assert.match(loginFn, /redirectTo:\s*safeRedirectUrl/);
    assert.doesNotMatch(loginFn, /\bredirect\(safeRedirectUrl\)/);

    const layoutSrc = readRepoFile("src/app/layout.tsx");
    assert.match(layoutSrc, /<LoginTransitionOverlay\s*\/>/);

    const overlaySrc = readRepoFile("src/components/ui/login-transition-overlay.tsx");
    assert.match(overlaySrc, /AppShellDashboardSkeleton/);
    assert.match(overlaySrc, /login-transition-overlay/);
    assert.match(overlaySrc, /signalLoading=\{false\}/);

    const loginFormSrc = readRepoFile("src/app/(auth)/login/login-form.tsx");
    assert.match(loginFormSrc, /startLoginTransition\(target\)/);
    assert.match(loginFormSrc, /router\.replace\(target\)/);

    const dashboardPageSrc = readRepoFile("src/app/(dashboard)/dashboard/page.tsx");
    assert.match(dashboardPageSrc, /<Suspense fallback=\{<DashboardSkeleton \/>\}>/);
    assert.match(dashboardPageSrc, /DashboardContent/);

    const rootLoadingSrc = readRepoFile("src/app/loading.tsx");
    assert.match(rootLoadingSrc, /PublicPageSkeleton/);
    assert.doesNotMatch(rootLoadingSrc, /AppShellDashboardSkeleton/);
  });
});

describe("Part A3 — Global toast notification system", () => {
  it("enforces max 3 stacked, 4s auto-dismiss for success/info, and persistent error toasts", () => {
    assert.equal(TOAST_MAX_STACK, 3);
    assert.equal(TOAST_AUTO_DISMISS_MS, 4000);
    assert.equal(resolveToastDuration("success"), 4000);
    assert.equal(resolveToastDuration("info"), 4000);
    assert.equal(resolveToastDuration("error"), null);
    assert.equal(resolveToastDuration("error", 1000), null);

    let queue: ToastItem[] = [];
    for (let i = 1; i <= 5; i++) {
      queue = enqueueToast(queue, {
        id: `t-${i}`,
        variant: "success",
        message: `msg-${i}`,
        durationMs: 4000,
      });
    }
    assert.deepEqual(
      queue.map((t) => t.id),
      ["t-3", "t-4", "t-5"],
    );
  });

  it("mounts ToastProvider above every layout with RTL-safe bottom-center CSS and ARIA live semantics", () => {
    const layoutSrc = readRepoFile("src/app/layout.tsx");
    assert.match(layoutSrc, /<ToastProvider>\{children\}<\/ToastProvider>/);

    const toastSrc = readRepoFile("src/components/ui/toast.tsx");
    assert.match(toastSrc, /role=\{isError \? "alert" : "status"\}/);
    assert.match(toastSrc, /aria-live=\{isError \? "assertive" : "polite"\}/);
    assert.match(toastSrc, /aria-label="إغلاق الإشعار"/);

    const html = renderToStaticMarkup(
      React.createElement(
        ToastProvider,
        null,
        React.createElement("span", null, "content"),
      ),
    );
    assert.match(html, /class="global-toast-region"/);

    const css = readRepoFile("src/styles/globals.css");
    assert.match(css, /\.global-toast-region\s*\{[^}]*inset-block-end:\s*var\(--space-6\);/);
    assert.match(css, /\.global-toast-region\s*\{[^}]*z-index:\s*var\(--z-toast\);/);
    assert.match(css, /\.global-toast--success\s*\{/);
    assert.match(css, /\.global-toast--error\s*\{/);
    assert.match(css, /\.global-toast--info\s*\{/);
  });

  it("wires useToast across key user-triggered action components", () => {
    const wiredComponents = [
      "src/components/shipments/create-shipment-form.tsx",
      "src/components/shipments/admin-stage-detail-modal.tsx",
      "src/components/shipments/admin-shipment-details.tsx",
      "src/components/shipments/customer-stage-detail-modal.tsx",
      "src/components/shipments/shipment-details-view.tsx",
      "src/components/shipments/admin-pricing-section.tsx",
      "src/components/shipments/customer-pricing-card.tsx",
      "src/components/shipments/admin-acid-section.tsx",
      "src/components/shipments/admin-final-documents-section.tsx",
      "src/components/shipments/customer-final-documents-section.tsx",
      "src/components/shipments/admin-invoice-review-section.tsx",
      "src/components/shipments/customer-invoice-review-section.tsx",
      "src/components/company/company-form.tsx",
      "src/components/company/company-document-upload-modal.tsx",
      "src/components/company-documents/company-documents-admin-table.tsx",
      "src/components/customers/customers-table.tsx",
      "src/components/customers/customer-details-actions.tsx",
      "src/components/customers/customer-company-documents-section.tsx",
      "src/components/documents/documents-table.tsx",
      "src/components/documents/my-documents-table.tsx",
      "src/components/documents/my-documents-header.tsx",
      "src/components/documents/customer-documents-section.tsx",
      "src/components/settings/settings-view.tsx",
      "src/components/team/team-management-view.tsx",
      "src/components/whatsapp/intake-detail-view.tsx",
      "src/components/whatsapp/shipment-whatsapp-panel.tsx",
      "src/components/tariff/duty-estimate-form.tsx",
      "src/components/tasks/task-detail-modal.tsx",
      "src/components/notifications/notifications-view.tsx",
    ];
    for (const rel of wiredComponents) {
      assert.match(readRepoFile(rel), /useToast\(\)/, `${rel} is not wired to useToast()`);
    }
  });
});

describe("Part A4 — Landing theme toggle dynamic aria-label", () => {
  it("reads 'تبديل الوضع الليلي' in light theme and 'تبديل الوضع الفاتح' in dark theme", () => {
    const lightHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "light" } as React.ComponentProps<typeof ThemeProvider>,
        React.createElement(SiteHeader),
      ),
    );
    assert.match(lightHtml, /aria-label="تبديل الوضع الليلي" aria-pressed="false"/);

    const darkHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "dark" } as React.ComponentProps<typeof ThemeProvider>,
        React.createElement(SiteHeader),
      ),
    );
    assert.match(darkHtml, /aria-label="تبديل الوضع الفاتح" aria-pressed="true"/);
  });
});
