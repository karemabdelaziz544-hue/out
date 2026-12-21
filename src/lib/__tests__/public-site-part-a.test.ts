import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { routes } from "@/config/app";
import { landingFooterCopy, landingHeaderCopy } from "@/config/landing";
import {
  aboutPageCopy,
  contactPageCopy,
  publicClosingCtaCopy,
} from "@/config/public-pages";
import {
  contactInfo,
  getEmailHref,
  getMapsHref,
  getPhoneHref,
  getWhatsAppUrl,
} from "@/lib/public/contact-info";
import {
  companyMetrics,
  getVisibleCompanyMetrics,
} from "@/lib/public/company-metrics";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { PortsMarquee } from "@/components/marketing/ports-marquee";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { ContactForm } from "@/components/marketing/contact-form";
import AboutPage, { metadata as aboutMetadata } from "@/app/(public)/about/page";
import ContactPage, { metadata as contactMetadata } from "@/app/(public)/contact/page";
import { ToastProvider } from "@/components/ui/toast";
import {
  CONTACT_SHIPMENT_TYPES,
  validateContactFormInput,
  validateEgyptianPhone,
} from "@/lib/contact/validation";
import { submitContactMessageAction } from "@/lib/contact/actions";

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

describe("Shared public configuration — contactInfo & companyMetrics", () => {
  it("keeps all contactInfo values null by default and builds zero links while null", () => {
    assert.equal(contactInfo.whatsappNumber, null);
    assert.equal(contactInfo.phone, null);
    assert.equal(contactInfo.email, null);
    assert.equal(contactInfo.address, null);
    assert.equal(contactInfo.workingHours, null);
    assert.equal(getWhatsAppUrl(), null);
    assert.equal(getPhoneHref(), null);
    assert.equal(getEmailHref(), null);
    assert.equal(getMapsHref(), null);

    const populated = {
      whatsappNumber: "201012345678",
      phone: "01012345678",
      email: "hello@out.example",
      address: "Alexandria, Egypt",
      workingHours: "الأحد إلى الخميس 9-5",
      whatsappDefaultMessage: "السلام عليكم",
    };
    assert.equal(
      getWhatsAppUrl(populated),
      `https://wa.me/201012345678?text=${encodeURIComponent("السلام عليكم")}`,
    );
    assert.equal(getPhoneHref(populated), "tel:01012345678");
    assert.equal(getEmailHref(populated), "mailto:hello@out.example");
    assert.equal(
      getMapsHref(populated),
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Alexandria, Egypt")}`,
    );
  });

  it("hides the metrics band when all three numbers are null and renders only populated items", () => {
    assert.equal(companyMetrics.yearsOfExperience, null);
    assert.equal(companyMetrics.clearedShipments, null);
    assert.equal(companyMetrics.portsCount, null);
    assert.equal(companyMetrics.portsList, null);

    const empty = getVisibleCompanyMetrics();
    assert.equal(empty.shouldRenderBand, false);
    assert.equal(empty.items.length, 0);
    assert.equal(empty.portsList, null);

    const partial = getVisibleCompanyMetrics({
      yearsOfExperience: 5,
      clearedShipments: null,
      portsCount: 2,
      portsList: ["أ", "ب"],
    });
    assert.equal(partial.shouldRenderBand, true);
    assert.deepEqual(
      partial.items.map((i) => i.label),
      ["سنوات الخبرة", "الموانئ"],
    );
    assert.deepEqual(partial.portsList, ["أ", "ب"]);
  });
});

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

describe("Public site — /about page", () => {
  it("renders updated Arabic copy, 6 why cards, 3 how-we-work cards, 5 team cards, hidden metrics band, valid headings, and metadata", () => {
    assert.equal(aboutMetadata.title, "من نحن");
    assert.equal(
      aboutMetadata.description,
      "OUT شركة مصرية للخدمات اللوجستية والتخليص الجمركي: ملف شحنة واحد من أول مستند لحد التسليم، وبوابة عميل بتتابع كل محطة.",
    );
    assert.equal(aboutMetadata.alternates?.canonical, "/about");
    assert.ok(aboutMetadata.openGraph);

    const html = renderToStaticMarkup(React.createElement(AboutPage));
    assertValidHeadingOrder(html, "/about");

    assert.match(html, /<h1[^>]*>من نحن<\/h1>/);
    for (const p of aboutPageCopy.introParagraphs) {
      assert.ok(html.includes(p), `Missing intro paragraph`);
    }
    for (const card of aboutPageCopy.whySection.cards) {
      assert.ok(html.includes(card.title), `Missing why card: ${card.title}`);
    }
    assert.equal(aboutPageCopy.whySection.cards.length, 6);
    for (const card of aboutPageCopy.howWeWorkSection.cards) {
      assert.ok(html.includes(card.title), `Missing how-we-work card: ${card.title}`);
    }
    assert.equal(aboutPageCopy.howWeWorkSection.cards.length, 3);
    for (const member of aboutPageCopy.teamSection.cards) {
      assert.ok(html.includes(member.title), `Missing team card: ${member.title}`);
    }
    assert.equal(aboutPageCopy.teamSection.cards.length, 5);

    // Metrics band MUST be completely hidden when all config values are null
    assert.doesNotMatch(html, /public-metrics-band/);
    assert.doesNotMatch(html, /سنوات الخبرة/);
    assert.doesNotMatch(html, /عدد الشحنات المخلصة/);
    assert.doesNotMatch(html, />—</);
  });
});

describe("Public site — /contact page and real submission flow", () => {
  it("renders prep section, 5 status contact cards (zero links while null), 5 form fields (shipmentType select, no subject input), and metadata", () => {
    assert.equal(contactMetadata.title, "تواصل معنا");
    assert.equal(
      contactMetadata.description,
      "ابعت تفاصيل شحنتك أو سؤالك لفريق OUT، أو اطلب تسعيرة مباشرة من المنصة.",
    );
    assert.equal(contactMetadata.alternates?.canonical, "/contact");
    assert.ok(contactMetadata.openGraph);

    const html = renderToStaticMarkup(
      React.createElement(ToastProvider, null, React.createElement(ContactPage)),
    );
    assertValidHeadingOrder(html, "/contact");

    assert.match(html, /<h1[^>]*>تواصل معنا<\/h1>/);
    assert.ok(html.includes(contactPageCopy.prepSection.title));
    for (const item of contactPageCopy.prepSection.items) {
      assert.ok(html.includes(item), `Missing prep item: ${item}`);
    }
    assert.ok(html.includes(contactPageCopy.cardsSubtitleWithoutWhatsapp));

    for (const card of contactPageCopy.placeholderCards) {
      assert.ok(html.includes(card.label), `Missing contact card: ${card.label}`);
      assert.ok(
        html.includes(card.placeholderText),
        `Missing placeholder text for ${card.key}`,
      );
    }
    assert.doesNotMatch(html, /href="tel:|href="mailto:|href="https:\/\/wa\.me/);
    assert.doesNotMatch(
      html,
      /[a-zA-Z0-9._%+-]+@(?!company\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
      "Must not invent a real email address",
    );
    assert.doesNotMatch(html, /\+201\d{9}/, "Must not invent a phone number");

    assert.match(html, /name="name"/);
    assert.match(html, /name="phone"/);
    assert.match(html, /name="email"/);
    assert.match(html, /<select[^>]*name="shipmentType"/);
    assert.doesNotMatch(html, /name="subject"/);
    assert.match(html, /name="message"/);
    assert.match(html, /aria-required="true"/);
    for (const opt of CONTACT_SHIPMENT_TYPES) {
      assert.ok(html.includes(`>${opt}</option>`), `Missing option: ${opt}`);
    }
    assert.ok(html.includes(contactPageCopy.formCopy.responseTimeFallback));
  });

  it("shows workingHours in the response note when configured", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(ContactForm, {
          contact: {
            ...contactInfo,
            workingHours: "الأحد إلى الخميس 9 صباحاً - 5 مساءً",
          },
        }),
      ),
    );
    assert.ok(html.includes("بنرد على الرسائل في مواعيد العمل: الأحد إلى الخميس 9 صباحاً - 5 مساءً"));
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

    const bad = validateContactFormInput({ name: "أ", phone: "12345", shipmentType: "", message: "" });
    assert.equal(bad.valid, false);
    assert.ok(bad.fieldErrors.name);
    assert.ok(bad.fieldErrors.phone);
    assert.ok(bad.fieldErrors.shipmentType);
    assert.ok(bad.fieldErrors.message);
  });

  it("maps shipmentType into contact_messages.subject, notifies admins, and never fakes success", async () => {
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
      { name: "أحمد", phone: "+966501234567", shipmentType: "استفسار عام", message: "تفاصيل كافية" },
      { createAdminClient: () => makeAdmin(false) },
    );
    assert.equal(invalidRes.success, false);
    assert.ok(invalidRes.fieldErrors?.phone);

    // 2. DB failure -> never fake success
    const dbFailRes = await submitContactMessageAction(
      {
        name: "أحمد علي",
        phone: "01012345678",
        shipmentType: "تخليص شحنة واردة",
        message: "تفاصيل الشحنة هنا",
      },
      {
        createAdminClient: () => makeAdmin(true),
        notifyAdmins: async () => ({ ok: true, persisted: true, sentCount: 2 }),
      },
    );
    assert.equal(dbFailRes.success, false);
    assert.equal(dbFailRes.error, "الرسالة ماوصلتش. جرّب تاني.");

    // 3. Notification failure -> never fake success
    const notifyFailRes = await submitContactMessageAction(
      {
        name: "أحمد علي",
        phone: "01012345678",
        shipmentType: "استفسار عن سعر",
        message: "عايز عرض سعر للشحنة",
      },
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
    assert.equal(notifyFailRes.error, "الرسالة ماوصلتش. جرّب تاني.");

    // 4. Full success -> shipmentType mapped to subject column
    const okRes = await submitContactMessageAction(
      {
        name: "أحمد علي",
        phone: "01012345678",
        email: "ahmed@company.com",
        shipmentType: "تخليص شحنة واردة",
        message: "محتاج عرض سعر لشحنة حاوية",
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
    assert.equal(okRes.message, "وصلتنا رسالتك. فريق OUT هيتواصل معاك في أقرب وقت.");
    assert.equal(insertedRow?.["phone"], "+201012345678");
    assert.equal(insertedRow?.["email"], "ahmed@company.com");
    assert.equal(insertedRow?.["subject"], "تخليص شحنة واردة");
    assert.ok(String(notifiedPayload?.["title"]).includes("أحمد علي"));
    assert.ok(String(notifiedPayload?.["message"]).includes("نوع الشحنة: تخليص شحنة واردة"));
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
