import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  landingContact,
  landingHeaderCopy,
  landingHeroCopy,
  landingMetadata,
  landingPorts,
} from "@/config/landing";
import { SiteHeader } from "@/components/marketing/site-header";
import { LandingHero } from "@/components/marketing/landing-hero";
import { PortsStrip } from "@/components/marketing/ports-strip";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("OUT landing page Part 1 — config and copy", () => {
  it("exports the exact ports, contact placeholders (no email), hero copy, and metadata", () => {
    assert.deepEqual(
      [...landingPorts],
      ["الإسكندرية", "الدخيلة", "دمياط", "بورسعيد", "السخنة"],
    );

    assert.equal(landingContact.phone, "01000000000");
    assert.equal(landingContact.phoneIntl, "+201000000000");
    assert.equal(landingContact.whatsapp, "201000000000");
    assert.equal("email" in landingContact, false);

    assert.equal(landingHeroCopy.eyebrow, "تخليص جمركي في الموانئ المصرية");
    assert.equal(
      landingHeroCopy.title,
      "شحنتك من الميناء لباب المصنع، على عشر مراحل واضحة",
    );
    assert.equal(
      landingHeroCopy.lead,
      "تسعير معتمد، رقم ACID، مستندات الشحنة ونموذج 46، كشف ميداني، تقييم جمركي، وتسوية مالية. كل مرحلة لها مسؤول وحالة تعرفها في أي وقت.",
    );
    assert.equal(landingHeroCopy.primaryCta.href, "/quote");
    assert.equal(landingHeroCopy.secondaryCta, undefined);

    assert.equal(
      landingMetadata.title,
      "OUT | تخليص جمركي ولوجستيات في الموانئ المصرية",
    );
    assert.match(landingMetadata.description, /عشر مراحل واضحة/);

    assert.deepEqual(
      landingHeaderCopy.navLinks.map((l) => l.href),
      ["/services", "/how-it-works", "/faq", "/about", "/contact"],
    );
  });

  it("contains zero email addresses in landing config or marketing components", () => {
    const files = [
      "src/config/landing.ts",
      "src/components/marketing/site-header.tsx",
      "src/components/marketing/landing-hero.tsx",
      "src/components/marketing/ports-strip.tsx",
      "src/app/page.tsx",
    ];
    for (const rel of files) {
      const content = readFile(rel);
      assert.doesNotMatch(
        content,
        /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
        `Unexpected email address in ${rel}`,
      );
    }
  });
});

describe("OUT landing page Part 1 — rendered components", () => {
  it("renders SiteHeader with circular OUT mark (no tagline), nav links, CTAs, and accessible mobile menu trigger", () => {
    const html = renderToStaticMarkup(React.createElement(SiteHeader));
    assert.match(html, /class="landing-header"/);
    assert.match(html, /class="landing-brand"/);
    assert.match(html, />OUT</);
    assert.doesNotMatch(html, /landing-brand__tagline/);
    assert.doesNotMatch(html, /لوجستيات وتخليص جمركي/);
    assert.match(html, /href="\/services"/);
    assert.match(html, /href="\/how-it-works"/);
    assert.match(html, /href="\/faq"/);
    assert.match(html, /href="\/about"/);
    assert.match(html, /href="\/contact"/);
    assert.match(html, /href="\/contact"/);
    assert.doesNotMatch(html, /href="\/track"/);
    assert.doesNotMatch(html, /href="#ports"/);
    assert.doesNotMatch(html, /الموانئ/);
    assert.match(html, /href="\/quote"[^>]*>اطلب تسعيرة</);
    assert.match(html, /href="\/login"[^>]*>دخول العملاء</);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /aria-controls="landing-mobile-menu"/);
  });

  it("renders LandingHero band with star badge, h1 title, lead, both CTAs, and 3 decorative cards", () => {
    const html = renderToStaticMarkup(React.createElement(LandingHero));
    assert.match(html, /class="landing-band landing-hero"/);
    assert.match(html, /class="landing-badge"/);
    assert.match(html, /landing-badge__icon/);
    assert.match(html, /تخليص جمركي في الموانئ المصرية/);
    assert.match(
      html,
      /<h1[^>]*>شحنتك من الميناء لباب المصنع، على عشر مراحل واضحة<\/h1>/,
    );
    assert.match(html, /تسعير معتمد، رقم ACID/);
    assert.match(html, /href="\/quote"[^>]*>اطلب تسعيرة لشحنتك</);
    assert.doesNotMatch(html, /href="\/track"/);
    assert.match(html, /landing-fade-up--1/);
    assert.match(html, /landing-fade-up--2/);
    assert.match(html, /landing-fade-up--3/);
    assert.match(html, /landing-hero__cards/);
  });

  it("renders PortsStrip with id=ports and all 5 Egyptian port chips", () => {
    const html = renderToStaticMarkup(React.createElement(PortsStrip));
    assert.match(html, /id="ports"/);
    assert.match(html, /نعمل في موانئ/);
    for (const port of landingPorts) {
      assert.ok(
        html.includes(`class="landing-chip">${port}</span>`),
        `Missing port chip for ${port}`,
      );
    }
  });
});

describe("OUT landing page Part 1 — route and CSS invariants", () => {
  it("keeps instant=false, robots index:false, no dashboard redirect, and passes isAuthenticated to SiteHeader in src/app/page.tsx", () => {
    const src = readFile("src/app/page.tsx");
    assert.match(src, /export const instant = false;/);
    assert.doesNotMatch(src, /redirect\(routes\.dashboard\)/);
    assert.match(src, /getOptionalAuthUserFast\(\)/);
    assert.match(src, /<PublicPrefetchLinks\s*\/>/);
    assert.match(src, /index:\s*false/);
    assert.match(src, /follow:\s*false/);
    assert.match(src, /Part 2 sections/);
    assert.match(src, /<SiteHeader isAuthenticated=\{isAuthenticated\}\s*\/>/);
    assert.match(src, /<LandingHero\s*\/>/);
    assert.match(src, /<PortsMarquee\s*\/>/);
  });

  it("defines the Marketing landing CSS block with tokens only, logical RTL properties, and reduced-motion support", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* ─── Marketing landing ─── */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing /* ─── Marketing landing ─── */ marker in globals.css");
    const block = css.slice(idx);

    const requiredSelectors = [
      "--landing-container: 1160px;",
      ".landing-container",
      ".landing-band",
      ".landing-header",
      ".landing-header--scrolled",
      ".landing-nav",
      ".landing-nav__link",
      ".landing-hero",
      ".landing-badge",
      ".landing-hero__title",
      ".landing-hero__lead",
      ".landing-hero__actions",
      ".landing-hero__cards",
      ".landing-ports",
      ".landing-theme-toggle",
      ".landing-marquee",
    ];
    for (const sel of requiredSelectors) {
      assert.ok(block.includes(sel), `Missing ${sel} in landing CSS block`);
    }

    // No hardcoded hex or rgb/rgba colors
    assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(block, /\brgba?\s*\(/);

    // No physical left/right layout properties
    assert.doesNotMatch(
      block,
      /\b(margin-left|margin-right|padding-left|padding-right|left|right)\s*:/,
    );

    // No letter-spacing on Arabic hero/lead/chip classes
    assert.match(block, /\.landing-hero__title\s*\{[\s\S]*?letter-spacing:\s*0;/);
    assert.match(block, /prefers-reduced-motion:\s*reduce/);
  });
});
