import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CUSTOMS_STAGE_STATUS_CONFIG } from "@/types/journey";
import {
  EXPIRY_REMINDER_THRESHOLDS,
  buildAdminHeaderExpiryAlert,
  buildHeaderExpiryAlertFromAlerts,
  getExpiryFieldFlag,
} from "@/lib/company/expiry";
import { Header } from "@/components/layout/header";
import { ThemeProvider } from "@/components/theme/theme-provider";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function collectSourceFiles(dirRel: string): string[] {
  const absDir = path.join(REPO_ROOT, dirRel);
  const out: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const childRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...collectSourceFiles(childRel));
    } else if (entry.isFile() && /\.(tsx|ts)$/.test(entry.name)) {
      out.push(childRel);
    }
  }
  return out.sort();
}

describe("Part D1 — Complete token-driven colour sweep & dark-mode contrast fixes", () => {
  it("contains zero raw hex, rgb/rgba, or hsl/hsla literals across src/app, src/components, and src/types", () => {
    const files = [
      ...collectSourceFiles("src/app"),
      ...collectSourceFiles("src/components"),
      ...collectSourceFiles("src/types"),
    ];
    const colorLiteralRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;

    const offenders: string[] = [];
    for (const rel of files) {
      const lines = readRepoFile(rel).split("\n");
      lines.forEach((line, idx) => {
        const match = colorLiteralRe.exec(line);
        if (match) {
          offenders.push(`${rel}:${idx + 1} (${match[0]}) -> ${line.trim()}`);
        }
      });
    }

    assert.deepEqual(offenders, [], `Found hardcoded color literals:\n${offenders.join("\n")}`);
  });

  it("drives every CUSTOMS_STAGE_STATUS_CONFIG color from CSS semantic/state tokens", () => {
    for (const [status, cfg] of Object.entries(CUSTOMS_STAGE_STATUS_CONFIG)) {
      assert.match(cfg.bg, /^var\(--color-[a-z0-9-]+\)$/, `${status}.bg must use a CSS color token`);
      assert.match(cfg.color, /^var\(--color-[a-z0-9-]+\)$/, `${status}.color must use a CSS color token`);
      assert.match(
        cfg.borderColor,
        /^var\(--color-[a-z0-9-]+\)$/,
        `${status}.borderColor must use a CSS color token`,
      );
    }
  });

  it("protects accent badge contrast in dark mode and fixes dead button classes in company upload modal", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(css, /\.text-accent-ink\s*\{\s*color:\s*var\(--color-accent-ink\);/);
    assert.match(css, /\.bg-accent\.text-neutral-950[\s\S]*?color:\s*var\(--color-accent-ink\);/);

    for (const rel of [
      "src/components/shipments/admin-shipment-details.tsx",
      "src/components/shipments/admin-stage-detail-modal.tsx",
    ]) {
      const src = readRepoFile(rel);
      assert.doesNotMatch(src, /bg-accent text-neutral-950/, `${rel} still mixes bg-accent with text-neutral-950`);
    }

    const modalSrc = readRepoFile("src/components/company/company-document-upload-modal.tsx");
    assert.doesNotMatch(modalSrc, /className="btn btn-(?:primary|secondary)"/);
    assert.match(modalSrc, /className="btn btn--ghost btn--md"/);
    assert.match(modalSrc, /className="btn btn--primary btn--md"/);
  });
});

describe("Part D2 — Company-document validity, inline past-date flags, header warnings & daily cron", () => {
  it("flags past dates and today as expired, 1..30 days as expiring, and >30 days or empty as null", () => {
    const today = "2026-12-21";

    const past = getExpiryFieldFlag("2026-12-10", today);
    assert.ok(past);
    assert.equal(past.state, "expired");
    assert.match(past.message, /منتهي منذ 11 يوم/);
    assert.match(past.message, /يُسمح بالحفظ/);

    const sameDay = getExpiryFieldFlag("2026-12-21", today);
    assert.ok(sameDay);
    assert.equal(sameDay.state, "expired");
    assert.match(sameDay.message, /ينتهي اليوم/);

    const soon = getExpiryFieldFlag("2027-01-05", today);
    assert.ok(soon);
    assert.equal(soon.state, "expiring");
    assert.match(soon.message, /15 يوم/);
  });

  it("treats exactly 30 days out as expiring and 31 days out as clean", () => {
    const today = "2026-12-21";
    const day30 = getExpiryFieldFlag("2027-01-20", today);
    assert.ok(day30);
    assert.equal(day30.state, "expiring");
    assert.equal(getExpiryFieldFlag("2027-01-21", today), null);
    assert.equal(getExpiryFieldFlag("", today), null);
    assert.equal(getExpiryFieldFlag("invalid-date", today), null);
  });

  it("builds customer & admin header expiry alerts and renders them in Header", () => {
    assert.equal(buildHeaderExpiryAlertFromAlerts([]), null);
    assert.equal(buildAdminHeaderExpiryAlert({ expired: 0, expiring: 0 }), null);

    const expiringAlert = buildHeaderExpiryAlertFromAlerts([
      {
        documentKey: "tax_card",
        labelAr: "البطاقة الضريبية",
        expiresOn: "2027-01-05",
        daysLeft: 15,
        state: "expiring",
        source: "company_profile",
      },
    ]);
    assert.ok(expiringAlert);
    assert.equal(expiringAlert.state, "expiring");
    assert.equal(expiringAlert.href, "/company");

    const expiredAdminAlert = buildAdminHeaderExpiryAlert({ expired: 2, expiring: 1 });
    assert.ok(expiredAdminAlert);
    assert.equal(expiredAdminAlert.state, "expired");
    assert.equal(expiredAdminAlert.href, "/company-expiry");

    const expiringHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "dark" } as Parameters<typeof ThemeProvider>[0],
        React.createElement(Header, {
          role: "customer",
          userEmail: "cust@example.com",
          expiryAlert: expiringAlert,
        }),
      ),
    );
    assert.match(expiringHtml, /header-expiry-alert--expiring/);
    assert.match(expiringHtml, /href="\/company"/);

    const expiredHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "dark" } as Parameters<typeof ThemeProvider>[0],
        React.createElement(Header, {
          role: "admin",
          userEmail: "admin@example.com",
          expiryAlert: expiredAdminAlert,
        }),
      ),
    );
    assert.match(expiredHtml, /header-expiry-alert--expired/);
    assert.match(expiredHtml, /href="\/company-expiry"/);

    const cleanHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        { initialCookieTheme: "light" } as Parameters<typeof ThemeProvider>[0],
        React.createElement(Header, {
          role: "admin",
          userEmail: "admin@example.com",
          expiryAlert: null,
        }),
      ),
    );
    assert.doesNotMatch(cleanHtml, /header-expiry-alert/);
  });

  it("wires inline expiry flagging in company forms, dashboard layout, and daily Vercel cron thresholds", () => {
    const companyForm = readRepoFile("src/components/company/company-form.tsx");
    assert.match(companyForm, /getExpiryFieldFlag/);
    assert.match(companyForm, /parseOptionalIsoDate/);

    const uploadModal = readRepoFile("src/components/company/company-document-upload-modal.tsx");
    assert.match(uploadModal, /getExpiryFieldFlag/);
    assert.match(uploadModal, /parseOptionalIsoDate/);

    const layout = readRepoFile("src/app/(dashboard)/layout.tsx");
    assert.match(layout, /buildHeaderExpiryAlertFromAlerts/);
    assert.match(layout, /buildAdminHeaderExpiryAlert/);
    assert.match(layout, /expiryAlert=\{headerExpiryAlert\}/);

    const vercelJson = JSON.parse(readRepoFile("vercel.json")) as {
      crons: Array<{ path: string; schedule: string }>;
    };
    assert.ok(
      vercelJson.crons.some(
        (c) => c.path === "/api/cron/document-expiry" && c.schedule === "0 7 * * *",
      ),
    );
    assert.deepEqual([...EXPIRY_REMINDER_THRESHOLDS], [30, 14, 7, 1]);
  });
});
