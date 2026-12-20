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
import { SiteFooter } from "@/components/marketing/site-footer";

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
    assert.match(html, /id="ports"/);
    assert.match(html, /نعمل في موانئ/);
    assert.doesNotMatch(html, /landing-chip/);

    const totalItems = (html.match(/<figure class="landing-marquee__item"/g) || []).length;
    assert.equal(totalItems, 12, "Expected 6 unique + 6 duplicate marquee items");

    const groups = html.match(/<div class="landing-marquee__group"[^>]*>/g) || [];
    assert.equal(groups.length, 2, "Expected 2 marquee groups");
    assert.doesNotMatch(groups[0], /aria-hidden="true"/);
    assert.match(groups[1], /aria-hidden="true"/);

    for (const item of landingPortImages) {
      assert.equal(
        (html.match(new RegExp(`src="${item.src}"`, "g")) || []).length,
        2,
        `Expected ${item.src} rendered once in each group`,
      );
      assert.ok(
        !landingPorts.some((port) => item.label.includes(port)),
        `Generic marquee label must not name an Egyptian port: ${item.label}`,
      );
    }

    assert.equal((html.match(/loading="lazy"/g) || []).length, 12);
    assert.equal((html.match(/dir="rtl"/g) || []).length, 12);
    assert.doesNotMatch(html, /_next\/image/);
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
      ["ports", PortsMarquee],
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
