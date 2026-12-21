import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PublicPageSkeleton } from "@/components/ui/skeleton";
import {
  PUBLIC_PREFETCH_ROUTES,
  PublicPrefetchLinks,
} from "@/components/marketing/public-prefetch-links";
import { SiteHeader } from "@/components/marketing/site-header";
import { PUBLIC_TRACKING_VISIBLE } from "@/lib/tracking/config";
import ServicesPage from "@/app/(public)/services/page";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("Public site — loading skeletons and route boundaries", () => {
  it("uses PublicPageSkeleton at root and (public) group, removes leaf loading files, and keeps dashboard skeleton isolated", () => {
    const rootLoading = readFile("src/app/loading.tsx");
    assert.match(rootLoading, /PublicPageSkeleton/);
    assert.doesNotMatch(rootLoading, /AppShellDashboardSkeleton/);

    const publicLoading = readFile("src/app/(public)/loading.tsx");
    assert.match(publicLoading, /PublicPageSkeleton/);
    assert.doesNotMatch(publicLoading, /AppShellDashboardSkeleton/);

    const dashboardLoading = readFile("src/app/(dashboard)/loading.tsx");
    assert.match(dashboardLoading, /DashboardSkeleton/);

    const leafRoutes = [
      "about",
      "contact",
      "faq",
      "how-it-works",
      "privacy",
      "quote",
      "services",
      "terms",
    ];
    for (const seg of leafRoutes) {
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, "src/app/(public)", seg, "loading.tsx")),
        false,
        `Leaf loading.tsx should be removed for ${seg}`,
      );
    }

    const html = renderToStaticMarkup(
      React.createElement(PublicPageSkeleton, { signalLoading: false }),
    );
    assert.match(html, /class="landing-page public-skel"/);
    assert.match(html, /public-skel__header/);
    assert.match(html, /public-skel__hero/);
    assert.match(html, /public-skel__grid/);
    assert.doesNotMatch(html, /app-sidebar/);
  });
});

describe("Public site — prefetch, RevealObserver, and signed-in landing page", () => {
  it("emits server-rendered prefetch links and speculationrules for all public nav routes", () => {
    const html = renderToStaticMarkup(React.createElement(PublicPrefetchLinks));
    for (const href of PUBLIC_PREFETCH_ROUTES) {
      assert.ok(
        html.includes(`rel="prefetch" href="${href}"`),
        `Missing prefetch link for ${href}`,
      );
    }
    assert.match(html, /type="speculationrules"/);
    assert.match(html, /"eagerness":"eager"/);
  });

  it("shows دخول العملاء when anonymous and لوحة التحكم when authenticated while keeping the OUT logo on /", () => {
    const anonHtml = renderToStaticMarkup(React.createElement(SiteHeader));
    assert.match(anonHtml, /href="\/login"[^>]*>دخول العملاء</);
    assert.doesNotMatch(anonHtml, /لوحة التحكم/);
    assert.match(anonHtml, /class="landing-brand"[^>]*href="\/"|href="\/"[^>]*class="landing-brand"/);

    const authHtml = renderToStaticMarkup(
      React.createElement(SiteHeader, { isAuthenticated: true }),
    );
    assert.match(authHtml, /href="\/dashboard"[^>]*>لوحة التحكم</);
    assert.doesNotMatch(authHtml, /دخول العملاء/);
    assert.match(authHtml, /class="landing-brand"[^>]*href="\/"|href="\/"[^>]*class="landing-brand"/);

    const headerSrc = readFile("src/components/marketing/site-header.tsx");
    assert.match(headerSrc, /prefetch=\{true\}/);
  });

  it("keeps signed-in users on /, skips Supabase auth RTT for anonymous public traffic, and updates RevealObserver on navigation", () => {
    const pageSrc = readFile("src/app/page.tsx");
    assert.doesNotMatch(pageSrc, /redirect\(routes\.dashboard\)/);
    assert.match(pageSrc, /getOptionalAuthUserFast\(\)/);
    assert.match(pageSrc, /<PublicPrefetchLinks\s*\/>/);
    assert.match(pageSrc, /<SiteHeader isAuthenticated=\{isAuthenticated\}\s*\/>/);

    const publicLayoutSrc = readFile("src/app/(public)/layout.tsx");
    assert.match(publicLayoutSrc, /getOptionalAuthUserFast\(\)/);
    assert.match(publicLayoutSrc, /isAuthenticated=\{Boolean\(user\)\}/);

    const proxySrc = readFile("src/proxy.ts");
    assert.match(proxySrc, /SUPABASE_AUTH_COOKIE_RE/);
    assert.match(proxySrc, /if \(!protectedPath && !isAuthRoute && !hasAuthCookie\)/);

    const observerSrc = readFile("src/components/marketing/reveal-observer.tsx");
    assert.match(observerSrc, /usePathname/);
    assert.match(observerSrc, /MutationObserver/);
    assert.match(observerSrc, /\[pathname\]/);
  });

  it("uses the shared SiteHeader with server-resolved auth state on /track and redirects /track to / while hidden", () => {
    assert.equal(PUBLIC_TRACKING_VISIBLE, false);

    const proxySrc = readFile("src/proxy.ts");
    assert.match(proxySrc, /!PUBLIC_TRACKING_VISIBLE/);
    assert.match(proxySrc, /pathname === routes\.track/);
    assert.match(proxySrc, /NextResponse\.redirect\(new URL\(routes\.home,\s*request\.url\)\)/);

    const trackPageSrc = readFile("src/app/track/page.tsx");
    assert.match(trackPageSrc, /if \(!PUBLIC_TRACKING_VISIBLE\) \{\s*redirect\(routes\.home\);\s*\}/);
    assert.match(trackPageSrc, /getOptionalAuthUserFast\(\)/);
    assert.match(trackPageSrc, /<PublicPrefetchLinks\s*\/>/);
    assert.match(trackPageSrc, /<SiteHeader isAuthenticated=\{isAuthenticated\}\s*\/>/);
    assert.doesNotMatch(trackPageSrc, /tracking-top-nav/);
    assert.doesNotMatch(trackPageSrc, /تتبع دولي/);

    const trackClientSrc = readFile("src/app/track/tracking-page-client.tsx");
    assert.doesNotMatch(trackClientSrc, /tracking-top-nav/);
    assert.doesNotMatch(trackClientSrc, /تتبع دولي/);

    assert.equal(
      (PUBLIC_PREFETCH_ROUTES as readonly string[]).includes("/track"),
      false,
    );
  });
});

describe("Public site — scroll padding, services cards, and CSS invariants", () => {
  it("groups bullets and CTA in public-service-block__bottom with no scroll-reveal lock on /services", () => {
    const html = renderToStaticMarkup(React.createElement(ServicesPage));
    assert.equal(
      (html.match(/class="public-service-block__bottom"/g) || []).length,
      5,
    );
    assert.doesNotMatch(html, /class="public-service-block"[^>]*data-reveal/);
    assert.doesNotMatch(html, /href="\/track"/);
  });

  it("enforces scroll-padding-top, dark-band badge contrast, constrained services grid, and token-only skeleton CSS", () => {
    const css = readFile("src/styles/globals.css");
    assert.match(css, /html\s*\{[\s\S]*?scroll-padding-top:\s*calc\(var\(--space-24\)\s*\+\s*var\(--space-6\)\);/);
    assert.match(css, /:is\(\.landing-hero,\s*\.landing-stages,\s*\.landing-final-cta,\s*\.public-hero,\s*\.public-metrics-band\)\s*\.landing-badge/);
    assert.match(css, /\.public-services-grid\s*\{[\s\S]*?max-width:\s*960px;[\s\S]*?margin-inline:\s*auto;/);
    assert.match(css, /\.public-service-block__bottom\s*\{[\s\S]*?margin-block-start:\s*auto;/);

    const skelMarker = "/* Public page skeleton (header + hero + content blocks) */";
    const skelIdx = css.indexOf(skelMarker);
    assert.ok(skelIdx > 0, "Missing public skeleton CSS marker");
    const skelBlock = css.slice(skelIdx);
    assert.doesNotMatch(skelBlock, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(skelBlock, /\brgba?\s*\(/);
    assert.doesNotMatch(skelBlock, /--color-gray-(?!(?:300|900)\b)/);
    assert.doesNotMatch(
      skelBlock,
      /\b(margin-left|margin-right|padding-left|padding-right|left|right)\s*:/,
    );
  });
});
