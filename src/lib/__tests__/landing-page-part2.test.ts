import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  AUTHORITATIVE_STAGES_CONFIG,
  CUSTOMER_STATIONS_CONFIG,
  CUSTOMS_STAGE_DEFINITIONS,
  type AuthoritativeStageKey,
  type CustomsStageKey,
} from "@/types/journey";
import {
  landingCalculatorCopy,
  landingPortalCopy,
  landingServicesCopy,
  landingStagesCopy,
} from "@/config/landing";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";
import { LandingHero } from "@/components/marketing/landing-hero";
import { PortsStrip } from "@/components/marketing/ports-strip";
import { SiteHeader } from "@/components/marketing/site-header";

const REPO_ROOT = process.cwd();

const STAGE_KEY_TO_DB_KEY: Record<AuthoritativeStageKey, CustomsStageKey> = {
  "01_intake": "stage_1_intake",
  "02_pricing": "stage_2_pricing",
  "03_invoice_nafeza": "stage_3_nafeza_acid",
  "04_documents": "stage_4_form_46",
  "05_scouting": "stage_5_scouting",
  "06_inspection": "stage_6_inspection",
  "07_data_entry": "stage_7_data_entry",
  "08_valuation": "stage_8_valuation",
  "09_settlement": "stage_9_fees_payments",
  "10_clearance_release": "stage_10_clearance_release",
};

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("OUT landing page Part 2 — Services section", () => {
  it("renders all 5 service cards (tracking card hidden) with exact titles/bodies and no Read More buttons", () => {
    const html = renderToStaticMarkup(React.createElement(ServicesSection));
    assert.match(html, /id="services"/);
    assert.match(html, /كل ما تحتاجه الشحنة/);
    assert.match(
      html,
      /<span class="landing-section__title-tail">في مكان واحد<\/span>/,
    );
    assert.equal(
      (html.match(/class="landing-service-card"/g) || []).length,
      5,
    );
    for (const item of landingServicesCopy.items) {
      assert.ok(html.includes(item.title), `Missing service title: ${item.title}`);
      assert.ok(html.includes(item.body), `Missing service body: ${item.body}`);
    }
    assert.doesNotMatch(html, /اقرأ المزيد|Read More/i);
  });
});

describe("OUT landing page Part 2 — Ten stages section", () => {
  it("exports 10 entries numbered 01..10 matching AUTHORITATIVE_STAGES_CONFIG and CUSTOMS_STAGE_DEFINITIONS", () => {
    assert.equal(landingStagesCopy.stages.length, 10);
    assert.equal(AUTHORITATIVE_STAGES_CONFIG.length, 10);

    landingStagesCopy.stages.forEach((stage, i) => {
      const expectedNum = String(i + 1).padStart(2, "0");
      assert.equal(stage.number, expectedNum);
      const auth = AUTHORITATIVE_STAGES_CONFIG[i];
      assert.equal(stage.key, auth.key);
      assert.equal(stage.title, auth.title.replace(/^\d{2}\s*—\s*/, ""));
      const dbKey = STAGE_KEY_TO_DB_KEY[auth.key];
      assert.equal(
        stage.shortDescription,
        CUSTOMS_STAGE_DEFINITIONS[dbKey].shortDescription,
      );
    });
  });

  it("renders all 10 stages inside id=how-it-works", () => {
    const html = renderToStaticMarkup(React.createElement(StagesSection));
    assert.match(html, /id="how-it-works"/);
    assert.equal((html.match(/class="landing-stage"/g) || []).length, 10);
    for (const stage of landingStagesCopy.stages) {
      assert.ok(html.includes(stage.title), `Missing stage title: ${stage.title}`);
      assert.ok(html.includes(`>${stage.number}</span>`), `Missing number: ${stage.number}`);
    }
  });
});

describe("OUT landing page Part 2 — Customer portal section", () => {
  it("exports 7 station labels matching CUSTOMER_STATIONS_CONFIG exactly", () => {
    assert.equal(landingPortalCopy.stations.length, 7);
    assert.deepEqual(
      landingPortalCopy.stations.map((s) => s.label),
      CUSTOMER_STATIONS_CONFIG.map((s) => s.title),
    );
  });

  it("renders decorative mock with 4 completed, 1 current, 2 upcoming stations and screenshot placeholder comment", () => {
    const html = renderToStaticMarkup(React.createElement(PortalSection));
    assert.match(html, /id="portal"/);
    assert.match(html, /role="img"/);
    assert.match(
      html,
      /aria-label="نموذج توضيحي لمحطات الشحنة في بوابة العميل"/,
    );
    assert.match(html, /محطات الشحنة/);
    assert.equal(
      (html.match(/landing-station--completed/g) || []).length,
      4,
    );
    assert.equal((html.match(/landing-station--current/g) || []).length, 1);
    assert.equal((html.match(/landing-station--upcoming/g) || []).length, 2);
    assert.match(html, /href="\/login"[^>]*>ادخل على بوابة العميل</);
    assert.match(html, /href="\/register"[^>]*>أنشئ حساب جديد</);

    const src = readFile("src/components/marketing/portal-section.tsx");
    assert.match(src, /public\/marketing\/customer-portal\.png/);
    assert.match(src, /بوابة العميل في منصة OUT/);
  });
});

describe("OUT landing page Part 2 — Calculator section", () => {
  it("points primary CTA to /register and renders a non-interactive preview with 3 disabled inputs", () => {
    const html = renderToStaticMarkup(React.createElement(CalculatorSection));
    assert.match(html, /id="calculator"/);
    assert.match(html, /href="\/register"[^>]*>جرّب الحاسبة في حسابك</);
    assert.match(html, /href="\/login"[^>]*>دخول العملاء</);
    assert.doesNotMatch(html, /<form\b/);
    assert.equal((html.match(/disabled=""/g) || []).length, 3);
    assert.equal((html.match(/aria-disabled="true"/g) || []).length, 3);
    assert.equal((html.match(/tabindex="-1"/g) || []).length, 3);
    assert.match(html, /الحاسبة الكاملة متاحة داخل بوابة العميل\./);
    for (const f of landingCalculatorCopy.previewFields) {
      assert.ok(html.includes(f.label), `Missing calculator preview field: ${f.label}`);
    }
  });
});

describe("OUT landing page Part 2 — page composition and CSS invariants", () => {
  it("renders all 4 section ids, exactly one h1, and one h2 per section in order", () => {
    const pageSrc = readFile("src/app/page.tsx");
    assert.match(
      pageSrc,
      /<SiteHeader isAuthenticated=\{isAuthenticated\}\s*\/>[\s\S]*?<LandingHero\s*\/>[\s\S]*?<PortsMarquee\s*\/>[\s\S]*?<ServicesSection\s*\/>[\s\S]*?<StagesSection\s*\/>[\s\S]*?<PortalSection\s*\/>[\s\S]*?<CalculatorSection\s*\/>[\s\S]*?Part 3 sections/,
    );

    const fullHtml = renderToStaticMarkup(
      React.createElement(
        "div",
        { className: "landing-page" },
        React.createElement(SiteHeader),
        React.createElement(
          "main",
          { className: "landing-main" },
          React.createElement(LandingHero),
          React.createElement(PortsStrip),
          React.createElement(ServicesSection),
          React.createElement(StagesSection),
          React.createElement(PortalSection),
          React.createElement(CalculatorSection),
        ),
      ),
    );

    assert.equal((fullHtml.match(/<h1\b/g) || []).length, 1);
    assert.equal((fullHtml.match(/<h2\b/g) || []).length, 4);
    for (const id of ["ports", "services", "how-it-works", "portal", "calculator"]) {
      assert.ok(fullHtml.includes(`id="${id}"`), `Missing section id="${id}"`);
    }
  });

  it("defines all Part 2 CSS classes using semantic tokens and logical RTL properties only", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* Part 2 — Services, Ten Stages, Customer Portal, Calculator */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing Part 2 CSS section marker");
    const block = css.slice(idx);

    const requiredClasses = [
      ".landing-section",
      ".landing-section__head",
      ".landing-services",
      ".landing-service-card",
      ".landing-service-card__icon",
      ".landing-stages",
      ".landing-stage",
      ".landing-portal",
      ".landing-portal__mock",
      ".landing-station",
      ".landing-calc",
      ".landing-calc__preview",
    ];
    for (const cls of requiredClasses) {
      assert.ok(block.includes(cls), `Missing ${cls} in Part 2 CSS`);
    }

    assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(block, /\brgba?\s*\(/);
    assert.doesNotMatch(block, /--color-gray-(?!(?:300|900)\b)/);
    assert.doesNotMatch(
      block,
      /\b(margin-left|margin-right|padding-left|padding-right|left|right)\s*:/,
    );
  });
});
