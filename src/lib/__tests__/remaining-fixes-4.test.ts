import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { DocumentUploadModal } from "@/components/documents/document-upload-modal";
import { uploadCustomerDocumentAction } from "@/lib/documents/actions";
import { runDocumentExpiryReminders } from "@/lib/company/expiry-reminders";
import {
  buildHeaderExpiryAlertFromAlerts,
  getCompanyExpiryAlerts,
} from "@/lib/company/expiry";
import { COMPANY_EXPIRY_UPDATED_EVENT } from "@/lib/company/expiry-sync";
import { formatShipmentActivityActionLabel } from "@/lib/shipments/price-correction";
import { DEFAULT_DOCUMENT_TYPES, type Company } from "@/types";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number],
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssTokenMap(css: string, selector: string): Record<string, string> {
  const idx = css.indexOf(selector);
  assert.ok(idx !== -1, `Missing CSS block: ${selector}`);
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
  const body = css.slice(open + 1, close);
  const tokens: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function resolveHex(val: string, tokens: Record<string, string>, seen = new Set<string>()): string {
  const trimmed = val.trim();
  const m = trimmed.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (m && !seen.has(m[1]) && tokens[m[1]]) {
    seen.add(m[1]);
    return resolveHex(tokens[m[1]], tokens, seen);
  }
  return trimmed;
}

type Row = Record<string, unknown>;

function createDocReminderDb(seed: {
  profiles?: Row[];
  companies?: Row[];
  company_documents?: Row[];
  documents?: Row[];
  document_reminders?: Row[];
  whatsapp_conversations?: Row[];
}) {
  const tables: Record<string, Row[]> = {
    profiles: [...(seed.profiles ?? [])],
    companies: [...(seed.companies ?? [])],
    company_documents: [...(seed.company_documents ?? [])],
    documents: [...(seed.documents ?? [])],
    document_reminders: [...(seed.document_reminders ?? [])],
    whatsapp_conversations: [...(seed.whatsapp_conversations ?? [])],
  };

  function makeQuery(table: string) {
    const rows = tables[table];
    if (!rows) throw new Error(`Unknown table: ${table}`);
    let op: "select" | "insert" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          if (table === "document_reminders") {
            const dup = rows.some(
              (r) =>
                r.company_id === raw.company_id &&
                r.document_key === raw.document_key &&
                r.expires_on === raw.expires_on &&
                r.threshold_days === raw.threshold_days,
            );
            if (dup) {
              return {
                data: null,
                error: { code: "23505", message: "duplicate key" },
              };
            }
          }
          const copy: Row = { id: raw.id || crypto.randomUUID(), ...raw };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: inserted, error: null };
      }

      const matched = rows.filter((r) => filters.every((fn) => fn(r)));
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
      order() {
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        return { data: (res.data as Row[])[0] ?? null, error: res.error };
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return execute().then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    tables,
    from: (t: string) => makeQuery(t),
    storage: {
      from() {
        return {
          async upload(storagePath: string) {
            return { data: { path: storagePath }, error: null };
          },
          async remove() {
            return { data: [], error: null };
          },
        };
      },
    },
  };
}

describe("Remaining 4 Fixes", () => {
  it("Item 1: fixes .landing-station--current .landing-station__number contrast to >= 4.5:1 in light mode and preserves dark mode", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(
      css,
      /\.landing-station--current\s+\.landing-station__number\s*\{[^}]*color:\s*var\(--color-accent-ink\);[^}]*background-color:\s*var\(--color-accent\);/,
    );
    assert.match(
      css,
      /html\[data-theme="dark"\]\s+\.landing-station--current\s+\.landing-station__number\s*\{[^}]*color:\s*var\(--color-text-accent\);/,
    );

    const light = extractCssTokenMap(css, ":root {");
    const dark = { ...light, ...extractCssTokenMap(css, 'html[data-theme="dark"] {') };

    const lightRatio = contrastRatio(
      hexToRgb(resolveHex(light["--color-accent-ink"], light)),
      hexToRgb(resolveHex(light["--color-accent"], light)),
    );
    assert.ok(lightRatio >= 4.5, `Light contrast ratio must be >= 4.5, got ${lightRatio.toFixed(2)}`);

    const darkFg = hexToRgb(resolveHex(dark["--color-text-accent"], dark));
    // Dark bg is rgba(245,197,0,0.14) composited over #141414
    const alpha = 0.14;
    const baseBg: [number, number, number] = [20, 20, 20];
    const blendedDarkBg: [number, number, number] = [
      Math.round(245 * alpha + baseBg[0] * (1 - alpha)),
      Math.round(197 * alpha + baseBg[1] * (1 - alpha)),
      Math.round(0 * alpha + baseBg[2] * (1 - alpha)),
    ];
    const darkRatio = contrastRatio(darkFg, blendedDarkBg);
    assert.ok(darkRatio >= 4.5, `Dark contrast ratio must be >= 4.5, got ${darkRatio.toFixed(2)}`);
  });

  it("Item 2: adds expires_at migration 0039, modal input for all 8 document types, server validation, and reminder engine integration", async () => {
    const mig = readRepoFile("supabase/migrations/0039_documents_expires_at.sql");
    assert.match(mig, /ALTER TABLE public\.documents/);
    assert.match(mig, /ADD COLUMN IF NOT EXISTS expires_at date NULL/);

    // Customer modal (/my-documents) renders expires_at input & all 8 types
    const customerModalHtml = renderToStaticMarkup(
      React.createElement(DocumentUploadModal, {
        isOpen: true,
        onClose: () => {},
      }),
    );
    assert.match(customerModalHtml, /name="expires_at"/);
    assert.match(customerModalHtml, /type="date"/);
    assert.match(customerModalHtml, /تاريخ الانتهاء \(اختياري\)/);
    for (const docType of DEFAULT_DOCUMENT_TYPES) {
      assert.ok(customerModalHtml.includes(docType), `Missing document type ${docType}`);
    }

    // Admin modal (/documents) also renders expires_at input & customer selector
    const adminModalHtml = renderToStaticMarkup(
      React.createElement(DocumentUploadModal, {
        isOpen: true,
        onClose: () => {},
        customers: [{ id: "c-1", full_name: "عميل تجريبي", email: "c@example.com" }],
      }),
    );
    assert.match(adminModalHtml, /name="expires_at"/);
    assert.match(adminModalHtml, /id="admin-doc-customer-select"/);

    // Server action saves expires_at + company_id for customer upload and rejects invalid date
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const mock = createDocReminderDb({
      profiles: [{ id: customerId, company_id: companyId, role: "customer", is_active: true }],
      companies: [
        {
          id: companyId,
          name: "شركة النور",
          phone: "01001234567",
          commercial_registration_expiry: null,
          tax_card_expiry: null,
          import_card_expiry: null,
          vat_expiry: null,
        },
      ],
    });

    const badFd = new FormData();
    badFd.set("file", new File([new Uint8Array([1, 2, 3])], "a.pdf", { type: "application/pdf" }));
    badFd.set("expires_at", "2026-02-30");
    const badRes = await uploadCustomerDocumentAction(badFd, {
      requireAuth: async () => ({
        id: customerId,
        email: "c@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createClient: async () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(badRes.success, false);
    assert.equal(mock.tables.documents.length, 0);

    const goodFd = new FormData();
    goodFd.set("file", new File([new Uint8Array([1, 2, 3])], "origin.pdf", { type: "application/pdf" }));
    goodFd.set("title", "شهادة منشأ أصلية");
    goodFd.set("document_type", "شهادة منشأ");
    goodFd.set("expires_at", "2026-07-15"); // exactly 30 days after 2026-06-15
    const goodRes = await uploadCustomerDocumentAction(goodFd, {
      requireAuth: async () => ({
        id: customerId,
        email: "c@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createClient: async () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(goodRes.success, true);
    assert.equal(mock.tables.documents.length, 1);
    assert.equal(mock.tables.documents[0].expires_at, "2026-07-15");
    assert.equal(mock.tables.documents[0].company_id, companyId);

    // Reminder engine picks up public.documents.expires_at at 30-day threshold & deduplicates
    const notifs: Array<{ link?: string; title: string }> = [];
    const run1 = await runDocumentExpiryReminders({
      now: new Date("2026-06-15T09:00:00Z"),
      admin: mock,
      createNotification: async (args) => {
        notifs.push({ link: args.link ?? undefined, title: args.title });
        return { ok: true, sentCount: 1 };
      },
      sendText: async () => ({ waMessageId: "wamid-1" }),
      sendTemplate: async () => ({ waMessageId: "wamid-tpl-1" }),
    });
    assert.equal(run1.sentCount, 1);
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].link, "/my-documents");
    assert.match(notifs[0].title, /شهادة منشأ أصلية/);
    assert.equal(mock.tables.document_reminders.length, 1);
    assert.equal(
      mock.tables.document_reminders[0].document_key,
      `document:${mock.tables.documents[0].id}`,
    );

    const run2 = await runDocumentExpiryReminders({
      now: new Date("2026-06-15T09:00:00Z"),
      admin: mock,
      createNotification: async () => ({ ok: true, sentCount: 1 }),
      sendText: async () => ({ waMessageId: "wamid-2" }),
      sendTemplate: async () => ({ waMessageId: "wamid-tpl-2" }),
    });
    assert.equal(run2.sentCount, 0);
    assert.equal(run2.skippedAlreadySent, 1);
    assert.equal(mock.tables.document_reminders.length, 1);
  });

  it("Item 3: keeps page warning banner and Header expiry badge synchronized via CompanyPageClient + event", () => {
    const clientSrc = readRepoFile("src/components/company/company-page-client.tsx");
    assert.match(clientSrc, /dispatchCompanyExpiryAlert/);
    assert.match(clientSrc, /onCompanySaved/);
    assert.match(clientSrc, /onDocumentSaved/);
    assert.match(clientSrc, /onDocumentDeleted/);

    const headerSrc = readRepoFile("src/components/layout/header.tsx");
    assert.match(headerSrc, /COMPANY_EXPIRY_UPDATED_EVENT/);
    assert.match(headerSrc, /setLiveExpiryAlert/);
    assert.equal(COMPANY_EXPIRY_UPDATED_EVENT, "out:company-expiry-updated");

    const baseCompany: Company = {
      id: "c-1",
      name: "شركة النيل",
      commercial_registration_number: "1",
      tax_card_number: "2",
      import_card_number: "3",
      vat_number: "4",
      commercial_registration_expiry: "2026-06-10",
      tax_card_expiry: null,
      import_card_expiry: null,
      vat_expiry: null,
      address: null,
      phone: null,
      email: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    const alerts = getCompanyExpiryAlerts(baseCompany, [], "2026-06-15", [
      { id: "d-9", title: "بوليصة", document_type: "بوليصة شحن", expires_at: "2026-06-25" },
    ]);
    assert.equal(alerts.length, 2);
    const headerAlert = buildHeaderExpiryAlertFromAlerts(alerts, "/company");
    assert.equal(headerAlert?.state, "expired");
    assert.equal(headerAlert?.expiredCount, 1);
    assert.equal(headerAlert?.expiringCount, 1);
  });

  it("Item 4: maps form_46_confirmed, stage_assigned, and stage_assignment_cleared to readable Arabic titles", () => {
    assert.equal(formatShipmentActivityActionLabel("form_46_confirmed"), "تأكيد رقم 46 الجمركي");
    assert.equal(formatShipmentActivityActionLabel("form_46_recorded"), "تسجيل رقم 46 الجمركي");
    assert.equal(formatShipmentActivityActionLabel("stage_assigned"), "تعيين مسؤول للمرحلة");
    assert.equal(
      formatShipmentActivityActionLabel("stage_assignment_cleared"),
      "إلغاء تعيين مسؤول المرحلة",
    );
    assert.notEqual(
      formatShipmentActivityActionLabel("form_46_confirmed"),
      "form_46_confirmed",
    );
    assert.notEqual(formatShipmentActivityActionLabel("stage_assigned"), "stage_assigned");
    assert.notEqual(
      formatShipmentActivityActionLabel("stage_assignment_cleared"),
      "stage_assignment_cleared",
    );
  });
});
