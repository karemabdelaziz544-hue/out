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

describe("Public site Part B — /services page", () => {
  it("renders hero, all 4 service blocks with exact Arabic copy, 12 bullets, /quote links, closing CTA, and metadata", () => {
    assert.equal(servicesMetadata.title, "خدماتنا");
    assert.ok(
      typeof servicesMetadata.description === "string" &&
        servicesMetadata.description.length > 20,
    );

    const html = renderToStaticMarkup(React.createElement(ServicesPage));
    assert.match(html, /<h1[^>]*>خدماتنا<\/h1>/);
    assert.ok(
      html.includes("من أول المستند لحد الإفراج، إحنا ماسكين الرحلة كلها."),
    );

    assert.equal(
      (html.match(/class="public-service-block"/g) || []).length,
      4,
    );
    assert.equal(
      (html.match(/class="public-service-block__bullet"/g) || []).length,
      12,
    );
    assert.equal(
      (html.match(/class="public-service-block__cta" href="\/quote"/g) || [])
        .length,
      4,
    );

    for (const block of servicesPageCopy.blocks) {
      assert.ok(html.includes(block.title), `Missing title: ${block.title}`);
      assert.ok(html.includes(block.body), `Missing body: ${block.body}`);
      for (const bullet of block.bullets) {
        assert.ok(html.includes(bullet), `Missing bullet: ${bullet}`);
      }
    }

    assert.match(html, /href="\/quote"/);
    assert.match(html, /href="\/contact"/);
  });
});

describe("Public site Part B — /how-it-works page", () => {
  it("renders 7-station vertical stepper using exact CUSTOMER_STATIONS_CONFIG titles, descriptions, closing CTA, and metadata", () => {
    assert.equal(howItWorksMetadata.title, "كيف نعمل");
    assert.ok(
      typeof howItWorksMetadata.description === "string" &&
        howItWorksMetadata.description.length > 20,
    );

    assert.equal(howItWorksPageCopy.stations.length, 7);
    assert.deepEqual(
      howItWorksPageCopy.stations.map((s) => [s.number, s.key, s.title]),
      CUSTOMER_STATIONS_CONFIG.map((s) => [s.number, s.key, s.title]),
    );

    const html = renderToStaticMarkup(React.createElement(HowItWorksPage));
    assert.match(html, /<h1[^>]*>كيف نعمل<\/h1>/);
    assert.ok(html.includes("سبع محطات من طلب الشحنة لحد التسليم."));
    assert.match(html, /<ol class="public-stepper">/);
    assert.equal(
      (html.match(/class="public-stepper__item"/g) || []).length,
      7,
    );

    for (const station of howItWorksPageCopy.stations) {
      assert.ok(
        html.includes(`>${station.number}</span>`),
        `Missing number: ${station.number}`,
      );
      assert.ok(
        html.includes(station.title),
        `Missing station title: ${station.title}`,
      );
      assert.ok(
        html.includes(station.description),
        `Missing station description: ${station.description}`,
      );
    }

    assert.match(html, /href="\/quote"/);
    assert.match(html, /href="\/contact"/);
  });
});

describe("Public site Part B — CSS invariants", () => {
  it("keeps Part B styles strictly on tokens and logical RTL properties", () => {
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
