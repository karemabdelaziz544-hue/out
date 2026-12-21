import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  faqPageCopy,
  privacyPageCopy,
  quotePageCopy,
  termsPageCopy,
} from "@/config/public-pages";
import FaqPage, { metadata as faqMetadata } from "@/app/(public)/faq/page";
import QuotePage, { metadata as quoteMetadata } from "@/app/(public)/quote/page";
import PrivacyPage, {
  metadata as privacyMetadata,
} from "@/app/(public)/privacy/page";
import TermsPage, { metadata as termsMetadata } from "@/app/(public)/terms/page";
import { SiteFooter } from "@/components/marketing/site-footer";
import { ToastProvider } from "@/components/ui/toast";
import { validateQuoteFormInput } from "@/lib/quote/validation";
import {
  submitQuoteRequestAction,
  updateQuoteLeadStatusAction,
} from "@/lib/quote/actions";
import type { CurrentUser } from "@/types";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("Public site Part C — /faq page", () => {
  it("renders hero and all 8 verbatim questions and answers in an accordion with Arabic metadata", () => {
    assert.equal(faqMetadata.title, "الأسئلة الشائعة");
    assert.ok(
      typeof faqMetadata.description === "string" &&
        faqMetadata.description.length > 20,
    );

    assert.equal(faqPageCopy.items.length, 8);
    const html = renderToStaticMarkup(React.createElement(FaqPage));

    assert.match(html, /<h1[^>]*>الأسئلة الشائعة<\/h1>/);
    assert.equal((html.match(/<details\b/g) || []).length, 8);
    assert.equal((html.match(/<summary\b/g) || []).length, 8);

    for (const item of faqPageCopy.items) {
      assert.ok(html.includes(item.question), `Missing Q: ${item.question}`);
      assert.ok(html.includes(item.answer), `Missing A: ${item.answer}`);
    }

    assert.match(html, /href="\/quote"/);
    assert.match(html, /href="\/contact"/);
  });
});

describe("Public site Part C — /quote page and lead flow", () => {
  it("renders hero, all 10 required form fields, submit button, and Arabic metadata", () => {
    assert.equal(quoteMetadata.title, "اطلب تسعيرة");
    assert.ok(
      typeof quoteMetadata.description === "string" &&
        quoteMetadata.description.length > 20,
    );

    const html = renderToStaticMarkup(
      React.createElement(ToastProvider, null, React.createElement(QuotePage)),
    );

    assert.match(html, /<h1[^>]*>اطلب تسعيرة<\/h1>/);
    assert.ok(html.includes(quotePageCopy.hero.lead));
    assert.ok(html.includes("وارد"));
    assert.ok(html.includes("صادر"));
    assert.match(html, /name="originCountry"/);
    assert.match(html, /name="destinationPort"/);
    assert.match(html, /name="goodsType"/);
    assert.match(html, /name="approxWeightKg"/);
    assert.match(html, /name="packagesCount"/);
    assert.match(html, /name="goodsDescription"/);
    assert.match(html, /name="customerName"/);
    assert.match(html, /name="customerPhone"/);
    assert.match(html, /name="customerEmail"/);
    assert.match(html, /type="submit"[^>]*>[\s\S]*?اطلب عرض سعر<\/span><\/button>/);
  });

  it("validates quote form input accurately", () => {
    const invalid = validateQuoteFormInput({
      shipmentDirection: "unknown",
      originCountry: "",
      destinationPort: "",
      goodsType: "",
      approxWeightKg: "-5",
      packagesCount: "2.5",
      customerName: "أ",
      customerPhone: "+966501234567",
      customerEmail: "bad-email",
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.fieldErrors.shipmentDirection);
    assert.ok(invalid.fieldErrors.originCountry);
    assert.ok(invalid.fieldErrors.destinationPort);
    assert.ok(invalid.fieldErrors.goodsType);
    assert.ok(invalid.fieldErrors.approxWeightKg);
    assert.ok(invalid.fieldErrors.packagesCount);
    assert.ok(invalid.fieldErrors.customerName);
    assert.ok(invalid.fieldErrors.customerPhone);
    assert.ok(invalid.fieldErrors.customerEmail);

    const valid = validateQuoteFormInput({
      shipmentDirection: "export",
      originCountry: "مصر",
      destinationPort: "ميناء دمياط",
      goodsType: "منتجات زراعية",
      approxWeightKg: "١٢٥٠.٥",
      packagesCount: "٥٠",
      goodsDescription: "شحنة اختبار",
      customerName: "محمود أحمد",
      customerPhone: "01012345678",
      customerEmail: "mahmoud@company.com",
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.normalized.approxWeightKg, 1250.5);
    assert.equal(valid.normalized.packagesCount, 50);
    assert.equal(valid.normalized.customerPhone, "+201012345678");
  });

  it("persists valid quote lead and notifies team, never fakes success on failure, and blocks manager writes", async () => {
    let insertedRow: Record<string, unknown> | null = null;
    let notifiedTitle = "";
    let updatedCount: number | null = null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const makeAdmin = (failInsert = false): any => ({
      from: () => ({
        insert: (row: Record<string, unknown>) => {
          insertedRow = row;
          return {
            select: () => ({
              single: async () =>
                failInsert
                  ? { data: null, error: { message: "db_error" } }
                  : {
                      data: { id: "lead-1", reference_code: row["reference_code"] },
                      error: null,
                    },
            }),
          };
        },
        update: (vals: { notified_admins_count: number }) => {
          updatedCount = vals.notified_admins_count;
          return { eq: async () => ({ error: null }) };
        },
      }),
    });

    const baseInput = {
      shipmentDirection: "import" as const,
      originCountry: "الصين",
      destinationPort: "ميناء الإسكندرية",
      goodsType: "معدات وآلات صناعية",
      approxWeightKg: 2000,
      packagesCount: 15,
      goodsDescription: "خط إنتاج صغير",
      customerName: "سالم حسن",
      customerPhone: "01012345678",
      customerEmail: "salem@company.com",
    };

    const dbFail = await submitQuoteRequestAction(baseInput, {
      createAdminClient: () => makeAdmin(true),
      notifyAdmins: async () => ({ ok: true, persisted: true, sentCount: 2 }),
      revalidatePath: () => undefined,
    });
    assert.equal(dbFail.success, false);

    const notifyFail = await submitQuoteRequestAction(baseInput, {
      createAdminClient: () => makeAdmin(false),
      notifyAdmins: async () => ({
        ok: false,
        persisted: false,
        sentCount: 0,
        error: "notify_down",
      }),
      revalidatePath: () => undefined,
    });
    assert.equal(notifyFail.success, false);

    const ok = await submitQuoteRequestAction(baseInput, {
      createAdminClient: () => makeAdmin(false),
      notifyAdmins: async (payload) => {
        notifiedTitle = payload.title;
        return { ok: true, persisted: true, sentCount: 2 };
      },
      revalidatePath: () => undefined,
    });
    assert.equal(ok.success, true);
    assert.match(ok.referenceCode || "", /^QR-\d{4}-[A-F0-9]{6}$/);
    assert.equal(insertedRow?.["customer_phone"], "+201012345678");
    assert.ok(notifiedTitle.includes("سالم حسن"));
    assert.equal(updatedCount, 2);

    // Status update: manager denied, admin allowed
    const managerUser: CurrentUser = {
      id: "mgr-1",
      email: "m@out.eg",
      fullName: "مدير",
      phone: null,
      role: "manager",
      isActive: true,
    };
    const denied = await updateQuoteLeadStatusAction(
      { leadId: "lead-1", status: "quoted" },
      {
        requireRole: async () => managerUser,
        createClient: async () => ({
          from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
        }),
        revalidatePath: () => undefined,
      },
    );
    assert.equal(denied.success, false);

    const adminAllowed = await updateQuoteLeadStatusAction(
      { leadId: "lead-1", status: "quoted" },
      {
        requireRole: async () => ({ ...managerUser, role: "admin" }),
        createClient: async () => ({
          from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
        }),
        revalidatePath: () => undefined,
      },
    );
    assert.equal(adminAllowed.success, true);
    assert.equal(adminAllowed.status, "quoted");
  });
});

describe("Public site Part C — /privacy and /terms pages and links", () => {
  it("renders all required sections, visible legal review draft notice, and metadata on /privacy and /terms", () => {
    assert.equal(privacyMetadata.title, "سياسة الخصوصية");
    assert.equal(termsMetadata.title, "الشروط والأحكام");

    const privacyHtml = renderToStaticMarkup(React.createElement(PrivacyPage));
    assert.match(privacyHtml, /<h1[^>]*>سياسة الخصوصية<\/h1>/);
    assert.ok(privacyHtml.includes(privacyPageCopy.draftNotice));
    assert.match(privacyHtml, /role="note"/);
    for (const section of privacyPageCopy.sections) {
      assert.ok(
        privacyHtml.includes(section.title),
        `Missing privacy section: ${section.title}`,
      );
    }

    const termsHtml = renderToStaticMarkup(React.createElement(TermsPage));
    assert.match(termsHtml, /<h1[^>]*>الشروط والأحكام<\/h1>/);
    assert.ok(termsHtml.includes(termsPageCopy.draftNotice));
    assert.match(termsHtml, /role="note"/);
    for (const section of termsPageCopy.sections) {
      assert.ok(
        termsHtml.includes(section.title),
        `Missing terms section: ${section.title}`,
      );
    }
  });

  it("links /privacy and /terms from both SiteFooter and RegisterForm", () => {
    const footerHtml = renderToStaticMarkup(React.createElement(SiteFooter));
    assert.match(footerHtml, /href="\/privacy"[^>]*>سياسة الخصوصية</);
    assert.match(footerHtml, /href="\/terms"[^>]*>الشروط والأحكام</);

    const registerSrc = readFile("src/app/(auth)/register/register-form.tsx");
    assert.match(registerSrc, /href=\{routes\.terms\}/);
    assert.match(registerSrc, /href=\{routes\.privacy\}/);
  });
});

describe("Public site Part C — CSS invariants", () => {
  it("keeps Part C styles strictly on tokens and logical RTL properties", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* Public Site Sub-Pages (Part C: FAQ, Quote, Privacy & Terms) */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing Part C CSS marker");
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
