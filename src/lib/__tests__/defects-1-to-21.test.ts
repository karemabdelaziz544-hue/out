import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { validateAcidNumber } from "../shipments/acid-validation";
import { buildAuthoritativeTenStageJourney } from "../shipments/canonical-journey-adapter";
import { mergePricingIntoStageHistory } from "../shipments/activity-log";
import { isPublicTrackingEnabled } from "../tracking/config";
import { SearatesProvider } from "../tracking/providers/searates-provider";
import {
  inspectServiceRoleKey,
  createNotification,
  notifyAdmins,
  appendNotificationWarning,
} from "../notifications/queries";
import { canRoleAccessRoute } from "../../config/route-access";
import { getNavigationForRole } from "../../config/navigation";
import {
  validateLoginForm,
  validateRegisterForm,
  validateForgotPasswordForm,
  validateResetPasswordForm,
  validateNewShipmentForm,
} from "../validation/forms";
import {
  formatDocumentTypeLabel,
  isRawStorageFilename,
  formatDocumentDisplayTitle,
} from "../documents/formatters";
import { computeActiveTasksCount } from "../tasks/stats";
import type { Shipment, ShipmentPricing, DocumentItem } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

function makeBaseShipment(overrides: Partial<Shipment> = {}): Shipment {
  return {
    id: "ship-1",
    company_id: "comp-1",
    customer_id: "cust-1",
    created_by: "cust-1",
    reference_number: "OUT-2026-000056",
    status: "awaiting_shipment_documents",
    supplier_name: "Test Supplier",
    country_of_origin: "China",
    port_of_arrival: "Alexandria",
    goods_description: "Industrial parts",
    goods_category: "industrial",
    packages_count: 10,
    package_type: "Carton",
    gross_weight: 500,
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

describe("Defect #1 — Strict 19-digit ACID validation", () => {
  it("accepts exactly 19 ASCII digits", () => {
    const res = validateAcidNumber("4612345678901234567");
    assert.equal(res.valid, true);
    if (res.valid) assert.equal(res.value, "4612345678901234567");
  });

  it("rejects empty, short (3/5/11/14/18 digits), long (20 digits), and non-numeric values", () => {
    const badValues = [
      "",
      "   ",
      "123",
      "12345",
      "23523542352", // 11 digits (OUT-2026-000056)
      "23523523523532", // 14 digits (OUT-2026-000054)
      "324234325325325325", // 18 digits (OUT-2026-000044)
      "12345678901234567890", // 20 digits
      "ACID-EG-60799349",
      "461234567890123456a",
    ];
    for (const val of badValues) {
      const res = validateAcidNumber(val);
      assert.equal(res.valid, false, `Expected "${val}" to be rejected`);
      if (!res.valid) {
        assert.match(res.error, /19/);
      }
    }
  });
});

describe("Defect #2 — Stage 02 must not complete while pricing is open", () => {
  it("keeps Stage 02 incomplete when pricing is negotiation_requested even if shipment status advanced", () => {
    const shipment = makeBaseShipment({ status: "awaiting_shipment_documents" });
    const openPricing: ShipmentPricing = {
      id: "pr-1",
      shipment_id: shipment.id,
      estimated_min_price: 10000,
      estimated_max_price: 15000,
      final_price: null,
      currency: "EGP",
      status: "negotiation_requested",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: null,
      customer_approved_by: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T01:00:00Z",
    };

    const journey = buildAuthoritativeTenStageJourney({
      shipment,
      pricing: openPricing,
      documents: [],
      acid: null,
      journey: null,
    });

    const stage02 = journey.stages.find((s) => s.number === "02");
    assert.ok(stage02);
    assert.equal(stage02.isCompleted, false);
    assert.notEqual(stage02.status, "completed");
  });

  it("marks Stage 02 complete once customer_approved", () => {
    const shipment = makeBaseShipment({ status: "awaiting_invoice_review" });
    const approvedPricing: ShipmentPricing = {
      id: "pr-1",
      shipment_id: shipment.id,
      estimated_min_price: 10000,
      estimated_max_price: 15000,
      final_price: 12000,
      currency: "EGP",
      status: "customer_approved",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: "2026-01-01T02:00:00Z",
      customer_approved_by: "cust-1",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T02:00:00Z",
    };

    const journey = buildAuthoritativeTenStageJourney({
      shipment,
      pricing: approvedPricing,
      documents: [],
      acid: null,
      journey: null,
    });

    const stage02 = journey.stages.find((s) => s.number === "02");
    assert.ok(stage02);
    assert.equal(stage02.isCompleted, true);
  });
});

describe("Defect #3 — Pricing history merged & written into unified activity log", () => {
  it("merges estimate_created and negotiation_requested into stage history chronologically without duplicates", () => {
    const merged = mergePricingIntoStageHistory(
      [
        {
          id: "sh-1",
          shipment_id: "ship-1",
          action: "acid_issued",
          note: "ACID issued",
          performed_by: "admin-1",
          performed_at: "2026-01-02T10:00:00Z",
        },
        {
          id: "sh-2",
          shipment_id: "ship-1",
          action: "estimate_created",
          note: "Already logged in stage history",
          performed_by: "admin-1",
          performed_at: "2026-01-01T10:00:01Z",
        },
      ],
      [
        {
          id: "ph-1",
          shipment_id: "ship-1",
          pricing_id: "pr-1",
          action: "estimate_created",
          estimated_min_price: 10000,
          estimated_max_price: 15000,
          final_price: null,
          currency: "EGP",
          performed_by: "admin-1",
          performed_at: "2026-01-01T10:00:00Z",
          notes: "تم تقديم تقدير مبدئي",
        },
        {
          id: "ph-2",
          shipment_id: "ship-1",
          pricing_id: "pr-1",
          action: "negotiation_requested",
          estimated_min_price: 10000,
          estimated_max_price: 15000,
          final_price: null,
          currency: "EGP",
          performed_by: "cust-1",
          performed_at: "2026-01-01T12:00:00Z",
          notes: "طلب العميل التفاوض على السعر",
        },
      ],
    );

    assert.equal(merged.length, 3);
    assert.deepEqual(
      merged.map((m) => m.action),
      ["estimate_created", "negotiation_requested", "acid_issued"],
    );
  });

  it("writes pricing events into shipment_stage_history from pricing-actions.ts", () => {
    const src = readRepoFile("src/lib/shipments/pricing-actions.ts");
    const count = (src.match(/recordShipmentActivityEvent\(/g) || []).length;
    assert.ok(count >= 6, `Expected all 6 pricing actions to write activity events, found ${count}`);
  });
});

describe("Defect #4 — Documents page includes pagination with total count", () => {
  it("renders DocumentsPagination in /documents page", () => {
    const pageSrc = readRepoFile("src/app/(dashboard)/documents/page.tsx");
    assert.match(pageSrc, /DocumentsPagination/);
    assert.match(pageSrc, /totalCount=\{documentsData\.totalCount\}/);
    assert.match(pageSrc, /totalPages=\{documentsData\.totalPages\}/);
  });
});

describe("Defect #5 — Single source of truth for Stage 04 document count", () => {
  it("reports identical 0/4 approved final document count in stage summary and active action card", () => {
    const shipment = makeBaseShipment({ status: "awaiting_shipment_documents" });
    const docs: DocumentItem[] = [
      {
        id: "d-proforma",
        title: "فاتورة مبدئية",
        file_name: "proforma.pdf",
        file_path: "u/proforma.pdf",
        file_url: null,
        file_type: "application/pdf",
        file_size: 1000,
        document_type: "فاتورة مبدئية",
        status: "approved",
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "d-ci",
        title: "Commercial Invoice",
        file_name: "ci.pdf",
        file_path: "u/ci.pdf",
        file_url: null,
        file_type: "application/pdf",
        file_size: 1000,
        document_type: "commercial_invoice",
        status: "pending",
        created_at: "2026-01-01T01:00:00Z",
      },
    ];
    const approvedPricing: ShipmentPricing = {
      id: "pr-1",
      shipment_id: shipment.id,
      estimated_min_price: 10000,
      estimated_max_price: 15000,
      final_price: 12000,
      currency: "EGP",
      status: "customer_approved",
      created_by: "admin-1",
      updated_by: "cust-1",
      customer_approved_at: "2026-01-01T00:30:00Z",
      customer_approved_by: "cust-1",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:30:00Z",
    };

    const journey = buildAuthoritativeTenStageJourney({
      shipment,
      pricing: approvedPricing,
      documents: docs,
      acid: {
        id: "a-1",
        shipment_id: shipment.id,
        acid_number: "4612345678901234567",
        status: "issued",
        issued_at: "2026-01-01T01:00:00Z",
        notes: null,
        created_by: "admin-1",
        updated_by: "admin-1",
        created_at: "2026-01-01T01:00:00Z",
        updated_at: "2026-01-01T01:00:00Z",
      },
      journey: null,
    });

    const stage04 = journey.stages.find((s) => s.number === "04");
    assert.ok(stage04);
    assert.match(stage04.metaInfo || "", /\(0\/4\)/);
    assert.match(journey.currentOperationalAction?.currentReason || "", /\(0\/4\)/);
    assert.doesNotMatch(journey.currentOperationalAction?.currentReason || "", /\(1\/4\)/);
  });
});

describe("Defects #6 & #7 — Tracking availability config and sanitized error messaging", () => {
  it("reports tracking disabled when SEARATES_API_KEY is unset and hides /track from nav", () => {
    const prev = process.env.SEARATES_API_KEY;
    try {
      delete process.env.SEARATES_API_KEY;
      assert.equal(isPublicTrackingEnabled(), false);
      const nav = getNavigationForRole("customer", { trackingEnabled: false });
      assert.equal(nav.some((i) => i.href === "/track"), false);
    } finally {
      if (prev !== undefined) process.env.SEARATES_API_KEY = prev;
    }
  });

  it("never leaks SEARATES_API_KEY to customers in SearatesProvider or TrackingErrorState", async () => {
    const provider = new SearatesProvider({});
    const res = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(res.status, "no_api_key");
    assert.equal(res.userMessage, "الخدمة غير متاحة حالياً، حاول لاحقاً");
    assert.doesNotMatch(res.userMessage || "", /SEARATES_API_KEY/i);

    const errStateSrc = readRepoFile("src/components/tracking/tracking-error-state.tsx");
    assert.doesNotMatch(errStateSrc, /SEARATES_API_KEY/);
    assert.doesNotMatch(errStateSrc, /SeaRates API Key/);
  });
});

describe("Defect #8 — Notifications never fail silently", () => {
  it("detects missing or anon JWT in SUPABASE_SERVICE_ROLE_KEY", () => {
    assert.equal(inspectServiceRoleKey(undefined).valid, false);
    const anonJwt = makeFakeJwt({ role: "anon", ref: "test" });
    const anonCheck = inspectServiceRoleKey(anonJwt);
    assert.equal(anonCheck.valid, false);
    if (!anonCheck.valid) assert.match(anonCheck.reason, /anon/);

    const serviceJwt = makeFakeJwt({ role: "service_role", ref: "test" });
    assert.equal(inspectServiceRoleKey(serviceJwt).valid, true);
  });

  it("returns structured failure and warning when misconfigured with anon key", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = makeFakeJwt({ role: "anon" });

      const r1 = await createNotification({
        userId: "u-1",
        title: "Test",
        message: "Test msg",
      });
      assert.equal(r1.ok, false);
      assert.ok(r1.error);
      assert.ok(r1.warning);

      const r2 = await notifyAdmins({ title: "Test", message: "Test msg" });
      assert.equal(r2.ok, false);
      assert.ok(r2.error);
      assert.ok(r2.warning);

      assert.match(appendNotificationWarning("تم الحفظ.", r1), /تنبيه/);
      assert.equal(appendNotificationWarning("تم الحفظ.", { ok: true, sentCount: 1 }), "تم الحفظ.");
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    }
  });
});

describe("Defect #9 — Consistent route access matrix and /unauthorized enforcement", () => {
  it("denies customer on /settings, /tasks, /company-documents, /customers, /documents, /shipments, /team, /reports", () => {
    const deniedForCustomer = [
      "/settings",
      "/tasks",
      "/company-documents",
      "/customers",
      "/customers/abc",
      "/documents",
      "/shipments",
      "/shipments/abc",
      "/team",
      "/reports",
    ];
    for (const p of deniedForCustomer) {
      assert.equal(canRoleAccessRoute("customer", p), false, `Customer must be denied ${p}`);
    }
  });

  it("allows customer on customer portal and shared routes, and admin/manager on /settings", () => {
    const allowedForCustomer = [
      "/dashboard",
      "/my-shipments",
      "/my-shipments/123",
      "/my-documents",
      "/company",
      "/shipments/new",
      "/notifications",
      "/profile",
    ];
    for (const p of allowedForCustomer) {
      assert.equal(canRoleAccessRoute("customer", p), true, `Customer must be allowed ${p}`);
    }
    assert.equal(canRoleAccessRoute("admin", "/settings"), true);
    assert.equal(canRoleAccessRoute("manager", "/settings"), true);
    assert.equal(canRoleAccessRoute("data_entry", "/settings"), false);
  });

  it("enforces route access in src/proxy.ts from profiles table and redirects to /unauthorized", () => {
    const proxySrc = readRepoFile("src/proxy.ts");
    assert.match(proxySrc, /canRoleAccessRoute/);
    assert.match(proxySrc, /from\("profiles"\)/);
    assert.match(proxySrc, /routes\.unauthorized/);
  });
});

describe("Defect #10 — Arabic validation and noValidate on every form", () => {
  it("validates invalid email 'abc' and unchecked terms in Arabic", () => {
    const res = validateRegisterForm({
      fullName: "أحمد علي",
      phone: "01012345678",
      email: "abc",
      password: "Password123!",
      confirmPassword: "Password123!",
      terms: false,
    });
    assert.equal(res.valid, false);
    assert.match(res.errors.email || "", /بريد إلكتروني صحيح/);
    assert.match(res.errors.terms || "", /الموافقة على الشروط/);
  });

  it("validates login, forgot-password, and reset-password forms in Arabic", () => {
    assert.equal(validateLoginForm({ email: "abc", password: "" }).errorList.length, 2);
    assert.equal(validateForgotPasswordForm({ email: "abc" }).valid, false);
    assert.equal(validateResetPasswordForm({ password: "123", confirmPassword: "456" }).errorList.length, 2);
  });

  it("ensures every <form> element in src/ includes noValidate", () => {
    const missing: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx")) {
          const content = fs.readFileSync(full, "utf8");
          const tags = content.match(/<form\b(?:=>|[^>])*>/g) || [];
          for (const tag of tags) {
            if (!/\bnoValidate\b/.test(tag)) {
              missing.push(`${path.relative(REPO_ROOT, full)}: ${tag}`);
            }
          }
        }
      }
    }
    walk(path.join(REPO_ROOT, "src"));
    assert.deepEqual(missing, []);
  });
});

describe("Defect #11 — New-shipment form reports all missing required fields at once", () => {
  it("returns all 6 required field errors when submitted empty", () => {
    const res = validateNewShipmentForm({
      goodsCategory: "",
      goodsDescription: "",
      supplierName: "",
      countryOfOrigin: "",
      portOfArrival: "",
      hasInvoice: false,
    });
    assert.equal(res.valid, false);
    assert.equal(res.errorList.length, 6);
    assert.ok(res.errors.goodsCategory);
    assert.ok(res.errors.goodsDescription);
    assert.ok(res.errors.supplierName);
    assert.ok(res.errors.countryOfOrigin);
    assert.ok(res.errors.portOfArrival);
    assert.ok(res.errors.invoice);
  });
});

describe("Defects #12 & #13 — Tracking search bar chip layout and empty submit explanation", () => {
  it("positions detected chip in flex flow without overlapping text and allows empty submit feedback", () => {
    const css = readRepoFile("src/styles/globals.css");
    const badgeBlock = css.slice(css.indexOf(".tracking-detected-badge"), css.indexOf(".tracking-submit-btn"));
    assert.doesNotMatch(badgeBlock, /position:\s*absolute/);

    const searchBar = readRepoFile("src/components/tracking/tracking-search-bar.tsx");
    assert.doesNotMatch(searchBar, /disabled=\{activeBusy \|\| !query\.trim\(\)\}/);
    assert.match(searchBar, /يرجى إدخال رقم التتبع أولاً/);
  });
});

describe("Defect #14 — Theme-aware auth password inputs & unclipped label", () => {
  it("styles .login-form .input-group__input and label with semantic theme tokens", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(css, /\.login-form \.input-group__input\s*\{[\s\S]*?background-color:\s*var\(--color-surface\);/);
    assert.match(css, /\.login-form \.input-group__label\s*\{[\s\S]*?color:\s*var\(--color-text-primary\);/);
  });
});

describe("Defect #15 — 404 and 403 do not duplicate | OUT in document title", () => {
  it("omits '| OUT' in not-found and unauthorized metadata because layout template appends it", () => {
    const notFound = readRepoFile("src/app/not-found.tsx");
    const unauthorized = readRepoFile("src/app/unauthorized/page.tsx");
    assert.doesNotMatch(notFound, /\| OUT/);
    assert.doesNotMatch(unauthorized, /\| OUT/);
  });
});

describe("Defect #16 — /reset-password without token shows invalid/expired message", () => {
  it("gates reset form on recovery token or cookie and renders 'الرابط غير صالح أو منتهي'", () => {
    const src = readRepoFile("src/app/(auth)/reset-password/page.tsx");
    assert.match(src, /الرابط غير صالح أو منتهي/);
    assert.match(src, /hasValidRecoverySession/);
    assert.match(src, /RECOVERY_COOKIE_NAME/);
  });
});

describe("Defect #17 — Shipment page does not duplicate stage number", () => {
  it("avoids repeating stage number prefix when title already includes it", () => {
    const src = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
    assert.doesNotMatch(src, /\{currentStageObj\.number\} — \{currentStageObj\.title\}/);
    assert.match(src, /currentStageDisplayTitle/);
  });
});

describe("Defects #18 & #19 — Responsive tables and clean document titles, types & shipment refs", () => {
  it("normalizes mixed Arabic and English document types to unified Arabic labels", () => {
    assert.equal(formatDocumentTypeLabel("commercial_invoice"), "فاتورة تجارية");
    assert.equal(formatDocumentTypeLabel("فاتورة مبدئية"), "فاتورة مبدئية");
    assert.equal(formatDocumentTypeLabel("proforma_invoice"), "فاتورة مبدئية");
    assert.equal(formatDocumentTypeLabel("packing_list"), "قائمة التعبئة");
    assert.equal(formatDocumentTypeLabel("bill_of_lading"), "بوليصة شحن");
    assert.equal(formatDocumentTypeLabel("certificate_of_origin"), "شهادة منشأ");
  });

  it("replaces raw storage filenames with readable Arabic titles", () => {
    const raw = "393596534_654558853425656_3061231584951320630_n";
    assert.equal(isRawStorageFilename(raw), true);
    assert.equal(
      formatDocumentDisplayTitle({
        title: raw,
        document_type: "commercial_invoice",
        shipment_number: "OUT-2026-000056",
      }),
      "فاتورة تجارية — OUT-2026-000056",
    );
    assert.equal(
      formatDocumentDisplayTitle({
        title: "فاتورة مبدئية معتمدة",
        document_type: "proforma_invoice",
        shipment_number: "OUT-2026-000056",
      }),
      "فاتورة مبدئية معتمدة",
    );
  });

  it("uses compact fixed layout and mobile cards for shipments and documents tables", () => {
    const docsTable = readRepoFile("src/components/documents/documents-table.tsx");
    const shipsTable = readRepoFile("src/components/shipments/admin-shipments-table.tsx");
    assert.match(docsTable, /data-table-compact/);
    assert.match(docsTable, /responsive-table-mobile/);
    assert.match(shipsTable, /data-table-compact/);
    assert.match(shipsTable, /responsive-table-mobile/);
  });
});

describe("Defect #20 — Tasks active count excludes completed tasks", () => {
  it("computes 150 active tasks when total is 165 and 15 are completed", () => {
    assert.equal(computeActiveTasksCount({ totalTasks: 165, completedTasks: 15 }), 150);
    assert.equal(computeActiveTasksCount({ totalTasks: 10, completedTasks: 10 }), 0);
  });
});

describe("Defect #21 — Task modal save button stays above the fold at 1280x720", () => {
  it("caps modal height and pins save button inside a non-shrinking footer", () => {
    const src = readRepoFile("src/components/tasks/task-detail-modal.tsx");
    assert.match(src, /min\(88vh, 660px\)/);
    assert.match(src, /form="task-detail-update-form"/);
    assert.match(src, /flexShrink:\s*0/);
  });
});
