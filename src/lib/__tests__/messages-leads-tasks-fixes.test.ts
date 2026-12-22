import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { routes } from "@/config/app";
import { ROLE_NAVIGATION } from "@/config/navigation";
import { canRoleAccessRoute } from "@/config/route-access";
import {
  deleteContactMessageAction,
  markContactMessageReadAction,
  submitContactMessageAction,
} from "@/lib/contact/actions";
import { CONTACT_MESSAGES_UNREAD_EVENT } from "@/lib/contact/messages-sync";
import { deleteQuoteLeadAction } from "@/lib/quote/actions";
import {
  cancelManualTaskAction,
  deleteManualTaskAction,
} from "@/lib/tasks/actions";
import { PROFILE_NAME_UPDATED_EVENT } from "@/lib/profile/profile-sync";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ToastProvider } from "@/components/ui/toast";
import { QuoteLeadsCard } from "@/components/dashboard/quote-leads-card";
import { LandingHero } from "@/components/marketing/landing-hero";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";
import { WhatsappSection } from "@/components/marketing/whatsapp-section";
import { FaqSection } from "@/components/marketing/faq-section";
import { FinalCtaSection } from "@/components/marketing/final-cta-section";
import { SiteFooter } from "@/components/marketing/site-footer";
import AboutPage from "@/app/(public)/about/page";
import ServicesPage from "@/app/(public)/services/page";
import HowItWorksPage from "@/app/(public)/how-it-works/page";
import FaqPage from "@/app/(public)/faq/page";
import ContactPage from "@/app/(public)/contact/page";
import QuotePage from "@/app/(public)/quote/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";
import type { CurrentUser } from "@/types";
import type { QuoteLeadRecord } from "@/lib/quote/validation";

const REPO_ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function makeUser(role: CurrentUser["role"]): CurrentUser {
  return {
    id: `${role}-id`,
    email: `${role}@out.example`,
    fullName: `${role} user`,
    phone: null,
    role,
    isActive: true,
  };
}

describe("Section A — Contact messages RBAC, sidebar, links, and mutations", () => {
  it("restricts /messages to admin and manager and adds sidebar entry next to notifications", () => {
    assert.equal(routes.messages, "/messages");
    assert.equal(canRoleAccessRoute("admin", "/messages"), true);
    assert.equal(canRoleAccessRoute("manager", "/messages"), true);
    assert.equal(canRoleAccessRoute("data_entry", "/messages"), false);
    assert.equal(canRoleAccessRoute("scout", "/messages"), false);
    assert.equal(canRoleAccessRoute("inspector", "/messages"), false);
    assert.equal(canRoleAccessRoute("customer", "/messages"), false);

    for (const role of ["admin", "manager"] as const) {
      const ids = ROLE_NAVIGATION[role].map((i) => i.id);
      const msgIdx = ids.indexOf("messages");
      const notifIdx = ids.indexOf("notifications");
      assert.ok(msgIdx >= 0, `${role} missing messages nav item`);
      assert.equal(msgIdx, notifIdx - 1, `${role} messages item should sit next to notifications`);
    }
    for (const role of ["data_entry", "scout", "inspector", "customer"] as const) {
      assert.equal(
        ROLE_NAVIGATION[role].some((i) => i.id === "messages"),
        false,
        `${role} must not see messages nav item`,
      );
    }

    assert.equal(CONTACT_MESSAGES_UNREAD_EVENT, "out:contact-messages-unread");
    const sidebarSrc = readFile("src/components/layout/sidebar.tsx");
    assert.match(sidebarSrc, /CONTACT_MESSAGES_UNREAD_EVENT/);
    assert.match(sidebarSrc, /item\.id === "messages"/);
  });

  it("links new contact notifications to /messages?open=<id> and supports mark-read & admin delete", async () => {
    let notifLink: string | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const makeAdmin = (): any => ({
      from: (table: string) => ({
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: "msg-42" }, error: null }),
          }),
        }),
        update: () => ({ eq: async () => ({ error: null }) }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () =>
              table === "contact_messages"
                ? { data: { id: "msg-42" }, error: null }
                : { data: null, error: null },
          }),
          is: async () => ({ count: 0, error: null }),
        }),
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
      }),
    });

    const submitRes = await submitContactMessageAction(
      {
        name: "محمد سعيد",
        phone: "01012345678",
        shipmentType: "استفسار عام",
        message: "تفاصيل الرسالة للاختبار",
      },
      {
        createAdminClient: makeAdmin,
        notifyAdmins: async (payload) => {
          notifLink = payload.link ?? null;
          return { ok: true, persisted: true, sentCount: 1 };
        },
      },
    );
    assert.equal(submitRes.success, true);
    assert.equal(notifLink, "/messages?open=msg-42");

    // Mark read allowed for manager
    const readRes = await markContactMessageReadAction("msg-42", {
      requireRole: async () => makeUser("manager"),
      createClient: async () => makeAdmin(),
      revalidatePath: () => {},
    });
    assert.equal(readRes.success, true);
    assert.ok(readRes.readAt);
    assert.equal(readRes.unreadCount, 0);

    // Delete denied for manager, allowed for admin
    const mgrDel = await deleteContactMessageAction("msg-42", {
      requireRole: async () => makeUser("manager"),
      createAdminClient: makeAdmin,
      revalidatePath: () => {},
    });
    assert.equal(mgrDel.success, false);

    const adminDel = await deleteContactMessageAction("msg-42", {
      requireRole: async () => makeUser("admin"),
      createAdminClient: makeAdmin,
      revalidatePath: () => {},
    });
    assert.equal(adminDel.success, true);
    assert.equal(adminDel.deletedId, "msg-42");
  });
});

describe("Sections B & C1 — Archived quote leads excluded & deletable with notification cleanup", () => {
  const sampleLeads: QuoteLeadRecord[] = [
    {
      id: "l-active",
      reference_code: "QR-2026-AAA111",
      shipment_direction: "import",
      origin_country: "الصين",
      destination_port: "الإسكندرية",
      goods_type: "معدات",
      approx_weight_kg: 1000,
      packages_count: 5,
      goods_description: null,
      customer_name: "أحمد نشط",
      customer_phone: "+201012345678",
      customer_email: null,
      status: "new",
      notified_admins_count: 1,
      created_at: "2026-12-20T10:00:00Z",
      updated_at: "2026-12-20T10:00:00Z",
    },
    {
      id: "l-archived",
      reference_code: "QR-2026-BBB222",
      shipment_direction: "export",
      origin_country: "مصر",
      destination_port: "دمياط",
      goods_type: "منتجات",
      approx_weight_kg: null,
      packages_count: null,
      goods_description: null,
      customer_name: "عميل مؤرشف",
      customer_phone: "+201012345679",
      customer_email: null,
      status: "archived",
      notified_admins_count: 1,
      created_at: "2026-12-19T10:00:00Z",
      updated_at: "2026-12-19T10:00:00Z",
    },
  ];

  it("excludes archived leads from card counter, default list, and exposes المؤرشفة filter", () => {
    const mockRouter = {
      back: () => {},
      forward: () => {},
      refresh: () => {},
      push: () => {},
      replace: () => {},
      prefetch: () => {},
      bfcacheId: "0",
    };
    const html = renderToStaticMarkup(
      React.createElement(
        AppRouterContext.Provider,
        { value: mockRouter },
        React.createElement(
          ToastProvider,
          null,
          React.createElement(QuoteLeadsCard, {
            leads: sampleLeads,
            archivedLeads: [sampleLeads[1]],
            canUpdateStatus: true,
            canDeleteAny: true,
            canDeleteArchived: true,
          }),
        ),
      ),
    );
    assert.ok(html.includes("طلبات التسعيرة الواردة (1)"));
    assert.ok(html.includes("النشطة (1)"));
    assert.ok(html.includes("المؤرشفة (1)"));
    assert.ok(html.includes("QR-2026-AAA111"));
    assert.doesNotMatch(html, /QR-2026-BBB222/);
    assert.ok(html.includes("1 طلب جديد"));
  });

  it("enforces delete permissions and cleans up matching notification", async () => {
    const deletedFrom: string[] = [];
    const makeAdmin = (status: string) => ({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: "lead-1", reference_code: "QR-2026-DEL111", status },
              error: null,
            }),
          }),
        }),
        delete: () => ({
          eq: async () => {
            deletedFrom.push(table);
            return { error: null };
          },
          ilike: async () => {
            deletedFrom.push(`${table}:ilike`);
            return { error: null };
          },
        }),
      }),
    });

    // data_entry cannot delete active lead
    const deActive = await deleteQuoteLeadAction("lead-1", {
      requireRole: async () => makeUser("data_entry"),
      createAdminClient: () => makeAdmin("new"),
      revalidatePath: () => {},
    });
    assert.equal(deActive.success, false);

    // data_entry can delete archived lead
    deletedFrom.length = 0;
    const deArch = await deleteQuoteLeadAction("lead-1", {
      requireRole: async () => makeUser("data_entry"),
      createAdminClient: () => makeAdmin("archived"),
      revalidatePath: () => {},
    });
    assert.equal(deArch.success, true);
    assert.deepEqual(deletedFrom, ["quote_requests", "notifications:ilike"]);

    // admin can delete active lead
    deletedFrom.length = 0;
    const adminRes = await deleteQuoteLeadAction("lead-1", {
      requireRole: async () => makeUser("admin"),
      createAdminClient: () => makeAdmin("new"),
      revalidatePath: () => {},
    });
    assert.equal(adminRes.success, true);
    assert.deepEqual(deletedFrom, ["quote_requests", "notifications:ilike"]);

    // manager denied
    const mgrRes = await deleteQuoteLeadAction("lead-1", {
      requireRole: async () => makeUser("manager"),
      createAdminClient: () => makeAdmin("archived"),
      revalidatePath: () => {},
    });
    assert.equal(mgrRes.success, false);
  });
});

describe("Section C2 — Manual task cancel & delete never touch shipment stages", () => {
  it("updates/deletes ONLY manual_tasks table", async () => {
    const touchedTables: string[] = [];
    const makeClient = async () => ({
      from: (table: string) => {
        touchedTables.push(table);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: "task-1", status: "pending", notes: null },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
          delete: () => ({ eq: async () => ({ error: null }) }),
        };
      },
    });

    const cancelRes = await cancelManualTaskAction("task-1", {
      requireRole: async () => makeUser("manager"),
      createClient: makeClient,
      revalidatePath: () => {},
    });
    assert.equal(cancelRes.success, true);
    assert.equal(cancelRes.updatedTask?.status, "cancelled");
    assert.ok(touchedTables.every((t) => t === "manual_tasks"));

    touchedTables.length = 0;
    const denyMgrDel = await deleteManualTaskAction("task-1", {
      requireRole: async () => makeUser("manager"),
      createClient: makeClient,
      revalidatePath: () => {},
    });
    assert.equal(denyMgrDel.success, false);

    touchedTables.length = 0;
    const adminDel = await deleteManualTaskAction("task-1", {
      requireRole: async () => makeUser("admin"),
      createClient: makeClient,
      revalidatePath: () => {},
    });
    assert.equal(adminDel.success, true);
    assert.ok(touchedTables.every((t) => t === "manual_tasks"));
  });
});

describe("Section D — All 9 public pages have strictly one h1 and zero heading skips", () => {
  it("validates heading hierarchy across all 9 public routes", () => {
    const pages: Array<[string, React.ReactElement]> = [
      [
        "/",
        React.createElement(
          React.Fragment,
          null,
          React.createElement(LandingHero),
          React.createElement(ServicesSection),
          React.createElement(StagesSection),
          React.createElement(PortalSection),
          React.createElement(CalculatorSection),
          React.createElement(WhatsappSection),
          React.createElement(FaqSection),
          React.createElement(FinalCtaSection),
          React.createElement(SiteFooter),
        ),
      ],
      ["/about", React.createElement(React.Fragment, null, React.createElement(AboutPage), React.createElement(SiteFooter))],
      ["/services", React.createElement(React.Fragment, null, React.createElement(ServicesPage), React.createElement(SiteFooter))],
      ["/how-it-works", React.createElement(React.Fragment, null, React.createElement(HowItWorksPage), React.createElement(SiteFooter))],
      ["/faq", React.createElement(React.Fragment, null, React.createElement(FaqPage), React.createElement(SiteFooter))],
      ["/contact", React.createElement(ToastProvider, null, React.createElement(ContactPage), React.createElement(SiteFooter))],
      ["/quote", React.createElement(ToastProvider, null, React.createElement(QuotePage), React.createElement(SiteFooter))],
      ["/privacy", React.createElement(React.Fragment, null, React.createElement(PrivacyPage), React.createElement(SiteFooter))],
      ["/terms", React.createElement(React.Fragment, null, React.createElement(TermsPage), React.createElement(SiteFooter))],
    ];

    for (const [route, el] of pages) {
      const html = renderToStaticMarkup(el);
      const levels = Array.from(html.matchAll(/<h([1-6])\b/g), (m) => Number(m[1]));
      assert.equal(levels.filter((l) => l === 1).length, 1, `${route} must have exactly one h1`);
      for (let i = 1; i < levels.length; i++) {
        assert.ok(
          levels[i] <= levels[i - 1] + 1,
          `${route} skips heading level from h${levels[i - 1]} to h${levels[i]}`,
        );
      }
    }
  });
});

describe("Section F — Live header name, expiry badge on delete, and print row alignment", () => {
  it("dispatches profile name updates to header & sidebar immediately", () => {
    assert.equal(PROFILE_NAME_UPDATED_EVENT, "out:profile-name-updated");
    assert.match(readFile("src/components/profile/account-settings-view.tsx"), /dispatchProfileNameUpdated/);
    assert.match(readFile("src/components/layout/header.tsx"), /PROFILE_NAME_UPDATED_EVENT/);
    assert.match(readFile("src/components/layout/sidebar.tsx"), /PROFILE_NAME_UPDATED_EVENT/);
  });

  it("returns and dispatches headerExpiryAlert immediately on document delete", () => {
    assert.match(readFile("src/lib/documents/actions.ts"), /headerExpiryAlert/);
    for (const rel of [
      "src/components/documents/documents-table.tsx",
      "src/components/documents/my-documents-table.tsx",
      "src/components/documents/admin-document-modal.tsx",
      "src/components/documents/customer-document-modal.tsx",
      "src/components/documents/customer-documents-section.tsx",
    ]) {
      assert.match(readFile(rel), /dispatchCompanyExpiryAlert/, `${rel} missing immediate expiry dispatch`);
    }
  });

  it("aligns the print sheet assessed customs label and value together", () => {
    const css = readFile("src/styles/globals.css");
    const match = css.match(/\.ship-print-sheet__note-row\s*\{([^}]*)\}/);
    assert.ok(match, "Missing .ship-print-sheet__note-row rule");
    assert.match(match[1], /justify-content:\s*flex-start;/);
    assert.match(match[1], /gap:\s*var\(--space-2\);/);
  });
});
