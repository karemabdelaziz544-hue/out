import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { routes } from "@/config/app";
import { landingFooterCopy, landingHeaderCopy } from "@/config/landing";
import { aboutPageCopy, contactPageCopy, publicClosingCtaCopy } from "@/config/public-pages";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { PortsMarquee } from "@/components/marketing/ports-marquee";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import AboutPage, { metadata as aboutMetadata } from "@/app/(public)/about/page";
import ContactPage, { metadata as contactMetadata } from "@/app/(public)/contact/page";
import { ToastProvider } from "@/components/ui/toast";
import { validateContactFormInput, validateEgyptianPhone } from "@/lib/contact/validation";
import { submitContactMessageAction } from "@/lib/contact/actions";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("Public site Part A — shared shell, nav pages, and removing الموانئ", () => {
  it("maps nav links to real pages, routes اطلب تسعيرة to /quote, and removes الموانئ everywhere", () => {
    assert.equal(routes.services, "/services");
    assert.equal(routes.howItWorks, "/how-it-works");
    assert.equal(routes.faq, "/faq");
    assert.equal(routes.about, "/about");
    assert.equal(routes.contact, "/contact");
    assert.equal(routes.quote, "/quote");

    assert.deepEqual(
      landingHeaderCopy.navLinks.map((l) => [l.label, l.href]),
      [
        ["خدماتنا", "/services"],
        ["كيف نعمل", "/how-it-works"],
        ["الأسئلة الشائعة", "/faq"],
        ["من نحن", "/about"],
        ["تواصل معنا", "/contact"],
        ["تتبع شحنة", "/track"],
      ],
    );
    assert.equal(landingHeaderCopy.primaryCta.href, "/quote");
    assert.equal(landingHeaderCopy.loginLink.href, "/login");

    const headerHtml = renderToStaticMarkup(React.createElement(SiteHeader));
    const footerHtml = renderToStaticMarkup(React.createElement(SiteFooter));
    const marqueeHtml = renderToStaticMarkup(React.createElement(PortsMarquee));

    assert.doesNotMatch(headerHtml, /الموانئ|#ports|href="\/ports"/);
    assert.doesNotMatch(footerHtml, />الموانئ<|#ports|href="\/ports"/);
    assert.doesNotMatch(marqueeHtml, /id="ports"|<h[1-6]\b|<a\b|الموانئ/);

    assert.ok(
      landingFooterCopy.columns.some((col) =>
        col.links.some((l) => l.href === "/about"),
      ),
    );
    assert.ok(
      landingFooterCopy.columns.some((col) =>
        col.links.some((l) => l.href === "/contact"),
      ),
    );
    assert.ok(
      landingFooterCopy.columns.some((col) =>
        col.links.some((l) => l.href === "/quote"),
      ),
    );

    const closingHtml = renderToStaticMarkup(React.createElement(PublicClosingCta));
    assert.ok(closingHtml.includes(`href="${publicClosingCtaCopy.primaryCta.href}"`));
    assert.ok(closingHtml.includes(`href="${publicClosingCtaCopy.secondaryCta.href}"`));
  });
});

describe("Public site Part A — /about page", () => {
  it("renders exact Arabic hero, verbatim intro, 4 why-OUT cards, 3 placeholder metrics, closing CTA, and metadata", () => {
    assert.equal(aboutMetadata.title, "من نحن");
    assert.ok(
      typeof aboutMetadata.description === "string" &&
        aboutMetadata.description.length > 20,
    );

    const html = renderToStaticMarkup(React.createElement(AboutPage));

    assert.match(html, /<h1[^>]*>من نحن<\/h1>/);
    assert.ok(html.includes("شركة OUT للخدمات اللوجستية والتخليص الجمركي"));
    assert.ok(
      html.includes(
        "OUT منصة مصرية متخصصة في التخليص الجمركي والخدمات اللوجستية. بنتابع شحنة العميل من لحظة وصولها لحد تسليمها، وبنخليه يشوف كل مرحلة من مكانه، بدل ما يفضل يسأل كل شوية وصلت فين.",
      ),
    );

    for (const card of aboutPageCopy.whySection.cards) {
      assert.ok(html.includes(card.title), `Missing card title: ${card.title}`);
      assert.ok(html.includes(card.body), `Missing card body: ${card.body}`);
    }

    assert.ok(html.includes("سنوات الخبرة"));
    assert.ok(html.includes("عدد الشحنات المخلصة"));
    assert.ok(html.includes("الموانئ"));
    assert.equal(
      (html.match(/class="public-metric-card__value">—<\/span>/g) || []).length,
      3,
    );

    assert.match(html, /href="\/quote"/);
    assert.match(html, /href="\/contact"/);

    const aboutSrc = readFile("src/app/(public)/about/page.tsx");
    assert.match(aboutSrc, /Placeholder metric/);
  });
});

describe("Public site Part A — /contact page and real submission flow", () => {
  it("renders 5 placeholder contact cards (no invented numbers/emails), 5 form fields, submit button, and Arabic metadata", () => {
    assert.equal(contactMetadata.title, "تواصل معنا");
    assert.ok(
      typeof contactMetadata.description === "string" &&
        contactMetadata.description.length > 10,
    );

    const html = renderToStaticMarkup(
      React.createElement(ToastProvider, null, React.createElement(ContactPage)),
    );

    assert.match(html, /<h1[^>]*>تواصل معنا<\/h1>/);
    assert.ok(html.includes("ابعتلنا شحنتك أو سؤالك وهنرد عليك."));

    for (const card of contactPageCopy.contactCards) {
      assert.ok(html.includes(card.label), `Missing contact card: ${card.label}`);
    }
    assert.doesNotMatch(
      html,
      /[a-zA-Z0-9._%+-]+@(?!company\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
      "Must not invent a real email address",
    );
    assert.doesNotMatch(html, /\+201\d{9}/, "Must not invent a phone number");

    assert.match(html, /name="name"/);
    assert.match(html, /name="phone"/);
    assert.match(html, /name="email"/);
    assert.match(html, /name="subject"/);
    assert.match(html, /name="message"/);
    assert.match(html, /type="submit"[^>]*>[\s\S]*?إرسال<\/span><\/button>/);
    assert.match(html, /href="\/quote"/);
    assert.match(html, /href="\/contact"/);
  });

  it("validates Egyptian phone numbers accurately (including Arabic digits and international format)", () => {
    assert.equal(validateEgyptianPhone("01012345678").valid, true);
    assert.equal(validateEgyptianPhone("01012345678").normalized, "+201012345678");
    assert.equal(validateEgyptianPhone("011 2345 6789").valid, true);
    assert.equal(validateEgyptianPhone("+201234567890").valid, true);
    assert.equal(validateEgyptianPhone("00201555555555").valid, true);
    assert.equal(validateEgyptianPhone("٠١٠٠١٢٣٤٥٦٧").valid, true);
    assert.equal(validateEgyptianPhone("0223456789").valid, true);
    assert.equal(validateEgyptianPhone("034567890").valid, true);

    assert.equal(validateEgyptianPhone("").valid, false);
    assert.equal(validateEgyptianPhone("01912345678").valid, false);
    assert.equal(validateEgyptianPhone("0101234").valid, false);
    assert.equal(validateEgyptianPhone("+966501234567").valid, false);
    assert.equal(validateEgyptianPhone("abc12345678").valid, false);

    const bad = validateContactFormInput({ name: "أ", phone: "12345" });
    assert.equal(bad.valid, false);
    assert.ok(bad.fieldErrors.name);
    assert.ok(bad.fieldErrors.phone);
  });

  it("stores valid contact messages and notifies admins, and never fakes success on DB or notification failure", async () => {
    let insertedRow: Record<string, unknown> | null = null;
    let notifiedPayload: Record<string, unknown> | null = null;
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
                  ? { data: null, error: { message: "db_down" } }
                  : { data: { id: "msg-1" }, error: null },
            }),
          };
        },
        update: (vals: { notified_admins_count: number }) => {
          updatedCount = vals.notified_admins_count;
          return { eq: async () => ({ error: null }) };
        },
      }),
    });

    // 1. Validation failure
    const invalidRes = await submitContactMessageAction(
      { name: "أحمد", phone: "+966501234567" },
      { createAdminClient: () => makeAdmin(false) },
    );
    assert.equal(invalidRes.success, false);
    assert.ok(invalidRes.fieldErrors?.phone);

    // 2. DB failure -> never fake success
    const dbFailRes = await submitContactMessageAction(
      { name: "أحمد علي", phone: "01012345678", message: "تفاصيل" },
      {
        createAdminClient: () => makeAdmin(true),
        notifyAdmins: async () => ({ ok: true, persisted: true, sentCount: 2 }),
      },
    );
    assert.equal(dbFailRes.success, false);

    // 3. Notification failure -> never fake success
    const notifyFailRes = await submitContactMessageAction(
      { name: "أحمد علي", phone: "01012345678", subject: "سؤال" },
      {
        createAdminClient: () => makeAdmin(false),
        notifyAdmins: async () => ({
          ok: false,
          persisted: false,
          sentCount: 0,
          error: "no_admins",
        }),
      },
    );
    assert.equal(notifyFailRes.success, false);

    // 4. Full success
    const okRes = await submitContactMessageAction(
      {
        name: "أحمد علي",
        phone: "01012345678",
        email: "ahmed@company.com",
        subject: "تخليص حاوية",
        message: "محتاج عرض سعر",
      },
      {
        createAdminClient: () => makeAdmin(false),
        notifyAdmins: async (payload) => {
          notifiedPayload = payload as unknown as Record<string, unknown>;
          return { ok: true, persisted: true, sentCount: 2 };
        },
      },
    );
    assert.equal(okRes.success, true);
    assert.equal(okRes.messageId, "msg-1");
    assert.equal(insertedRow?.["phone"], "+201012345678");
    assert.equal(insertedRow?.["email"], "ahmed@company.com");
    assert.ok(String(notifiedPayload?.["title"]).includes("أحمد علي"));
    assert.equal(updatedCount, 2);
  });
});

describe("Public site Part A — CSS invariants", () => {
  it("defines public sub-page styles strictly inside Marketing landing rules using tokens and logical RTL", () => {
    const css = readFile("src/styles/globals.css");
    const marker = "/* Public Site Sub-Pages (Part A: Shared Shell, About, Contact) */";
    const idx = css.indexOf(marker);
    assert.ok(idx > 0, "Missing public sub-pages CSS marker");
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
