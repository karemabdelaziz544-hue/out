import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  landingPortImages,
  landingPorts,
  landingServicesCopy,
} from "@/config/landing";
import { PortsMarquee } from "@/components/marketing/ports-marquee";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";
import { WhatsappSection } from "@/components/marketing/whatsapp-section";
import { FaqSection } from "@/components/marketing/faq-section";
import { FinalCtaSection } from "@/components/marketing/final-cta-section";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { ThemeProvider } from "@/components/theme/theme-provider";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("OUT landing page Catalis Part B — ports image marquee and assets", () => {
  it("renders 6 unique marquee items plus 6 aria-hidden duplicates with exact generic paths and no Egyptian port names", () => {
    const expectedSrcs = [
      "/marketing/ports/01.jpg",
      "/marketing/ports/02.jpg",
      "/marketing/ports/03.jpg",
      "/marketing/ports/04.jpg",
      "/marketing/ports/05.jpg",
      "/marketing/ports/06.jpg",
    ];
    assert.deepEqual(
      landingPortImages.map((i) => i.src),
      expectedSrcs,
    );

    const html = renderToStaticMarkup(React.createElement(PortsMarquee));
    assert.doesNotMatch(html, /id="ports"/);
    assert.doesNotMatch(html, /<h[1-6]\b/);
    assert.doesNotMatch(html, /<a\b/);
    assert.doesNotMatch(html, /الموانئ/);
    assert.doesNotMatch(html, /نعمل في موانئ/);
    assert.doesNotMatch(html, /<figcaption/);
    assert.doesNotMatch(html, /landing-ports__caption/);
    assert.doesNotMatch(html, /landing-marquee__caption/);
    assert.doesNotMatch(html, /landing-chip/);
    assert.match(html, /<div class="landing-marquee" dir="ltr">/);
    assert.doesNotMatch(html, /data-reveal/);

    const totalItems = (html.match(/<figure class="landing-marquee__item"/g) || []).length;
    assert.equal(totalItems, 12, "Expected 6 unique + 6 duplicate marquee items");

    const groupParts = html.split('<div class="landing-marquee__group"');
    assert.equal(groupParts.length, 3, "Expected 2 marquee groups");
    const firstGroup = groupParts[1];
    const duplicateGroup = groupParts[2];
    assert.doesNotMatch(firstGroup.slice(0, 40), /aria-hidden="true"/);
    assert.match(duplicateGroup.slice(0, 40), /aria-hidden="true"/);

    assert.equal((firstGroup.match(/loading="eager"/g) || []).length, 6);
    assert.equal((firstGroup.match(/loading="lazy"/g) || []).length, 0);
    assert.equal((duplicateGroup.match(/loading="lazy"/g) || []).length, 6);
    assert.equal((duplicateGroup.match(/loading="eager"/g) || []).length, 0);

    for (const item of landingPortImages) {
      assert.equal(
        (html.match(new RegExp(`src="${item.src}"`, "g")) || []).length,
        2,
        `Expected ${item.src} rendered once in each group`,
      );
      assert.equal(
        (html.match(new RegExp(`alt="${item.label}"`, "g")) || []).length,
        2,
        `Expected accessible alt text preserved for ${item.label}`,
      );
      assert.ok(
        !landingPorts.some((port) => item.label.includes(port)),
        `Generic marquee label must not name an Egyptian port: ${item.label}`,
      );
    }

    assert.equal((html.match(/dir="rtl"/g) || []).length, 12);
    assert.doesNotMatch(html, /_next\/image/);

    const css = readFile("src/styles/globals.css");
    const viewportRule = css.match(/\.landing-marquee\s*\{([^}]*)\}/);
    const trackRule = css.match(/\.landing-marquee__track\s*\{([^}]*)\}/);
    const itemRule = css.match(/\.landing-marquee__item\s*\{([^}]*)\}/);
    assert.ok(viewportRule, "Missing .landing-marquee rule");
    assert.ok(trackRule, "Missing .landing-marquee__track rule");
    assert.ok(itemRule, "Missing .landing-marquee__item rule");
    assert.match(viewportRule[1], /direction:\s*ltr;/);
    assert.match(trackRule[1], /direction:\s*ltr;/);
    assert.match(itemRule[1], /width:\s*420px;/);
    assert.match(itemRule[1], /height:\s*260px;/);
    assert.match(
      css,
      /@media\s*\(max-width:\s*1023px\)\s*\{\s*\.landing-marquee__item\s*\{[^}]*width:\s*300px;[^}]*height:\s*186px;/,
    );
    assert.match(
      css,
      /@media\s*\(max-width:\s*639px\)\s*\{\s*\.landing-marquee__item\s*\{[^}]*width:\s*260px;[^}]*height:\s*160px;/,
    );
    assert.doesNotMatch(css, /\.landing-ports__caption\b/);
    assert.doesNotMatch(css, /\.landing-marquee__caption\b/);
  });

  it("stores all 6 real JPEG files (>100 KB) and README.md with Pexels credits", () => {
    const readme = readFile("public/marketing/ports/README.md");
    const photographers = [
      "Willian Santos",
      "HOWARD HERDI",
      "Boris Dahm",
      "Stephen Leonardi",
      "Fabrizio Velez",
      "Enes Beydilli",
    ];
    for (let i = 1; i <= 6; i++) {
      const name = `${String(i).padStart(2, "0")}.jpg`;
      const absPath = path.join(REPO_ROOT, "public/marketing/ports", name);
      assert.ok(fs.existsSync(absPath), `Missing ${name}`);
      const buf = fs.readFileSync(absPath);
      assert.ok(buf.length > 100 * 1024, `${name} too small: ${buf.length} bytes`);
      assert.equal(buf[0], 0xff, `${name} invalid JPEG header byte 0`);
      assert.equal(buf[1], 0xd8, `${name} invalid JPEG header byte 1`);
      assert.equal(buf[2], 0xff, `${name} invalid JPEG header byte 2`);
      assert.ok(readme.includes(name), `README missing ${name}`);
      assert.ok(readme.includes(photographers[i - 1]), `README missing ${photographers[i - 1]}`);
    }
    assert.match(readme, /Pexels License/);
  });
});

describe("OUT landing page Catalis Part B — service cards, calculator band, and footer wordmark", () => {
  it("renders 'اعرف أكتر' pill link on every service card with the exact target href", () => {
    const expectedHrefs = [
      "#how-it-works",
      "#how-it-works",
      "#how-it-works",
      "#calculator",
      "/track",
      "#whatsapp",
    ];
    assert.deepEqual(
      landingServicesCopy.items.map((item) => item.href),
      expectedHrefs,
    );

    const html = renderToStaticMarkup(React.createElement(ServicesSection));
    const linkMatches =
      html.match(/<a class="landing-service-card__link" href="[^"]+">اعرف أكتر<\/a>/g) || [];
    assert.equal(linkMatches.length, 6);
    expectedHrefs.forEach((href, idx) => {
      assert.ok(
        linkMatches[idx].includes(`href="${href}"`),
        `Card ${idx} expected href="${href}", got ${linkMatches[idx]}`,
      );
    });
  });

  it("wraps calculator in a raised-surface band and sets footer wordmark opacity to 1", () => {
    const calcHtml = renderToStaticMarkup(React.createElement(CalculatorSection));
    assert.match(calcHtml, /class="landing-band landing-calc-band landing-section"/);

    const footerHtml = renderToStaticMarkup(React.createElement(SiteFooter));
    assert.match(
      footerHtml,
      /<span class="landing-footer__wordmark" aria-hidden="true">OUT<\/span>/,
    );

    const css = readFile("src/styles/globals.css");
    const wordmarkRule = css.match(/\.landing-footer__wordmark\s*\{([^}]*)\}/);
    assert.ok(wordmarkRule, "Missing .landing-footer__wordmark rule");
    assert.match(wordmarkRule[1], /opacity:\s*1;/);
    assert.match(wordmarkRule[1], /color:\s*var\(--color-text-primary\);/);

    const marketingBlock = css.slice(css.indexOf("/* ─── Marketing landing ─── */"));
    assert.match(
      marketingBlock,
      /:root\s*\{[^}]*--landing-surface-raised:\s*var\(--color-surface-subtle\);/,
    );
    assert.match(
      marketingBlock,
      /html\[data-theme="dark"\]\s*\{[^}]*--landing-surface-raised:\s*var\(--color-surface-raised\);/,
    );
    assert.match(
      marketingBlock,
      /\.landing-service-card\s*\{[^}]*background-color:\s*var\(--landing-surface-raised\);/,
    );
    assert.match(
      marketingBlock,
      /\.landing-calc-band\s*\{[^}]*background-color:\s*var\(--landing-surface-raised\);/,
    );
    assert.match(css, /--color-surface-subtle:\s*var\(--color-gray-100\);/);
    assert.match(css, /--color-gray-100:\s*#f3f3f3;/);
    assert.match(css, /html\[data-theme="dark"\]\s*\{[\s\S]*?--color-surface-raised:\s*#1c1c1c;/);
  });
});

describe("OUT landing page Catalis Part B — motion system and noscript fallback", () => {
  it("provides reveal-observer.tsx, mounts it in page.tsx, and includes the noscript fallback", () => {
    const observerPath = "src/components/marketing/reveal-observer.tsx";
    assert.ok(fs.existsSync(path.join(REPO_ROOT, observerPath)));
    const observerSrc = readFile(observerPath);
    assert.match(observerSrc, /"use client"/);
    assert.match(observerSrc, /prefers-reduced-motion:\s*reduce/);
    assert.match(observerSrc, /threshold:\s*0\.15/);
    assert.match(observerSrc, /rootMargin:\s*"0px 0px -8% 0px"/);
    assert.match(observerSrc, /is-visible/);
    assert.match(observerSrc, /queueMicrotask/);
    assert.match(observerSrc, /unobserve/);

    const pageSrc = readFile("src/app/page.tsx");
    assert.match(pageSrc, /<RevealObserver\s*\/>/);
    assert.match(pageSrc, /<noscript>/);
    assert.match(pageSrc, /\[data-reveal\]\{opacity:1;transform:none\}/);
  });

  it("applies data-reveal attributes across sections with stagger capped at 280ms", () => {
    const components = [
      ["services", ServicesSection],
      ["stages", StagesSection],
      ["portal", PortalSection],
      ["calculator", CalculatorSection],
      ["whatsapp", WhatsappSection],
      ["faq", FaqSection],
      ["final-cta", FinalCtaSection],
      ["footer", SiteFooter],
    ] as const;

    for (const [name, Comp] of components) {
      const html = renderToStaticMarkup(React.createElement(Comp));
      assert.match(html, /data-reveal/, `${name} missing data-reveal attributes`);
      const delays = Array.from(html.matchAll(/--reveal-delay:\s*(\d+)ms/g), (m) =>
        Number(m[1]),
      );
      for (const delay of delays) {
        assert.ok(delay <= 280, `${name} exceeded 280ms stagger cap: ${delay}ms`);
      }
    }
  });
});

describe("OUT landing page — header theme toggle", () => {
  it("renders the theme toggle button with aria-label and reuses ThemeProvider / out_theme", () => {
    const standaloneHtml = renderToStaticMarkup(React.createElement(SiteHeader));
    assert.match(standaloneHtml, /class="landing-theme-toggle"/);
    assert.match(standaloneHtml, /aria-label="تبديل الوضع الليلي"/);

    const lightHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "light" } as React.ComponentProps<typeof ThemeProvider>,
        React.createElement(SiteHeader),
      ),
    );
    assert.match(lightHtml, /aria-label="تبديل الوضع الليلي" aria-pressed="false"/);
    assert.match(lightHtml, /lucide-moon/);

    const darkHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "dark" } as React.ComponentProps<typeof ThemeProvider>,
        React.createElement(SiteHeader),
      ),
    );
    assert.match(darkHtml, /aria-label="تبديل الوضع الفاتح" aria-pressed="true"/);
    assert.match(darkHtml, /lucide-sun/);

    const layoutSrc = readFile("src/app/layout.tsx");
    assert.match(layoutSrc, /getThemeInitScript\(\)/);
    assert.match(layoutSrc, /<ThemeProvider initialCookieTheme=\{cookieTheme\}>/);
  });
});
