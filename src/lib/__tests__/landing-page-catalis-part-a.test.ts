import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  landingCalculatorCopy,
  landingFaqCopy,
  landingFinalCtaCopy,
  landingHeroCardsCopy,
  landingPortalCopy,
  landingServicesCopy,
  landingStagesCopy,
  landingWhatsappCopy,
} from "@/config/landing";
import { SiteHeader } from "@/components/marketing/site-header";
import { LandingHero } from "@/components/marketing/landing-hero";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";
import { WhatsappSection } from "@/components/marketing/whatsapp-section";
import { FaqSection } from "@/components/marketing/faq-section";
import { FinalCtaSection } from "@/components/marketing/final-cta-section";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("OUT landing page Catalis Part A — bands and floating pill header", () => {
  it("applies .landing-band to Hero, Stages, Calculator, and Final CTA sections only", () => {
    const heroHtml = renderToStaticMarkup(React.createElement(LandingHero));
    const stagesHtml = renderToStaticMarkup(React.createElement(StagesSection));
    const calcHtml = renderToStaticMarkup(React.createElement(CalculatorSection));
    const finalCtaHtml = renderToStaticMarkup(React.createElement(FinalCtaSection));

    assert.match(heroHtml, /^<section class="landing-band landing-hero"/);
    assert.match(stagesHtml, /class="landing-band landing-stages"/);
    assert.match(calcHtml, /class="landing-band landing-calc-band landing-section"/);
    assert.match(finalCtaHtml, /^<section class="landing-band landing-final-cta"/);

    for (const Comp of [ServicesSection, PortalSection, WhatsappSection, FaqSection]) {
      const html = renderToStaticMarkup(React.createElement(Comp));
      assert.doesNotMatch(html, /landing-band/);
    }
  });

  it("renders floating pill header without tagline and with OUT mark inside circular brand link", () => {
    const html = renderToStaticMarkup(React.createElement(SiteHeader));
    assert.match(html, /<header class="landing-header">/);
    assert.doesNotMatch(html, /landing-header__inner/);
    assert.doesNotMatch(html, /landing-brand__tagline/);
    assert.doesNotMatch(html, /لوجستيات وتخليص جمركي/);
    assert.match(html, /class="landing-brand__name" dir="ltr">OUT<\/span>/);
    assert.match(html, /href="\/register"[^>]*>اطلب تسعيرة</);
    assert.match(html, /href="\/login"[^>]*>دخول العملاء</);
  });
});

describe("OUT landing page Catalis Part A — hero product cards", () => {
  it("renders 3 decorative CSS product cards with exact copy, sr-only description, and no invented duty result", () => {
    const html = renderToStaticMarkup(React.createElement(LandingHero));

    assert.ok(html.includes(`<p class="landing-sr-only">${landingHeroCardsCopy.srDescription}</p>`));
    assert.match(html, /<div class="landing-hero__cards" aria-hidden="true">/);
    assert.match(html, /landing-hero-card--start/);
    assert.match(html, /landing-hero-card--middle/);
    assert.match(html, /landing-hero-card--end/);

    // Card 1: Summary
    assert.ok(html.includes("ملخص شحنة"));
    assert.ok(html.includes("OUT-2026-000083"));
    assert.ok(html.includes("ميناء الإسكندرية"));
    assert.match(html, /class="landing-hero-card__track"/);
    assert.match(html, /class="landing-hero-card__fill"/);
    assert.ok(html.includes("المرحلة 05 — الكشف الميداني"));

    // Card 2: Stations (5 rows: 4 checkmarks + 1 active dot)
    assert.ok(html.includes("محطات الشحنة"));
    assert.equal(
      (html.match(/class="landing-hero-card__station-row/g) || []).length,
      5,
    );
    assert.equal(
      (html.match(/landing-hero-card__station-row--active/g) || []).length,
      1,
    );
    assert.equal(
      (html.match(/class="[^"]*landing-hero-card__check[^"]*"/g) || []).length,
      4,
    );

    // Card 3: Calculator (no computed duty result number)
    assert.ok(html.includes("حاسبة الجمارك"));
    assert.ok(html.includes("بند التعريفة 8471"));
    assert.ok(html.includes("القيمة 250,000 ج.م"));
    assert.ok(html.includes("بلد المنشأ الصين"));
    assert.ok(html.includes("تقدير فوري للرسوم"));
    assert.doesNotMatch(html, /رسوم تقديرية:\s*\d|إجمالي الرسوم:\s*\d/);
  });
});

describe("OUT landing page Catalis Part A — star badges and two-tone headings", () => {
  it("renders a .landing-badge with a Star icon in every section head", () => {
    const sections = [
      ["hero", LandingHero],
      ["services", ServicesSection],
      ["stages", StagesSection],
      ["portal", PortalSection],
      ["calculator", CalculatorSection],
      ["whatsapp", WhatsappSection],
      ["faq", FaqSection],
      ["final-cta", FinalCtaSection],
    ] as const;

    for (const [name, Comp] of sections) {
      const html = renderToStaticMarkup(React.createElement(Comp));
      assert.match(html, /class="landing-badge"/, `${name} missing .landing-badge`);
      assert.match(html, /landing-badge__icon/, `${name} missing Star icon`);
      assert.doesNotMatch(html, /landing-eyebrow/, `${name} still uses old .landing-eyebrow`);
    }
  });

  it("renders exact two-tone titleTail splits and leaves title untouched when titleTail is absent", () => {
    const expectedSplits = [
      { Comp: ServicesSection, copy: landingServicesCopy, title: "كل ما تحتاجه الشحنة", tail: "في مكان واحد" },
      { Comp: StagesSection, copy: landingStagesCopy, title: "عشر مراحل، كل واحدة لها", tail: "مسؤول وحالة" },
      { Comp: PortalSection, copy: landingPortalCopy, title: "بوابة العميل", tail: "سبع محطات بدل عشر مراحل" },
      { Comp: CalculatorSection, copy: landingCalculatorCopy, title: "اعرف التكلفة", tail: "قبل ما تشحن" },
      { Comp: WhatsappSection, copy: landingWhatsappCopy, title: "شحنك على واتساب", tail: "من أول رسالة" },
      { Comp: FaqSection, copy: landingFaqCopy, title: "أسئلة بتتكرر", tail: "قبل الشحن" },
    ] as const;

    for (const { Comp, copy, title, tail } of expectedSplits) {
      assert.equal(copy.title, title);
      assert.equal(copy.titleTail, tail);
      const html = renderToStaticMarkup(React.createElement(Comp));
      assert.ok(html.includes(title), `Missing title lead: ${title}`);
      assert.ok(
        html.includes(`<span class="landing-section__title-tail">${tail}</span>`),
        `Missing titleTail span: ${tail}`,
      );
    }

    assert.equal(landingFinalCtaCopy.titleTail, undefined);
    const finalHtml = renderToStaticMarkup(React.createElement(FinalCtaSection));
    assert.ok(finalHtml.includes(landingFinalCtaCopy.title));
    assert.doesNotMatch(finalHtml, /landing-section__title-tail/);
  });

  it("keeps Marketing landing CSS strictly on tokens, color-mix, and logical RTL properties", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* ─── Marketing landing ─── */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing Marketing landing marker");
    const block = css.slice(idx);

    assert.match(block, /\.landing-band\s*\{/);
    assert.match(block, /\.landing-header\s*\{[^}]*border-radius:\s*var\(--radius-full\);/);
    assert.match(block, /\.landing-header--scrolled\s*\{[^}]*box-shadow:\s*var\(--shadow-lg\);/);
    assert.match(block, /\.landing-badge\s*\{/);
    assert.match(block, /\.landing-hero__cards\s*\{/);
    assert.match(block, /\.landing-section__title-tail\s*\{/);
    assert.match(block, /scroll-margin-top:\s*calc\(var\(--space-24\)\s*\+\s*var\(--space-4\)\);/);

    assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(block, /\brgba?\s*\(/);
    assert.doesNotMatch(block, /--color-gray-(?!(?:300|900)\b)/);
    assert.doesNotMatch(block, /--color-sidebar-/);
    assert.doesNotMatch(
      block,
      /\b(margin-left|margin-right|padding-left|padding-right|left|right)\s*:/,
    );
  });
});
