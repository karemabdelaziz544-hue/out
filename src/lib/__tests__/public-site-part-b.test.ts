import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CUSTOMER_STATIONS_CONFIG } from "@/types/journey";
import {
  howItWorksPageCopy,
  servicesPageCopy,
} from "@/config/public-pages";
import ServicesPage, {
  metadata as servicesMetadata,
} from "@/app/(public)/services/page";
import HowItWorksPage, {
  metadata as howItWorksMetadata,
} from "@/app/(public)/how-it-works/page";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function assertValidHeadingOrder(html: string, label: string) {
  const levels = Array.from(html.matchAll(/<h([1-6])\b/g), (m) => Number(m[1]));
  assert.equal(
    levels.filter((l) => l === 1).length,
    1,
    `${label} must have exactly one h1`,
  );
  for (let i = 1; i < levels.length; i++) {
    assert.ok(
      levels[i] <= levels[i - 1] + 1,
      `${label} skips heading level from h${levels[i - 1]} to h${levels[i]}`,
    );
  }
}

describe("Public site — /services page", () => {
  it("renders intro lead, 5 service blocks with exact copy (tracking card hidden), note on card #1, fallback /contact CTA on WhatsApp card while null, valid headings, and metadata", () => {
    assert.equal(servicesMetadata.title, "خدماتنا");
    assert.equal(
      servicesMetadata.description,
      "تخليص جمركي، ومستندات وأرقام جمركية (ACID و46)، وتقييم وتسوية، وحاسبة جمارك، ومتابعة شحنة من بوابة العميل.",
    );
    assert.equal(servicesMetadata.alternates?.canonical, "/services");
    assert.ok(servicesMetadata.openGraph);

    const html = renderToStaticMarkup(React.createElement(ServicesPage));
    assertValidHeadingOrder(html, "/services");

    assert.match(html, /<h1[^>]*>خدماتنا<\/h1>/);
    assert.ok(html.includes(servicesPageCopy.introLead));
    assert.equal(
      (html.match(/class="public-service-block"/g) || []).length,
      5,
    );
    assert.equal(
      (html.match(/class="public-service-block__bullet"/g) || []).length,
      21,
    );
    assert.ok(
      html.includes(
        "المدة بتتحدد حسب نوع البضاعة والميناء، وبنقولها لك في عرض السعر قبل ما نبدأ.",
      ),
    );
    assert.doesNotMatch(html, /href="https:\/\/wa\.me/);
    assert.doesNotMatch(html, /href="\/track"/);
    assert.doesNotMatch(html, /المتابعة والتتبع/);
    assert.match(html, /href="\/#calculator"/);

    for (const block of servicesPageCopy.blocks) {
      assert.ok(html.includes(block.title), `Missing title: ${block.title}`);
      assert.ok(html.includes(block.body), `Missing body: ${block.body}`);
      for (const bullet of block.bullets) {
        assert.ok(html.includes(bullet), `Missing bullet: ${bullet}`);
      }
    }
  });
});

describe("Public site — /how-it-works page", () => {
  it("renders intro, 7-station stepper with 14 meta rows, mapping list, notifications list, FAQ footnote, valid headings, and metadata", () => {
    assert.equal(howItWorksMetadata.title, "كيف نعمل");
    assert.equal(
      howItWorksMetadata.description,
      "سبع محطات من طلب الشحنة لحد التسليم: التسعير والموافقة، المستندات وACID و46، الإجراءات الميدانية، التقييم والتسوية، الإفراج.",
    );
    assert.equal(howItWorksMetadata.alternates?.canonical, "/how-it-works");
    assert.ok(howItWorksMetadata.openGraph);

    assert.equal(howItWorksPageCopy.stations.length, 7);
    assert.deepEqual(
      howItWorksPageCopy.stations.map((s) => [s.number, s.key, s.title]),
      CUSTOMER_STATIONS_CONFIG.map((s) => [s.number, s.key, s.title]),
    );

    const html = renderToStaticMarkup(React.createElement(HowItWorksPage));
    assertValidHeadingOrder(html, "/how-it-works");

    assert.match(html, /<h1[^>]*>كيف نعمل<\/h1>/);
    assert.ok(html.includes(howItWorksPageCopy.intro));
    assert.match(html, /<ol class="public-stepper">/);
    assert.equal(
      (html.match(/class="public-stepper__item"/g) || []).length,
      7,
    );
    assert.equal(
      (html.match(/class="public-stepper__meta-row"/g) || []).length,
      14,
    );
    assert.equal(
      (html.match(/class="public-mapping-list__row"/g) || []).length,
      7,
    );
    assert.doesNotMatch(html, /<table\b/);

    for (const station of howItWorksPageCopy.stations) {
      assert.ok(html.includes(station.title), `Missing station: ${station.title}`);
      assert.ok(html.includes(station.neededFromYou), `Missing needed: ${station.key}`);
      assert.ok(html.includes(station.visibleInAccount), `Missing visible: ${station.key}`);
    }
    for (const item of howItWorksPageCopy.notificationsSection.items) {
      assert.ok(html.includes(item), `Missing notification item: ${item}`);
    }
    assert.match(html, /href="\/faq"[^>]*>الأسئلة الشائعة</);
  });
});

describe("Public site Part B — CSS invariants", () => {
  it("keeps Part B and content-addition styles strictly on tokens and logical RTL properties", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* Public Site Sub-Pages (Part B: Services & How It Works) */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing Part B CSS marker");
    const block = css.slice(idx);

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
