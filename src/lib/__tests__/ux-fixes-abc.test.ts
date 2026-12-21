import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  formatActionErrorAr,
  GENERIC_ACTION_ERROR_AR,
  isOfflineOrNetworkError,
  NETWORK_OFFLINE_ERROR_AR,
  runSafeServerAction,
} from "@/lib/ui/action-error";
import { computeCenteredScrollLeft } from "@/components/shipments/stepper-scroll";
import { TenStageTimeline } from "@/components/shipments/ten-stage-timeline";
import { CustomerSevenStationTimeline } from "@/components/shipments/customer-seven-station-timeline";
import type {
  AuthoritativeJourneyStage,
  AuthoritativeStageKey,
  AuthoritativeStageNumber,
  AuthoritativeTenStageJourney,
  CustomerJourneyStation,
  CustomerSevenStationJourney,
} from "@/types/journey";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function extractCssTokenMap(css: string, selector: string): Record<string, string> {
  const idx = css.indexOf(selector);
  assert.ok(idx !== -1, `CSS block not found for selector: ${selector}`);
  const open = css.indexOf("{", idx);
  let depth = 0;
  let close = -1;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  assert.ok(close !== -1, `Unclosed CSS block for selector: ${selector}`);
  const body = css.slice(open + 1, close);
  const tokens: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function resolveCssVar(value: string, tokens: Record<string, string>, seen = new Set<string>()): string {
  const trimmed = value.trim();
  const varMatch = trimmed.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (!varMatch) return trimmed.toLowerCase();
  const name = varMatch[1];
  if (seen.has(name) || !(name in tokens)) return trimmed.toLowerCase();
  seen.add(name);
  return resolveCssVar(tokens[name], tokens, seen);
}

function makeAdminStage(
  number: AuthoritativeStageNumber,
  key: AuthoritativeStageKey,
  overrides: Partial<AuthoritativeJourneyStage>,
): AuthoritativeJourneyStage {
  return {
    number,
    key,
    title: overrides.title ?? `${number} — مرحلة تجريبية ${number}`,
    shortDescription: overrides.shortDescription ?? `وصف المرحلة ${number}`,
    customerDescription: overrides.customerDescription ?? `وصف العميل للمرحلة ${number}`,
    assignedRoleLabel: "إدارة العمليات",
    status: overrides.status ?? "pending",
    statusLabel: overrides.statusLabel ?? "قادمة",
    isCompleted: false,
    isCurrent: false,
    isUpcoming: false,
    isActionRequired: false,
    isApplicable: true,
    mappedDbKeys: [],
    ...overrides,
  };
}

function makeCustomerStation(
  number: CustomerJourneyStation["number"],
  key: CustomerJourneyStation["key"],
  overrides: Partial<CustomerJourneyStation>,
): CustomerJourneyStation {
  return {
    number,
    key,
    title: overrides.title ?? `${number} — محطة تجريبية ${number}`,
    shortDescription: overrides.shortDescription ?? `وصف مختصر للمحطة ${number}`,
    customerDescription: overrides.customerDescription ?? `وصف المحطة ${number}`,
    icon: overrides.icon ?? "Clock",
    underlyingStageNumbers: overrides.underlyingStageNumbers ?? [number],
    underlyingStages: overrides.underlyingStages ?? [],
    status: overrides.status ?? "pending",
    statusLabel: overrides.statusLabel ?? "قادمة",
    isCompleted: false,
    isCurrent: false,
    isActionRequired: false,
    isUpcoming: false,
    ...overrides,
  };
}

describe("Fixes for Parts A, B & C", () => {
  describe("Fix 1 — Root-level LoginTransitionOverlay", () => {
    it("mounts LoginTransitionOverlay in RootLayout and disables signalLoading on its overlay skeleton", () => {
      const layoutSrc = readRepoFile("src/app/layout.tsx");
      assert.match(layoutSrc, /<LoginTransitionOverlay\s*\/>/);

      const overlaySrc = readRepoFile("src/components/ui/login-transition-overlay.tsx");
      assert.match(overlaySrc, /LOGIN_TRANSITION_START_EVENT/);
      assert.match(overlaySrc, /LOGIN_TRANSITION_CANCEL_EVENT/);
      assert.match(overlaySrc, /signalLoading=\{false\}/);
      assert.match(overlaySrc, /hasShell/);

      const loginRouteSrc = readRepoFile("src/app/api/auth/login/route.ts");
      assert.match(loginRouteSrc, /export async function POST/);
      assert.match(loginRouteSrc, /loginAction\(/);

      const loginFormSrc = readRepoFile("src/app/(auth)/login/login-form.tsx");
      assert.match(loginFormSrc, /fetch\("\/api\/auth\/login"/);
      assert.match(loginFormSrc, /startLoginTransition\(target\)/);
      assert.match(loginFormSrc, /requestAnimationFrame/);
      assert.doesNotMatch(loginFormSrc, /className="login-transition-overlay"/);
    });
  });

  describe("Fix 2 — NavigationProgress lifecycle across loading.tsx boundaries", () => {
    it("tracks active RouteLoadingSignal boundaries so route changes never cancel the 150ms timer prematurely", () => {
      const progressSrc = readRepoFile("src/components/ui/navigation-progress.tsx");
      assert.match(progressSrc, /ROUTE_LOADING_START_EVENT/);
      assert.match(progressSrc, /ROUTE_LOADING_END_EVENT/);
      assert.match(progressSrc, /export function RouteLoadingSignal/);
      assert.match(progressSrc, /loadingCountRef\.current === 0/);
      assert.match(progressSrc, /if \(activeRef\.current\) return;/);

      const skeletonSrc = readRepoFile("src/components/ui/skeleton.tsx");
      assert.match(skeletonSrc, /<RouteLoadingSignal\s*\/>/);
      const matches = skeletonSrc.match(/RouteLoadingSignal/g) ?? [];
      assert.ok(matches.length >= 11, `Expected RouteLoadingSignal in all page skeletons, got ${matches.length}`);
    });
  });

  describe("Fix 3 — Error toasts & offline resilience helpers", () => {
    it("detects offline/network errors and converts them to clear Arabic messages without throwing", async () => {
      assert.equal(isOfflineOrNetworkError(new TypeError("Failed to fetch")), true);
      assert.equal(isOfflineOrNetworkError(new Error("NetworkError when attempting to fetch resource.")), true);
      assert.equal(isOfflineOrNetworkError(new Error("Load failed")), true);
      assert.equal(isOfflineOrNetworkError(new Error("net::ERR_INTERNET_DISCONNECTED")), true);
      assert.equal(isOfflineOrNetworkError(new Error("Validation failed")), false);

      assert.equal(formatActionErrorAr(new TypeError("Failed to fetch")), NETWORK_OFFLINE_ERROR_AR);
      assert.equal(formatActionErrorAr(new Error("تعذر حفظ التعديلات")), "تعذر حفظ التعديلات");
      assert.equal(formatActionErrorAr(new Error("raw stack trace")), GENERIC_ACTION_ERROR_AR);

      const okRes = await runSafeServerAction(async () => ({ saved: true }));
      assert.deepEqual(okRes, { ok: true, data: { saved: true } });

      let reported = "";
      const errRes = await runSafeServerAction(
        async () => {
          throw new TypeError("Failed to fetch");
        },
        {
          onError: (msg) => {
            reported = msg;
          },
        },
      );
      assert.equal(errRes.ok, false);
      if (!errRes.ok) {
        assert.equal(errRes.isNetwork, true);
        assert.equal(errRes.error, NETWORK_OFFLINE_ERROR_AR);
        assert.equal(reported, NETWORK_OFFLINE_ERROR_AR);
      }
    });

    it("wires toast.error and runSafeServerAction/formatActionErrorAr across auth and key mutation forms", () => {
      const authForms = [
        "src/app/(auth)/login/login-form.tsx",
        "src/app/(auth)/register/register-form.tsx",
        "src/app/(auth)/forgot-password/forgot-password-form.tsx",
        "src/app/(auth)/reset-password/reset-password-form.tsx",
      ];
      for (const rel of authForms) {
        const src = readRepoFile(rel);
        assert.match(src, /runSafeServerAction/, `${rel} must wrap server action with runSafeServerAction`);
        assert.match(src, /toast\.error\(/, `${rel} must fire toast.error on failure`);
      }

      const mutationComponents = [
        "src/components/settings/settings-view.tsx",
        "src/components/company/company-form.tsx",
        "src/components/company/company-document-upload-modal.tsx",
        "src/components/shipments/create-shipment-form.tsx",
        "src/components/shipments/admin-stage-detail-modal.tsx",
        "src/components/shipments/customer-stage-detail-modal.tsx",
        "src/components/shipments/admin-acid-section.tsx",
        "src/components/shipments/admin-pricing-section.tsx",
        "src/components/shipments/admin-final-documents-section.tsx",
        "src/components/shipments/customer-final-documents-section.tsx",
        "src/components/shipments/admin-invoice-review-section.tsx",
        "src/components/shipments/customer-invoice-review-section.tsx",
        "src/components/shipments/customer-pricing-card.tsx",
        "src/components/shipments/admin-readiness-section.tsx",
        "src/components/shipments/admin-external-operations-section.tsx",
        "src/components/shipments/admin-shipment-details.tsx",
        "src/components/shipments/shipment-details-view.tsx",
        "src/components/shipments/scout-shipment-details.tsx",
        "src/components/notifications/notifications-view.tsx",
        "src/components/team/team-management-view.tsx",
        "src/components/tasks/task-detail-modal.tsx",
        "src/components/tariff/duty-estimate-form.tsx",
        "src/components/whatsapp/intake-detail-view.tsx",
        "src/components/whatsapp/shipment-whatsapp-panel.tsx",
      ];
      for (const rel of mutationComponents) {
        const src = readRepoFile(rel);
        assert.match(src, /toast\.error\(/, `${rel} must invoke toast.error on failures`);
        assert.match(src, /formatActionErrorAr/, `${rel} must format network/offline errors in Arabic`);
      }
    });
  });

  describe("Fix 4 — Mobile 390px stepper auto-center helper & CSS constraints", () => {
    it("computes centered scrollLeft cleanly for both LTR and RTL negative scroll offsets", () => {
      // LTR: container [0..300] (center 150), item [500..620] (center 560) -> +410
      assert.equal(
        computeCenteredScrollLeft({
          currentScrollLeft: 0,
          containerLeft: 0,
          containerWidth: 300,
          itemLeft: 500,
          itemWidth: 120,
        }),
        410,
      );

      // RTL in Chromium: container [30..360] (center 195), item [-200..-82] (center -141) -> current + (-336)
      assert.equal(
        computeCenteredScrollLeft({
          currentScrollLeft: -100,
          containerLeft: 30,
          containerWidth: 330,
          itemLeft: -200,
          itemWidth: 118,
        }),
        -436,
      );
    });

    it("wires instant initial centering + ResizeObserver + reduced-motion support in both steppers", () => {
      for (const rel of [
        "src/components/shipments/ten-stage-timeline.tsx",
        "src/components/shipments/customer-seven-station-timeline.tsx",
      ]) {
        const src = readRepoFile(rel);
        assert.match(src, /scrollStepperItemIntoCenter/);
        assert.match(src, /ResizeObserver/);
        assert.match(src, /hasMountedScrollRef/);
      }

      const css = readRepoFile("src/styles/globals.css");
      assert.match(css, /\.ship-stepper\s*\{[^}]*max-width:\s*100%;/);
      assert.match(css, /\.ship-stepper\s*\{[^}]*min-width:\s*0;/);
      assert.match(css, /\.ship-stepper\s*\{[^}]*overflow:\s*hidden;/);
      assert.match(css, /\.ship-card--stepper-wrap\s*\{/);
    });
  });

  describe("Fix 5 — Mixed 4-state stepper rendering & light/dark visual distinction", () => {
    it("renders completed, warning, current, and upcoming steps simultaneously for Admin and Customer steppers", () => {
      const adminJourney: AuthoritativeTenStageJourney = {
        stages: [
          makeAdminStage("01", "01_intake", { isCompleted: true, status: "completed", statusLabel: "مكتملة" }),
          makeAdminStage("02", "02_pricing", { isCompleted: true, status: "completed", statusLabel: "مكتملة" }),
          makeAdminStage("03", "03_invoice_nafeza", { isActionRequired: true, status: "in_progress", statusLabel: "يتطلب إجراء", waitingReason: "رقم ACID يحتاج مراجعة" }),
          makeAdminStage("04", "04_documents", { isCurrent: true, status: "in_progress", statusLabel: "قيد التنفيذ" }),
          makeAdminStage("05", "05_scouting", { isUpcoming: true, statusLabel: "قادمة" }),
          makeAdminStage("06", "06_inspection", { isUpcoming: true, statusLabel: "قادمة" }),
          makeAdminStage("07", "07_data_entry", { isUpcoming: true, statusLabel: "قادمة" }),
          makeAdminStage("08", "08_valuation", { isUpcoming: true, statusLabel: "قادمة" }),
          makeAdminStage("09", "09_settlement", { isUpcoming: true, statusLabel: "قادمة" }),
          makeAdminStage("10", "10_clearance_release", { isUpcoming: true, statusLabel: "قادمة" }),
        ],
        completedCount: 2,
        applicableCount: 10,
        remainingCount: 8,
        progressPercentage: 20,
        currentStageNumber: "04",
        isCompleted: false,
      } as unknown as AuthoritativeTenStageJourney;

      const adminHtml = renderToStaticMarkup(
        React.createElement(TenStageTimeline, {
          journey: adminJourney,
          onSelectStage: () => {},
          isAdmin: true,
        }),
      );

      assert.match(adminHtml, /ship-stepper__marker--completed/);
      assert.match(adminHtml, /ship-stepper__marker--warning/);
      assert.match(adminHtml, /ship-stepper__marker--current/);
      assert.match(adminHtml, /ship-stepper__marker--pending/);
      assert.match(adminHtml, /ship-stepper__label--completed/);
      assert.match(adminHtml, /ship-stepper__label--action/);
      assert.match(adminHtml, /ship-stepper__label--current/);
      assert.match(adminHtml, /aria-current="step"/);

      const customerJourney: CustomerSevenStationJourney = {
        stations: [
          makeCustomerStation("01", "01_intake", { isCompleted: true, status: "completed", statusLabel: "مكتملة" }),
          makeCustomerStation("02", "02_pricing_approval", { isCompleted: true, status: "completed", statusLabel: "مكتملة" }),
          makeCustomerStation("03", "03_invoice_nafeza_acid", { isActionRequired: true, status: "in_progress", statusLabel: "يتطلب إجراء", customerActionRequired: "ارفع المستند المطلوب" }),
          makeCustomerStation("04", "04_documents_procedures", { isCurrent: true, status: "in_progress", statusLabel: "جاري التنفيذ" }),
          makeCustomerStation("05", "05_inspection_data_entry", { isUpcoming: true, statusLabel: "قادمة" }),
          makeCustomerStation("06", "06_valuation_settlement", { isUpcoming: true, statusLabel: "قادمة", underlyingStageNumbers: ["08", "09"] }),
          makeCustomerStation("07", "07_release_delivery", { isUpcoming: true, statusLabel: "قادمة" }),
        ],
        completedCount: 2,
        totalCount: 7,
        remainingCount: 5,
        progressPercentage: 29,
        currentStationNumber: "04",
        isCompleted: false,
      } as unknown as CustomerSevenStationJourney;

      const customerHtml = renderToStaticMarkup(
        React.createElement(CustomerSevenStationTimeline, {
          journey: customerJourney,
          onSelectStation: () => {},
        }),
      );

      assert.match(customerHtml, /ship-stepper__marker--completed/);
      assert.match(customerHtml, /ship-stepper__marker--warning/);
      assert.match(customerHtml, /ship-stepper__marker--current/);
      assert.match(customerHtml, /ship-stepper__marker--pending/);
    });

    it("guarantees all 4 stepper marker states have distinct resolved background/border colors in BOTH light and dark themes", () => {
      const css = readRepoFile("src/styles/globals.css");
      const lightBase = extractCssTokenMap(css, ":root {");
      const darkOverrides = extractCssTokenMap(css, 'html[data-theme="dark"] {');
      const darkTokens = { ...lightBase, ...darkOverrides };

      for (const [themeName, tokens] of [
        ["light", lightBase],
        ["dark", darkTokens],
      ] as const) {
        const signatures = {
          completed: [
            resolveCssVar("var(--color-success)", tokens),
            resolveCssVar("var(--color-success)", tokens),
            resolveCssVar("var(--color-text-inverse)", tokens),
          ].join("|"),
          warning: [
            resolveCssVar("var(--color-warning-bg)", tokens),
            resolveCssVar("var(--color-warning)", tokens),
            resolveCssVar("var(--color-warning)", tokens),
          ].join("|"),
          current: [
            resolveCssVar("var(--color-accent)", tokens),
            resolveCssVar("var(--color-accent-ink)", tokens),
            resolveCssVar("var(--color-accent-ink)", tokens),
          ].join("|"),
          upcoming: [
            resolveCssVar("var(--color-surface-raised)", tokens),
            resolveCssVar("var(--color-border)", tokens),
            resolveCssVar("var(--color-text-muted)", tokens),
          ].join("|"),
        };

        const uniqueBg = new Set(Object.values(signatures).map((s) => s.split("|")[0]));
        assert.equal(
          uniqueBg.size,
          4,
          `Expected 4 distinct marker background colors in ${themeName} theme, got: ${JSON.stringify(signatures)}`,
        );

        const uniqueFull = new Set(Object.values(signatures));
        assert.equal(
          uniqueFull.size,
          4,
          `Expected 4 distinct marker visual signatures in ${themeName} theme`,
        );
      }
    });
  });
});
