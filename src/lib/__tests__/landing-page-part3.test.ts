import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  landingContact,
  landingFaqCopy,
  landingFinalCtaCopy,
  landingFooterCopy,
  landingHeaderCopy,
  landingPorts,
  landingWhatsappCopy,
} from "@/config/landing";
import { SiteHeader } from "@/components/marketing/site-header";
import { LandingHero } from "@/components/marketing/landing-hero";
import { PortsStrip } from "@/components/marketing/ports-strip";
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

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ");
}

describe("OUT landing page Part 3 — WhatsApp section", () => {
  it("links to wa.me with landingContact.whatsapp, shows 3 steps, placeholder comment, and zero visible phone digits", () => {
    assert.equal(landingWhatsappCopy.steps.length, 3);
    const html = renderToStaticMarkup(React.createElement(WhatsappSection));
    const expectedHref = `https://wa.me/${landingContact.whatsapp}`;

    assert.match(html, /id="whatsapp"/);
    assert.ok(html.includes(`href="${expectedHref}"`), "Missing wa.me href");
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /ابدأ محادثة على واتساب/);
    assert.equal((html.match(/class="landing-step"/g) || []).length, 3);

    const visibleText = stripTags(html);
    assert.doesNotMatch(visibleText, /\d{9,}/, "Visible text must not show phone digits");
    assert.ok(
      !visibleText.includes(landingContact.phone),
      "Visible text must not show placeholder phone",
    );
    assert.ok(
      !visibleText.includes(landingContact.whatsapp),
      "Visible text must not show placeholder whatsapp digits",
    );

    const src = readFile("src/components/marketing/whatsapp-section.tsx");
    assert.match(src, /Placeholder WhatsApp number/);
  });
});

describe("OUT landing page Part 3 — FAQ section", () => {
  it("renders 6 native details/summary entries with Q6 built dynamically from landingPorts", () => {
    assert.equal(landingFaqCopy.items.length, 6);
    const q6 = landingFaqCopy.items[5];
    for (const port of landingPorts) {
      assert.ok(q6.answer.includes(port), `Q6 answer missing port: ${port}`);
    }

    const html = renderToStaticMarkup(React.createElement(FaqSection));
    assert.match(html, /id="faq"/);
    assert.equal((html.match(/<details\b/g) || []).length, 6);
    assert.equal((html.match(/<summary\b/g) || []).length, 6);
    for (const item of landingFaqCopy.items) {
      assert.ok(html.includes(item.question), `Missing FAQ question: ${item.question}`);
      assert.ok(html.includes(item.answer), `Missing FAQ answer: ${item.answer}`);
    }
  });
});

describe("OUT landing page Part 3 — Final CTA section", () => {
  it("renders black CTA band with /quote pill link and no /track link", () => {
    const html = renderToStaticMarkup(React.createElement(FinalCtaSection));
    assert.match(html, /class="landing-band landing-final-cta"/);
    assert.ok(html.includes(landingFinalCtaCopy.title));
    assert.match(html, /href="\/quote"[^>]*>اطلب تسعيرة</);
    assert.doesNotMatch(html, /href="\/track"/);
  });
});

describe("OUT landing page Part 3 — Footer", () => {
  it("renders 3 link columns, copyright, aria-hidden OUT wordmark, zero emails, and zero phone numbers", () => {
    assert.deepEqual(
      landingFooterCopy.columns.map((c) => c.title),
      ["المنصة", "الخدمات", "الحساب"],
    );
    assert.equal(landingFooterCopy.copyright, "© 2026 OUT. جميع الحقوق محفوظة.");

    const html = renderToStaticMarkup(React.createElement(SiteFooter));
    assert.match(html, /<footer class="landing-footer">/);
    assert.equal((html.match(/class="landing-footer__col"/g) || []).length, 3);
    assert.match(html, /© 2026 OUT\. جميع الحقوق محفوظة\./);
    assert.match(
      html,
      /<span class="landing-footer__wordmark" aria-hidden="true">OUT<\/span>/,
    );
    assert.match(html, /href="\/login"/);
    assert.match(html, /href="\/quote"/);
    assert.doesNotMatch(html, /href="\/track"/);
    assert.doesNotMatch(html, /href="#ports"|href="\/ports"|>الموانئ</);

    assert.doesNotMatch(
      html,
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
      "Footer must not contain any email address",
    );
    const visibleText = stripTags(html);
    assert.doesNotMatch(visibleText, /\d{9,}/, "Footer must not contain any phone digits");
  });

  it("contains zero email addresses in any Part 3 marketing component", () => {
    const files = [
      "src/components/marketing/whatsapp-section.tsx",
      "src/components/marketing/faq-section.tsx",
      "src/components/marketing/final-cta-section.tsx",
      "src/components/marketing/site-footer.tsx",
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

describe("OUT landing page Part 3 — page composition and CSS polish", () => {
  it("renders skip link first, main#main, all section ids, single h1, and footer outside main", () => {
    const pageSrc = readFile("src/app/page.tsx");
    assert.match(pageSrc, /className="landing-skip-link"/);
    assert.match(pageSrc, /href="#main"/);
    assert.match(
      pageSrc,
      /<a href="#main" className="landing-skip-link">[\s\S]*?<SiteHeader isAuthenticated=\{isAuthenticated\}\s*\/>[\s\S]*?<main id="main" className="landing-main">[\s\S]*?<LandingHero\s*\/>[\s\S]*?<PortsMarquee\s*\/>[\s\S]*?<ServicesSection\s*\/>[\s\S]*?<StagesSection\s*\/>[\s\S]*?<PortalSection\s*\/>[\s\S]*?<CalculatorSection\s*\/>[\s\S]*?<WhatsappSection\s*\/>[\s\S]*?<FaqSection\s*\/>[\s\S]*?<FinalCtaSection\s*\/>[\s\S]*?<\/main>[\s\S]*?<SiteFooter\s*\/>/,
    );

    const fullHtml = renderToStaticMarkup(
      React.createElement(
        "div",
        { className: "landing-page" },
        React.createElement(
          "a",
          { href: "#main", className: "landing-skip-link" },
          landingHeaderCopy.skipToContentLabel,
        ),
        React.createElement(SiteHeader),
        React.createElement(
          "main",
          { id: "main", className: "landing-main" },
          React.createElement(LandingHero),
          React.createElement(PortsStrip),
          React.createElement(ServicesSection),
          React.createElement(StagesSection),
          React.createElement(PortalSection),
          React.createElement(CalculatorSection),
          React.createElement(WhatsappSection),
          React.createElement(FaqSection),
          React.createElement(FinalCtaSection),
        ),
        React.createElement(SiteFooter),
      ),
    );

    assert.equal((fullHtml.match(/<h1\b/g) || []).length, 1);
    for (const id of [
      "main",
      "ports",
      "services",
      "how-it-works",
      "portal",
      "calculator",
      "whatsapp",
      "faq",
    ]) {
      assert.ok(fullHtml.includes(`id="${id}"`), `Missing id="${id}"`);
    }
  });

  it("applies Section 0 hero/stages fixes and defines all Part 3 CSS rules with brand/semantic tokens and logical RTL properties", () => {
    const css = readFile("src/styles/globals.css");
    const marketingMarker = "/* ─── Marketing landing ─── */";
    const marketingIdx = css.indexOf(marketingMarker);
    assert.ok(marketingIdx > 0, "Missing Marketing landing marker");
    const marketingBlock = css.slice(marketingIdx);

    // Catalis Part A: hero title balance & clamp, band class
    assert.match(marketingBlock, /\.landing-band\s*\{/);
    assert.match(
      marketingBlock,
      /\.landing-hero__title\s*\{[^}]*font-size:\s*clamp\(2\.5rem,\s*4\.6vw,\s*4rem\);/,
    );
    assert.match(
      marketingBlock,
      /\.landing-hero__title\s*\{[^}]*max-width:\s*900px;/,
    );
    assert.match(
      marketingBlock,
      /\.landing-hero__title\s*\{[^}]*text-wrap:\s*balance;/,
    );

    // Section 0 item 2: stages uses immutable brand tokens, no sidebar tokens
    const stagesRule = marketingBlock.match(/\.landing-stages\s*\{([^}]*)\}/);
    assert.ok(stagesRule, "Missing .landing-stages rule");
    assert.match(stagesRule[1], /background-color:\s*var\(--color-black\);/);
    assert.match(stagesRule[1], /color:\s*var\(--color-white\);/);
    assert.doesNotMatch(marketingBlock, /--color-sidebar-/);

    // Part 3 CSS classes and polish
    const part3Marker =
      "/* Part 3 — WhatsApp, FAQ, Final CTA, Footer, and Page-Wide Polish */";
    const part3Idx = marketingBlock.indexOf(part3Marker);
    assert.ok(part3Idx > 0, "Missing Part 3 CSS section marker");
    const part3Block = marketingBlock.slice(part3Idx);

    for (const selector of [
      "prefers-reduced-motion: no-preference",
      "scroll-behavior: smooth;",
      "scroll-margin-top: calc(var(--space-24) + var(--space-6));",
      ".landing-skip-link",
      ".landing-whatsapp",
      ".landing-step",
      ".landing-faq",
      ".landing-faq__item",
      ".landing-faq__summary",
      ".landing-faq__icon",
      ".landing-faq__answer",
      ".landing-final-cta",
      ".landing-cta--outline-light",
      ".landing-footer",
      ".landing-footer__col",
      ".landing-footer__wordmark",
    ]) {
      assert.ok(part3Block.includes(selector), `Missing ${selector} in Part 3 CSS`);
    }

    assert.match(part3Block, /--color-brand-glow/);
    assert.doesNotMatch(part3Block, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(part3Block, /\brgba?\s*\(/);
    assert.doesNotMatch(part3Block, /--color-gray-(?!(?:300|900)\b)/);
    assert.doesNotMatch(
      part3Block,
      /\b(margin-left|margin-right|padding-left|padding-right|left|right)\s*:/,
    );
  });
});
