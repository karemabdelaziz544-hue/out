import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

import {
  buildDocumentExpiryReminderText,
  buildExpiredPapersBlockMessage,
  classifyExpiryDays,
  countCompanyExpiryFilters,
  diffCalendarDays,
  getCairoTodayIso,
  getCompanyExpiryAlerts,
  getExpiredCompanyPapers,
  matchesCompanyExpiryFilter,
  parseOptionalIsoDate,
  resolveReminderThreshold,
} from "../company/expiry";
import {
  buildDocumentExpiryTemplateComponents,
  getWhatsAppTemplateByKey,
  renderDocumentExpiryTemplateBody,
} from "../../config/whatsapp-templates";
import { createOrSaveShipmentAction } from "../shipments/actions";
import { runDocumentExpiryReminders } from "../company/expiry-reminders";
import { GET as cronGET, POST as cronPOST } from "../../app/api/cron/document-expiry/route";
import {
  COMPANY_DOCUMENT_TYPE_LABELS,
  type Company,
  type CompanyDocument,
} from "../../types";

type Row = Record<string, unknown>;

function createExpiryTestDb(seed?: Partial<Record<string, Row[]>>) {
  const tables: Record<string, Row[]> = {
    companies: seed?.companies ? [...seed.companies] : [],
    company_documents: seed?.company_documents ? [...seed.company_documents] : [],
    documents: seed?.documents ? [...seed.documents] : [],
    profiles: seed?.profiles ? [...seed.profiles] : [],
    document_reminders: seed?.document_reminders ? [...seed.document_reminders] : [],
    whatsapp_conversations: seed?.whatsapp_conversations ? [...seed.whatsapp_conversations] : [],
    shipments: seed?.shipments ? [...seed.shipments] : [],
  };

  function makeQuery(table: string) {
    const rows = tables[table];
    if (!rows) throw new Error(`Unknown table: ${table}`);

    let op: "select" | "insert" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];
    let limitN: number | null = null;

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          if (table === "document_reminders") {
            const exists = rows.some(
              (r) =>
                r.company_id === raw.company_id &&
                r.document_key === raw.document_key &&
                r.expires_on === raw.expires_on &&
                r.threshold_days === raw.threshold_days,
            );
            if (exists) {
              return {
                data: null,
                error: {
                  code: "23505",
                  message: "duplicate key value violates unique constraint",
                },
              };
            }
          }
          const copy: Row = {
            id: raw.id || crypto.randomUUID(),
            created_at: raw.created_at || new Date().toISOString(),
            ...raw,
          };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: inserted, error: null };
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r)));
      if (orders.length > 0) {
        matched = [...matched].sort((a, b) => {
          for (const ord of orders) {
            const va = a[ord.col];
            const vb = b[ord.col];
            if (va === vb) continue;
            if (va === null || va === undefined) return 1;
            if (vb === null || vb === undefined) return -1;
            if (va < vb) return ord.ascending ? -1 : 1;
            if (va > vb) return ord.ascending ? 1 : -1;
          }
          return 0;
        });
      }
      if (limitN !== null) {
        matched = matched.slice(0, limitN);
      }
      return { data: matched, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        op = "select";
        return builder;
      },
      insert(data: unknown) {
        op = "insert";
        payload = data;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      not(col: string, opName: string, val: unknown) {
        if (opName === "is" && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        }
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, ascending: opts?.ascending ?? true });
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        return {
          data: (res.data as Row[])[0] ?? null,
          error: res.error,
        };
      },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        return execute().then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  return {
    tables,
    from(table: string) {
      return makeQuery(table);
    },
  };
}

function makeBaseCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: "comp-1",
    name: "شركة النيل للتجارة",
    commercial_registration_number: "CR-100",
    tax_card_number: "TX-200",
    import_card_number: "IM-300",
    vat_number: "VT-400",
    commercial_registration_expiry: null,
    tax_card_expiry: null,
    import_card_expiry: null,
    vat_expiry: null,
    address: "القاهرة",
    phone: "01001234567",
    email: "info@nile.example.com",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("Company document expiry domain helpers", () => {
  it("computes Africa/Cairo calendar date across midnight UTC boundary", () => {
    // 2026-05-01T22:30:00Z is 2026-05-02 01:30+03 in Cairo (DST) or 00:30+02 -> May 2
    const cairoDate = getCairoTodayIso(new Date("2026-05-01T22:30:00Z"));
    assert.equal(cairoDate, "2026-05-02");
  });

  it("validates optional ISO dates and rejects invalid calendar dates", () => {
    assert.deepEqual(parseOptionalIsoDate(""), { valid: true, value: null });
    assert.deepEqual(parseOptionalIsoDate(null), { valid: true, value: null });
    assert.deepEqual(parseOptionalIsoDate("2026-08-15"), {
      valid: true,
      value: "2026-08-15",
    });

    const badFormat = parseOptionalIsoDate("15-08-2026", "السجل التجاري");
    assert.equal(badFormat.valid, false);

    const badCalendar = parseOptionalIsoDate("2026-02-30", "السجل التجاري");
    assert.equal(badCalendar.valid, false);
  });

  it("computes signed day differences, classifies states, and resolves reminder thresholds", () => {
    assert.equal(diffCalendarDays("2026-07-15", "2026-06-15"), 30);
    assert.equal(diffCalendarDays("2026-06-15", "2026-06-15"), 0);
    assert.equal(diffCalendarDays("2026-06-14", "2026-06-15"), -1);

    assert.equal(classifyExpiryDays(null), "missing");
    assert.equal(classifyExpiryDays(-2), "expired");
    assert.equal(classifyExpiryDays(0), "expired");
    assert.equal(classifyExpiryDays(30), "expiring");
    assert.equal(classifyExpiryDays(31), "valid");

    assert.equal(resolveReminderThreshold(30), 30);
    assert.equal(resolveReminderThreshold(14), 14);
    assert.equal(resolveReminderThreshold(7), 7);
    assert.equal(resolveReminderThreshold(1), 1);
    assert.equal(resolveReminderThreshold(0), 0);
    assert.equal(resolveReminderThreshold(-5), 0);
    assert.equal(resolveReminderThreshold(29), null);
    assert.equal(resolveReminderThreshold(45), null);
  });

  it("detects expired papers on today or earlier in Cairo time and builds customer/admin block messages", () => {
    const company = makeBaseCompany({
      commercial_registration_expiry: "2026-06-14",
      tax_card_expiry: "2026-06-15",
      import_card_expiry: "2026-07-20",
      vat_expiry: null,
    });

    const expired = getExpiredCompanyPapers(company, "2026-06-15");
    assert.equal(expired.length, 2);
    assert.deepEqual(
      expired.map((p) => p.documentKey),
      ["commercial_registration", "tax_card"],
    );

    const customerMsg = buildExpiredPapersBlockMessage(expired, { isAdmin: false });
    assert.match(customerMsg, /السجل التجاري/);
    assert.match(customerMsg, /2026-06-14/);
    assert.match(customerMsg, /البطاقة الضريبية/);
    assert.match(customerMsg, /\/company/);

    const adminMsg = buildExpiredPapersBlockMessage(expired, {
      companyName: company.name,
      isAdmin: true,
    });
    assert.match(adminMsg, /شركة النيل للتجارة/);
    assert.match(adminMsg, /السجل التجاري/);
    assert.match(adminMsg, /2026-06-14/);
  });

  it("collects and sorts company profile & uploaded document alerts within 30 days", () => {
    const company = makeBaseCompany({
      commercial_registration_expiry: "2026-07-10", // 25 days left
      tax_card_expiry: "2026-08-30", // >30 days (not included)
    });
    const docs: CompanyDocument[] = [
      {
        id: "doc-1",
        company_id: "comp-1",
        document_type: "import_card",
        file_name: "import.pdf",
        file_path: "company/doc-1.pdf",
        file_url: null,
        file_size: 1024,
        mime_type: "application/pdf",
        status: "approved",
        expires_at: "2026-06-10", // -5 days (expired)
        uploaded_at: "2026-01-01T00:00:00Z",
        approved_by: null,
        approved_at: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    const alerts = getCompanyExpiryAlerts(company, docs, "2026-06-15");
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].documentKey, "document:doc-1");
    assert.equal(alerts[0].state, "expired");
    assert.equal(alerts[1].documentKey, "commercial_registration");
    assert.equal(alerts[1].daysLeft, 25);
    assert.equal(alerts[1].state, "expiring");
  });

  it("formats WhatsApp reminder text and document_expiry template with named parameters", () => {
    const text = buildDocumentExpiryReminderText({
      companyName: "الأمل",
      documentName: "السجل التجاري",
      expiryDate: "2026-07-15",
      daysLeft: 30,
    });
    assert.equal(
      text,
      "السجل التجاري الخاص بشركة الأمل ينتهي بتاريخ 2026-07-15، باقي 30 يوم. يرجى تجديده.",
    );

    const tpl = getWhatsAppTemplateByKey("document_expiry");
    assert.ok(tpl, "document_expiry template must be registered");
    assert.deepEqual(tpl.variables, [
      "company_name",
      "document_name",
      "expiry_date",
      "days_left",
    ]);

    const components = buildDocumentExpiryTemplateComponents({
      company_name: "الأمل",
      document_name: "السجل التجاري",
      expiry_date: "2026-07-15",
      days_left: 30,
    });
    assert.equal(components.length, 1);
    assert.equal(components[0].type, "body");
    assert.deepEqual(
      components[0].parameters.map((p) => p.parameter_name),
      ["company_name", "document_name", "expiry_date", "days_left"],
    );

    const rendered = renderDocumentExpiryTemplateBody({
      company_name: "الأمل",
      document_name: "السجل التجاري",
      expiry_date: "2026-07-15",
      days_left: 30,
    });
    assert.match(rendered, /شركة الأمل/);
    assert.match(rendered, /2026-07-15/);
    assert.match(rendered, /باقي 30 يوم/);
  });
});

describe("createOrSaveShipmentAction expired company paper blocking", () => {
  function buildShipmentFormData(extra?: Record<string, string>) {
    const fd = new FormData();
    fd.set("action_type", "submit");
    fd.set("supplier_name", "شركة التصدير العالمية");
    fd.set("country_of_origin", "الصين");
    fd.set("port_of_arrival", "الإسكندرية");
    fd.set("package_type", "20GP");
    fd.set("package_count", "1");
    fd.set("total_weight", "1000");
    fd.set("goods_description", "معدات كهربائية");
    fd.set("goods_category", "industrial");
    fd.set("shipper_type", "exporter");
    fd.set("shipper_phone", "01001234567");
    if (extra) {
      for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    }
    return fd;
  }

  it("blocks customer shipment creation when commercial registration is expired", async () => {
    const company = makeBaseCompany({
      commercial_registration_expiry: "2026-06-10",
    });

    let insertCalled = false;
    const db = createExpiryTestDb();
    const origFrom = db.from.bind(db);
    const wrappedDb = {
      from(table: string) {
        if (table === "shipments") insertCalled = true;
        return origFrom(table);
      },
    };

    const res = await createOrSaveShipmentAction(buildShipmentFormData(), {
      now: () => new Date("2026-06-15T10:00:00Z"),
      requireAuth: async () => ({
        id: "cust-1",
        companyId: company.id,
        email: "cust@example.com",
        role: "customer",
        fullName: "عميل",
        phone: "0100",
        isActive: true,
      }),
      getCustomerCompany: async () => company,
      createClient: async () => wrappedDb,
      createAdminClient: () => wrappedDb,
      revalidatePath: () => {},
      notifyAdmins: async () => ({ ok: true, sentCount: 0 }),
      createNotification: async () => ({ ok: true, sentCount: 1 }),
    });

    assert.equal(res.success, false);
    assert.ok(res.error);
    assert.match(res.error, /السجل التجاري/);
    assert.match(res.error, /2026-06-10/);
    assert.equal(insertCalled, false);
  });

  it("blocks admin shipment creation and names the company when a paper is expired", async () => {
    const db = createExpiryTestDb({
      companies: [
        {
          id: "comp-admin-test",
          name: "شركة الدلتا للاستيراد",
          commercial_registration_expiry: "2026-06-12",
          tax_card_expiry: "2027-01-01",
          import_card_expiry: "2027-01-01",
          vat_expiry: "2027-01-01",
        },
      ],
    });

    const res = await createOrSaveShipmentAction(
      buildShipmentFormData({ company_id: "comp-admin-test" }),
      {
        now: () => new Date("2026-06-15T10:00:00Z"),
        requireAuth: async () => ({
          id: "admin-1",
          companyId: null,
          email: "admin@example.com",
          role: "admin",
          fullName: "أدمن",
          phone: "0100",
          isActive: true,
        }),
        createAdminClient: () => db,
        createClient: async () => db,
        revalidatePath: () => {},
        notifyAdmins: async () => ({ ok: true, sentCount: 0 }),
        createNotification: async () => ({ ok: true, sentCount: 1 }),
      },
    );

    assert.equal(res.success, false);
    assert.ok(res.error);
    assert.match(res.error, /شركة الدلتا للاستيراد/);
    assert.match(res.error, /السجل التجاري/);
    assert.match(res.error, /2026-06-12/);
    assert.equal(db.tables.shipments.length, 0);
  });
});

describe("Automated document expiry reminders & deduplication", () => {
  it("creates 1 reminder at 30 days left and sends 0 duplicates on a repeat run", async () => {
    const now = new Date("2026-06-15T09:00:00Z"); // Cairo today = 2026-06-15
    const db = createExpiryTestDb({
      companies: [
        {
          id: "comp-30",
          name: "شركة النور",
          phone: "01009998887",
          commercial_registration_expiry: "2026-07-15", // exact 30 days left
          tax_card_expiry: "2027-01-01", // > 30 days (not due)
          import_card_expiry: null,
          vat_expiry: null,
        },
      ],
      company_documents: [
        {
          id: "doc-exp",
          company_id: "comp-30",
          document_type: "vat",
          expires_at: "2026-06-14", // -1 day -> threshold 0 (expired final reminder)
        },
      ],
      profiles: [
        {
          id: "cust-30",
          company_id: "comp-30",
          role: "customer",
          phone: "01009998887",
          is_active: true,
        },
      ],
      whatsapp_conversations: [
        {
          id: "conv-1",
          wa_id: "201009998887",
          wa_user_id: null,
          window_expires_at: "2026-06-16T09:00:00Z", // window open -> sendText
          updated_at: "2026-06-15T08:00:00Z",
        },
      ],
    });

    const sentNotifications: Array<{ userId: string; message: string; title: string }> = [];
    const sentTexts: Array<{ waId?: string; body: string }> = [];
    const sentTemplates: Array<{ waId?: string; templateName: string }> = [];

    const getWaId = (r: unknown): string | undefined =>
      typeof r === "string" ? r : (r as { toWaId?: string | null })?.toWaId ?? undefined;

    const firstRun = await runDocumentExpiryReminders({
      now,
      admin: db,
      createNotification: async (args) => {
        sentNotifications.push({
          userId: args.userId,
          message: args.message,
          title: args.title,
        });
        return { ok: true, sentCount: 1 };
      },
      sendText: async (recipient, body) => {
        sentTexts.push({ waId: getWaId(recipient), body });
        return { waMessageId: "wamid-text-1" };
      },
      sendTemplate: async (recipient, templateName) => {
        sentTemplates.push({ waId: getWaId(recipient), templateName });
        return { waMessageId: "wamid-tpl-1" };
      },
    });

    assert.equal(firstRun.ok, true);
    assert.equal(firstRun.todayCairo, "2026-06-15");
    assert.equal(firstRun.sentCount, 2);
    assert.equal(firstRun.skippedAlreadySent, 0);
    assert.equal(firstRun.notificationsCreated, 2);
    assert.equal(firstRun.whatsappSent, 2);
    assert.equal(sentTexts.length, 2);
    assert.equal(sentTemplates.length, 0);
    assert.equal(
      sentTexts[0].body,
      "السجل التجاري الخاص بشركة شركة النور ينتهي بتاريخ 2026-07-15، باقي 30 يوم. يرجى تجديده.",
    );
    assert.equal(db.tables.document_reminders.length, 2);

    // Second run on same day must send 0 reminders and keep 2 rows total
    const secondRun = await runDocumentExpiryReminders({
      now,
      admin: db,
      createNotification: async (args) => {
        sentNotifications.push({
          userId: args.userId,
          message: args.message,
          title: args.title,
        });
        return { ok: true, sentCount: 1 };
      },
      sendText: async (recipient, body) => {
        sentTexts.push({ waId: getWaId(recipient), body });
        return { waMessageId: "wamid-text-dup" };
      },
      sendTemplate: async (recipient, templateName) => {
        sentTemplates.push({ waId: getWaId(recipient), templateName });
        return { waMessageId: "wamid-tpl-dup" };
      },
    });

    assert.equal(secondRun.sentCount, 0);
    assert.equal(secondRun.skippedAlreadySent, 2);
    assert.equal(secondRun.notificationsCreated, 0);
    assert.equal(secondRun.whatsappSent, 0);
    assert.equal(db.tables.document_reminders.length, 2);
    assert.equal(sentNotifications.length, 2);
    assert.equal(sentTexts.length, 2);
  });

  it("falls back to approved document_expiry WhatsApp template when 24h window is closed", async () => {
    const now = new Date("2026-06-15T09:00:00Z");
    const db = createExpiryTestDb({
      companies: [
        {
          id: "comp-tpl",
          name: "شركة البحر الأحمر",
          phone: "01112223334",
          commercial_registration_expiry: "2026-06-22", // 7 days left
          tax_card_expiry: null,
          import_card_expiry: null,
          vat_expiry: null,
        },
      ],
      profiles: [],
      whatsapp_conversations: [], // no open window
    });

    const sentTemplates: Array<{
      waId?: string;
      templateName: string;
      languageCode: string;
      components: unknown;
    }> = [];

    const res = await runDocumentExpiryReminders({
      now,
      admin: db,
      createNotification: async () => ({ ok: true, sentCount: 1 }),
      sendText: async () => {
        throw new Error("should not call sendText when 24h window is closed");
      },
      sendTemplate: async (recipient, templateName, languageCode, components) => {
        sentTemplates.push({
          waId:
            typeof recipient === "string"
              ? recipient
              : (recipient as { toWaId?: string | null })?.toWaId ?? undefined,
          templateName,
          languageCode,
          components,
        });
        return { waMessageId: "wamid-tpl-1" };
      },
    });

    assert.equal(res.sentCount, 1);
    assert.equal(res.whatsappSent, 1);
    assert.equal(res.items[0].whatsappMode, "template");
    assert.equal(sentTemplates.length, 1);
    assert.equal(sentTemplates[0].waId, "201112223334");
    assert.equal(sentTemplates[0].templateName, "document_expiry");
    assert.equal(sentTemplates[0].languageCode, "ar_EG");
  });
});

describe("Cron route /api/cron/document-expiry authentication", () => {
  it("returns 500 when CRON_SECRET is not configured and 401 when bearer/header secret mismatches", async () => {
    const prevSecret = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      const missingRes = await cronGET(
        new NextRequest("http://localhost:3000/api/cron/document-expiry"),
      );
      assert.equal(missingRes.status, 500);

      process.env.CRON_SECRET = "super-secret-cron-token";
      const noHeaderRes = await cronGET(
        new NextRequest("http://localhost:3000/api/cron/document-expiry"),
      );
      assert.equal(noHeaderRes.status, 401);

      const badHeaderRes = await cronPOST(
        new NextRequest("http://localhost:3000/api/cron/document-expiry", {
          method: "POST",
          headers: { authorization: "Bearer wrong-token" },
        }),
      );
      assert.equal(badHeaderRes.status, 401);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.CRON_SECRET;
      } else {
        process.env.CRON_SECRET = prevSecret;
      }
    }
  });
});

describe("Admin expiry paper-level filtering and unified VAT paper name", () => {
  it("matches a company with expired CRN and 19-day expiring VAT under both filters with accurate counts", () => {
    const mixedCompany = {
      id: "comp-mixed",
      overallState: "expired" as const,
      papers: {
        commercial_registration: { state: "expired" as const },
        tax_card: { state: "valid" as const },
        import_card: { state: "missing" as const },
        vat: { state: "expiring" as const },
      },
    };
    const expiringOnlyCompany = {
      id: "comp-expiring",
      overallState: "expiring" as const,
      papers: {
        commercial_registration: { state: "valid" as const },
        tax_card: { state: "expiring" as const },
        import_card: { state: "missing" as const },
        vat: { state: "missing" as const },
      },
    };
    const validCompany = {
      id: "comp-valid",
      overallState: "valid" as const,
      papers: {
        commercial_registration: { state: "valid" as const },
        tax_card: { state: "valid" as const },
        import_card: { state: "valid" as const },
        vat: { state: "valid" as const },
      },
    };

    const allRows = [mixedCompany, expiringOnlyCompany, validCompany];
    const counts = countCompanyExpiryFilters(allRows);
    const expiredFiltered = allRows.filter((r) => matchesCompanyExpiryFilter(r, "expired"));
    const expiringFiltered = allRows.filter((r) => matchesCompanyExpiryFilter(r, "expiring"));

    assert.equal(counts.all, 3);
    assert.equal(counts.expired, 1);
    assert.equal(counts.expiring, 2);
    assert.equal(counts.valid, 1);

    assert.deepEqual(
      expiredFiltered.map((r) => r.id),
      ["comp-mixed"],
    );
    assert.deepEqual(
      expiringFiltered.map((r) => r.id),
      ["comp-mixed", "comp-expiring"],
    );
    assert.equal(counts.expired, expiredFiltered.length);
    assert.equal(counts.expiring, expiringFiltered.length);
  });

  it("uses «شهادة القيمة المضافة» consistently across form, admin view, alerts, and reminders", async () => {
    assert.equal(COMPANY_DOCUMENT_TYPE_LABELS.vat, "شهادة القيمة المضافة");

    const repoRoot = process.cwd();
    const formSrc = fs.readFileSync(
      path.join(repoRoot, "src/components/company/company-form.tsx"),
      "utf8",
    );
    const adminViewSrc = fs.readFileSync(
      path.join(repoRoot, "src/components/company/admin-company-expiry-view.tsx"),
      "utf8",
    );

    assert.match(formSrc, /رقم شهادة القيمة المضافة/);
    assert.match(formSrc, /تاريخ انتهاء شهادة القيمة المضافة/);
    assert.match(adminViewSrc, /<th>شهادة القيمة المضافة<\/th>/);
    assert.match(adminViewSrc, /وشهادة القيمة المضافة/);

    const company = makeBaseCompany({ vat_expiry: "2026-07-04" });
    const alerts = getCompanyExpiryAlerts(company, [], "2026-06-15");
    assert.equal(alerts[0]?.labelAr, "شهادة القيمة المضافة");

    const db = createExpiryTestDb({
      companies: [
        {
          id: "comp-vat-label",
          name: "شركة الوفاء",
          phone: "01001112223",
          commercial_registration_expiry: null,
          tax_card_expiry: null,
          import_card_expiry: null,
          vat_expiry: "2026-07-15", // 30 days left
        },
      ],
      profiles: [
        {
          id: "cust-vat",
          company_id: "comp-vat-label",
          role: "customer",
          phone: "01001112223",
          is_active: true,
        },
      ],
      whatsapp_conversations: [
        {
          id: "conv-vat",
          wa_id: "201001112223",
          wa_user_id: null,
          window_expires_at: "2026-06-16T09:00:00Z",
          updated_at: "2026-06-15T08:00:00Z",
        },
      ],
    });

    const capturedNotifs: Array<{ title: string; message: string }> = [];
    const capturedWa: string[] = [];

    await runDocumentExpiryReminders({
      now: new Date("2026-06-15T09:00:00Z"),
      admin: db,
      createNotification: async (args) => {
        capturedNotifs.push({ title: args.title, message: args.message });
        return { ok: true, sentCount: 1 };
      },
      sendText: async (_target, body) => {
        capturedWa.push(body);
        return { waMessageId: "wamid-vat-1" };
      },
      sendTemplate: async () => ({ waMessageId: "wamid-vat-tpl" }),
    });

    assert.equal(capturedNotifs[0]?.title, "تنبيه تجديد شهادة القيمة المضافة");
    assert.match(capturedNotifs[0]?.message ?? "", /^شهادة القيمة المضافة الخاص بشركة/);
    assert.equal(
      capturedWa[0],
      "شهادة القيمة المضافة الخاص بشركة شركة الوفاء ينتهي بتاريخ 2026-07-15، باقي 30 يوم. يرجى تجديده.",
    );
  });
});
