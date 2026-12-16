import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  normalizePhone,
  validateEmailAddress,
} from "../whatsapp/phone";
import { verifyMetaSignature } from "../../app/api/whatsapp/webhook/route";
import {
  buildAccountReadyClosingMessage,
  CLOSING_MESSAGE_NEUTRAL,
  mintPasswordSetupLink,
  PASSWORD_LINK_FAILED_REASON,
  STAFF_EMAIL_CONFLICT_REASON,
  provisionCustomerAccount,
} from "../whatsapp/account";
import { handleAuthCallback } from "../auth/callback-handler";
import { RECOVERY_COOKIE_NAME } from "../auth/constants";
import {
  INTAKE_QUESTIONS,
  SHIPMENT_ATTACHMENT_RECEIVED_ACK,
  SHIPMENT_MESSAGE_RECEIVED_ACK,
  SHIPMENT_UNCLASSIFIED_ATTACHMENT_RECEIVED_ACK,
  extractInboundMessages,
  handleInboundMessage,
  isConversationWindowOpen,
  parseGoodsCategoryAnswer,
  processDeliveryStatuses,
  storeShipmentAttachment,
} from "../whatsapp/session";
import {
  buildInteractiveButtonsPayload,
  buildOutboundTextPayload,
  buildTemplatePayload,
  type WhatsAppRecipient,
} from "../whatsapp/client";
import { convertIntakeDraftCore } from "../whatsapp/convert";
import {
  getContactWhatsAppThread,
  getShipmentWhatsAppThread,
} from "../whatsapp/queries";
import {
  sendShipmentWhatsAppMessageAction,
  sendWhatsAppMessageToConversationAction,
} from "../whatsapp/shipment-messaging";
import { submitPriceEstimateAction } from "../shipments/pricing-actions";
import { createOrSaveShipmentAction } from "../shipments/actions";

const REPO_ROOT = path.resolve(process.cwd());

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

// ─── Minimal In-Memory Supabase Mock for Deterministic Unit Acceptance Tests ──

type Row = Record<string, unknown>;

function createInMemorySupabase(seed: {
  profiles?: Row[];
  companies?: Row[];
  shipments?: Row[];
  documents?: Row[];
} = {}) {
  const tables: Record<string, Row[]> = {
    profiles: [...(seed.profiles || [])],
    companies: [...(seed.companies || [])],
    shipments: [...(seed.shipments || [])],
    documents: [...(seed.documents || [])],
    shipment_pricing: [],
    shipment_pricing_history: [],
    shipment_stage_history: [],
    whatsapp_contacts: [],
    whatsapp_conversations: [],
    whatsapp_messages: [],
    whatsapp_intake_drafts: [],
    whatsapp_intake_documents: [],
  };
  const authUsers: Array<{ id: string; email: string; phone?: string; email_confirm?: boolean }> = [];
  const generatedLinks: Array<{ type: string; email: string; redirectTo?: string }> = [];
  const uploadedFiles = new Map<string, { contentType: string; size: number }>();
  const signedUrlCalls: Array<{ path: string; expiresIn: number }> = [];

  function buildQuery(tableName: string) {
    const rows = tables[tableName];
    if (!rows) throw new Error(`Unknown table ${tableName}`);

    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let expectSingle: "none" | "single" | "maybeSingle" = "none";

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          if (tableName === "whatsapp_messages" && raw.wa_message_id) {
            const dup = rows.find((r) => r.wa_message_id === raw.wa_message_id);
            if (dup) {
              return { data: null, error: { code: "23505", message: "duplicate key" } };
            }
          }
          if (
            tableName === "documents" &&
            raw.shipment_id != null &&
            raw.document_type != null
          ) {
            const dup = rows.find(
              (r) =>
                r.shipment_id === raw.shipment_id &&
                r.document_type === raw.document_type,
            );
            if (dup) {
              return {
                data: null,
                error: {
                  code: "23505",
                  message:
                    'duplicate key value violates unique constraint "documents_shipment_document_type_idx"',
                },
              };
            }
          }
          const copy: Row = {
            id: raw.id || crypto.randomUUID(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...raw,
          };
          rows.push(copy);
          inserted.push(copy);
        }
        if (expectSingle !== "none") {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (op === "upsert") {
        const raw = payload as Row;
        const idx = rows.findIndex((r) => r.id === raw.id);
        const copy: Row = {
          updated_at: new Date().toISOString(),
          ...(idx >= 0 ? rows[idx] : { created_at: new Date().toISOString() }),
          ...raw,
        };
        if (idx >= 0) rows[idx] = copy;
        else rows.push(copy);
        return { data: expectSingle !== "none" ? copy : [copy], error: null };
      }

      if (op === "update") {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const row of matched) {
          Object.assign(row, payload as Row, { updated_at: new Date().toISOString() });
        }
        if (expectSingle !== "none") {
          return { data: matched[0] ?? null, error: null };
        }
        return { data: matched, error: null };
      }

      if (op === "delete") {
        for (let i = rows.length - 1; i >= 0; i--) {
          if (filters.every((f) => f(rows[i]))) rows.splice(i, 1);
        }
        return { data: null, error: null };
      }

      let matched = rows.filter((r) => filters.every((f) => f(r)));
      if (orderCol) {
        const col = orderCol;
        matched = [...matched].sort((a, b) => {
          const av = String(a[col] || "");
          const bv = String(b[col] || "");
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      if (expectSingle !== "none") {
        return { data: matched[0] ?? null, error: null };
      }
      return { data: matched, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(data: unknown) {
        op = "insert";
        payload = data;
        return builder;
      },
      upsert(data: unknown) {
        op = "upsert";
        payload = data;
        return builder;
      },
      update(data: unknown) {
        op = "update";
        payload = data;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      ilike(col: string, pattern: string) {
        const regex = new RegExp(
          "^" +
            pattern
              .replace(/\\([%_\\])/g, "$1")
              .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
              .replace(/%/g, ".*")
              .replace(/_/g, ".") +
            "$",
          "i",
        );
        filters.push((r) => typeof r[col] === "string" && regex.test(String(r[col])));
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      is(col: string, val: unknown) {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      not(col: string, operator: string, val: unknown) {
        if (operator === "is") {
          filters.push((r) => (r[col] ?? null) !== val);
        } else if (operator === "eq") {
          filters.push((r) => r[col] !== val);
        }
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      single() {
        expectSingle = "single";
        return execute();
      },
      maybeSingle() {
        expectSingle = "maybeSingle";
        return execute();
      },
      then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
        return execute().then(resolve, reject);
      },
    };

    return builder;
  }

  const client = {
    from: (table: string) => buildQuery(table),
    auth: {
      admin: {
        async createUser(params: {
          email: string;
          phone?: string;
          email_confirm?: boolean;
        }) {
          const dup = authUsers.find(
            (u) => u.email.toLowerCase() === params.email.toLowerCase(),
          );
          if (dup) return { data: { user: null }, error: { message: "User already exists" } };
          const id = crypto.randomUUID();
          authUsers.push({ id, ...params });
          return { data: { user: { id, email: params.email } }, error: null };
        },
        async generateLink(params: {
          type: string;
          email: string;
          options?: { redirectTo?: string };
        }) {
          generatedLinks.push({
            type: params.type,
            email: params.email,
            redirectTo: params.options?.redirectTo,
          });
          return {
            data: {
              properties: {
                hashed_token: "hashed_recovery_tok_123",
                action_link: `https://example.supabase.co/auth/v1/verify?type=recovery&token=implicit_ignored#access_token=abc`,
              },
            },
            error: null,
          };
        },
      },
    },
    storage: {
      from() {
        return {
          async upload(storagePath: string, buffer: Buffer, opts: { contentType: string }) {
            uploadedFiles.set(storagePath, {
              contentType: opts.contentType,
              size: buffer.byteLength,
            });
            return { data: { path: storagePath }, error: null };
          },
          async remove(paths: string[]) {
            for (const p of paths) uploadedFiles.delete(p);
            return { data: [], error: null };
          },
          async createSignedUrl(storagePath: string, expiresIn: number) {
            signedUrlCalls.push({ path: storagePath, expiresIn });
            return {
              data: {
                signedUrl: `https://storage.example.test/sign/documents/${encodeURIComponent(storagePath)}?expires=${expiresIn}`,
              },
              error: null,
            };
          },
        };
      },
    },
  };

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: client as any,
    tables,
    authUsers,
    generatedLinks,
    uploadedFiles,
    signedUrlCalls,
  };
}

describe("Phase 1 WhatsApp Intake — Security & Webhook Signature", () => {
  it("verifies valid HMAC-SHA256 X-Hub-Signature-256 and rejects missing or tampered signatures", () => {
    const secret = "test_app_secret_123";
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const validSig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(Buffer.from(body, "utf8")).digest("hex");

    assert.equal(verifyMetaSignature(body, validSig, secret), true);
    assert.equal(verifyMetaSignature(body, null, secret), false);
    assert.equal(verifyMetaSignature(body, "sha256=deadbeef", secret), false);
    assert.equal(verifyMetaSignature(body + " ", validSig, secret), false);
  });

  it("normalizes phones consistently and rejects malformed emails", () => {
    assert.deepEqual(normalizePhone("+20 100-123-4567"), {
      waId: "201001234567",
      e164: "+201001234567",
    });
    assert.deepEqual(normalizePhone("00201001234567"), {
      waId: "201001234567",
      e164: "+201001234567",
    });

    assert.equal(validateEmailAddress("karem@").valid, false);
    assert.equal(validateEmailAddress("karem.gmail.com").valid, false);
    assert.equal(validateEmailAddress("ka rem@gmail.com").valid, false);
    assert.equal(validateEmailAddress("user@nodot").valid, false);
    assert.deepEqual(validateEmailAddress("  Karem.Test@Example.COM "), {
      valid: true,
      normalized: "karem.test@example.com",
    });
  });

  it("confirms no admin client in client components and migration 0025 RLS has no client policies", () => {
    // Ensure no client component imports src/lib/supabase/admin
    const intakeQueue = readFile("src/components/whatsapp/intake-queue-table.tsx");
    const intakeDetail = readFile("src/components/whatsapp/intake-detail-view.tsx");
    const shipmentPanel = readFile("src/components/whatsapp/shipment-whatsapp-panel.tsx");
    assert.doesNotMatch(intakeQueue, /supabase\/admin/);
    assert.doesNotMatch(intakeDetail, /supabase\/admin/);
    assert.doesNotMatch(shipmentPanel, /supabase\/admin/);
    assert.doesNotMatch(intakeDetail, /إنشاء عميل|createCustomer/i);

    // Ensure migration 0025 enables RLS on all 5 tables with no client policies
    const migration = readFile("supabase/migrations/0025_whatsapp_intake.sql");
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
    assert.doesNotMatch(migration, /CREATE POLICY/i);
  });
});

describe("Phase 1 WhatsApp Intake — Acceptance Tests 1 through 8", () => {
  it("AT 1, 2, 3, 4, 7, 8: full conversation, bad email rejection, PDF+image upload, fresh account provisioning, conversion, and webhook replay idempotency", async () => {
    const mock = createInMemorySupabase();
    const sentReplies: string[] = [];

    const deps = {
      admin: mock.client,
      origin: "https://out-pi-sable.vercel.app",
      sendText: async (_to: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.out.${sentReplies.length}` };
      },
      markRead: async () => {},
      downloadMedia: async (mediaId: string) => {
        if (mediaId === "media-pdf-1") {
          return {
            buffer: Buffer.from("%PDF-1.4 sample invoice"),
            mimeType: "application/pdf",
            fileSize: 23,
          };
        }
        return {
          buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
          mimeType: "image/jpeg",
          fileSize: 4,
        };
      },
      provisionAccount: (input: Parameters<typeof provisionCustomerAccount>[0]) =>
        provisionCustomerAccount(input, { admin: mock.client }),
    };

    const waId = "201001112233";

    // AT1: Send "مرحبا" -> bot greets and asks question 1
    const r0 = await handleInboundMessage(
      { waMessageId: "wamid.1", fromWaId: waId, fromUserId: null, profileName: "أحمد محمود", type: "text", textBody: "مرحبا" },
      deps,
    );
    assert.equal(r0.duplicate, false);
    assert.ok(sentReplies[0].includes(INTAKE_QUESTIONS[0].prompt));

    // AT8: Replay wamid.1 -> ignored, only 1 inbound message row
    const r0Dup = await handleInboundMessage(
      { waMessageId: "wamid.1", fromWaId: waId, fromUserId: null, profileName: "أحمد محمود", type: "text", textBody: "مرحبا" },
      deps,
    );
    assert.equal(r0Dup.duplicate, true);
    assert.equal(
      mock.tables.whatsapp_messages.filter((m) => m.wa_message_id === "wamid.1").length,
      1,
    );

    // AT2: Answer all 8 questions
    const answers = [
      "شركة سيول للتجارة",
      "كوريا الجنوبية",
      "ميناء الإسكندرية",
      "قطع غيار سيارات أصلية",
      "45",
      "كراتين",
      "1250.5",
      "لا",
    ];
    for (let i = 0; i < answers.length; i++) {
      await handleInboundMessage(
        { waMessageId: `wamid.q.${i}`, fromWaId: waId, fromUserId: null, type: "text", textBody: answers[i] },
        deps,
      );
    }
    assert.equal(sentReplies[sentReplies.length - 1], INTAKE_QUESTIONS[8].prompt);

    // Send bad emails -> re-asks without advancing
    await handleInboundMessage(
      { waMessageId: "wamid.bad1", fromWaId: waId, fromUserId: null, type: "text", textBody: "karem@" },
      deps,
    );
    assert.match(sentReplies[sentReplies.length - 1], /البريد الإلكتروني غير صحيح/);
    assert.equal(mock.tables.whatsapp_conversations[0].step_key, "customer_email");

    await handleInboundMessage(
      { waMessageId: "wamid.bad2", fromWaId: waId, fromUserId: null, type: "text", textBody: "karem.gmail.com" },
      deps,
    );
    assert.match(sentReplies[sentReplies.length - 1], /البريد الإلكتروني غير صحيح/);
    assert.equal(mock.tables.whatsapp_conversations[0].step_key, "customer_email");

    // Send valid email -> advances to goods_category
    await handleInboundMessage(
      { waMessageId: "wamid.email", fromWaId: waId, fromUserId: null, type: "text", textBody: "ahmed.new@example.com" },
      deps,
    );
    assert.equal(sentReplies[sentReplies.length - 1], INTAKE_QUESTIONS[9].prompt);

    // Send goods_category -> advances to preliminary_invoice
    await handleInboundMessage(
      { waMessageId: "wamid.cat", fromWaId: waId, fromUserId: null, type: "text", textBody: "2" },
      deps,
    );
    assert.equal(sentReplies[sentReplies.length - 1], INTAKE_QUESTIONS[10].prompt);

    // AT3 + AT4: Send PDF invoice -> completes draft, creates auth user + customer profile + sends reset email
    const pdfRes = await handleInboundMessage(
      {
        waMessageId: "wamid.pdf",
        fromWaId: waId,
        fromUserId: null,
        type: "document",
        mediaId: "media-pdf-1",
        mimeType: "application/pdf",
        fileName: "proforma-invoice.pdf",
      },
      deps,
    );
    assert.ok(pdfRes.draftId);
    const expectedMintedUrl =
      "https://out-pi-sable.vercel.app/auth/callback?token_hash=hashed_recovery_tok_123&type=recovery&next=%2Freset-password";
    assert.equal(
      sentReplies[sentReplies.length - 1],
      buildAccountReadyClosingMessage(expectedMintedUrl),
    );
    assert.ok(sentReplies[sentReplies.length - 1].includes("token_hash=hashed_recovery_tok_123"));
    assert.doesNotMatch(sentReplies[sentReplies.length - 1], /#access_token/);

    // Send photographed invoice as image -> attached to the same draft
    await handleInboundMessage(
      {
        waMessageId: "wamid.img",
        fromWaId: waId,
        fromUserId: null,
        type: "image",
        mediaId: "media-img-1",
        mimeType: "image/jpeg",
        caption: "فاتورة تجارية",
      },
      deps,
    );

    // Replay wamid.pdf -> duplicate ignored, still only 1 draft
    const pdfDup = await handleInboundMessage(
      {
        waMessageId: "wamid.pdf",
        fromWaId: waId,
        fromUserId: null,
        type: "document",
        mediaId: "media-pdf-1",
        mimeType: "application/pdf",
        fileName: "proforma-invoice.pdf",
      },
      deps,
    );
    assert.equal(pdfDup.duplicate, true);
    assert.equal(mock.tables.whatsapp_intake_drafts.length, 1);

    // Verify AT3: both PDF and image stored with right types
    assert.equal(mock.tables.whatsapp_intake_documents.length, 2);
    assert.equal(mock.tables.whatsapp_intake_documents[0].document_type, "preliminary_invoice");
    assert.equal(mock.tables.whatsapp_intake_documents[0].mime_type, "application/pdf");
    assert.equal(mock.tables.whatsapp_intake_documents[1].document_type, "commercial_invoice");
    assert.equal(mock.tables.whatsapp_intake_documents[1].mime_type, "image/jpeg");

    // Verify AT4: auth user + customer profile + generateLink recovery link + draft linked
    assert.equal(mock.authUsers.length, 1);
    assert.equal(mock.tables.profiles.length, 1);
    assert.equal(mock.tables.profiles[0].role, "customer");
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_status, "created");
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_error, null);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].customer_id, mock.authUsers[0].id);
    assert.equal(mock.generatedLinks.length, 1);
    assert.equal(mock.generatedLinks[0].type, "recovery");
    assert.equal(mock.generatedLinks[0].email, "ahmed.new@example.com");
    assert.match(mock.generatedLinks[0].redirectTo || "", /\/auth\/callback\?next=%2Freset-password$/);

    // Verify AT7: operator converts draft straight to awaiting_pricing shipment with goods_category & files attached
    const convRes = await convertIntakeDraftCore(pdfRes.draftId!, "admin-op-1", mock.client);
    assert.equal(convRes.success, true);
    assert.equal(convRes.message, "تم تحويل الطلب إلى شحنة وإرسالها للتسعير بنجاح.");
    assert.ok(convRes.shipmentId);
    assert.equal(mock.tables.shipments.length, 1);
    assert.equal(mock.tables.shipments[0].status, "awaiting_pricing");
    assert.equal(mock.tables.shipments[0].goods_category, "industrial");
    assert.equal(mock.tables.companies.length, 1);
    assert.equal(mock.tables.documents.length, 2);
    assert.equal(mock.tables.documents[0].document_type, "فاتورة مبدئية");
    assert.equal(mock.tables.documents[1].document_type, "commercial_invoice");
    assert.equal(mock.tables.whatsapp_intake_drafts[0].status, "converted");
    assert.equal(
      mock.tables.whatsapp_intake_drafts[0].converted_shipment_id,
      convRes.shipmentId,
    );

    // submitPriceEstimateAction succeeds immediately on the freshly converted shipment
    const estForm = new FormData();
    estForm.set("shipment_id", convRes.shipmentId!);
    estForm.set("estimated_min_price", "4500");
    estForm.set("estimated_max_price", "6000");
    estForm.set("currency", "EGP");
    const priceRes = await submitPriceEstimateAction(estForm, {
      requireRole: async () => ({
        id: "admin-op-1",
        email: "admin@out.example.com",
        role: "admin",
        fullName: "Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      createNotification: async () => ({ ok: true, sentCount: 1 }),
      revalidatePath: () => {},
    });
    assert.equal(priceRes.success, true);
    assert.equal(mock.tables.shipments[0].status, "price_proposed");
    assert.equal(mock.tables.shipment_pricing.length, 1);
  });

  it("AT 5: existing customer email links without creating a duplicate user", async () => {
    const existingCustomerId = crypto.randomUUID();
    const mock = createInMemorySupabase({
      profiles: [
        {
          id: existingCustomerId,
          email: "existing.customer@example.com",
          phone: "+201009998877",
          role: "customer",
          company_id: "comp-1",
          full_name: "عميل سابق",
        },
      ],
    });
    const draftId = crypto.randomUUID();
    mock.tables.whatsapp_intake_drafts.push({
      id: draftId,
      status: "collecting",
      account_status: "pending",
    });

    const result = await provisionCustomerAccount(
      {
        draftId,
        email: "EXISTING.CUSTOMER@example.com",
        waId: "201009998877",
      },
      {
        admin: mock.client,
      },
    );

    assert.equal(result.accountStatus, "linked_existing");
    assert.equal(result.customerId, existingCustomerId);
    assert.equal(mock.authUsers.length, 0);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_status, "linked_existing");
  });

  it("AT 6: admin email fails cleanly with Arabic reason and neutral closing message", async () => {
    const adminId = crypto.randomUUID();
    const mock = createInMemorySupabase({
      profiles: [
        {
          id: adminId,
          email: "staff.admin@example.com",
          phone: "+201000000001",
          role: "admin",
          company_id: null,
          full_name: "مدير النظام",
        },
      ],
    });
    const sentReplies: string[] = [];
    const deps = {
      admin: mock.client,
      sendText: async (_to: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.out.${sentReplies.length}` };
      },
      markRead: async () => {},
      downloadMedia: async () => ({
        buffer: Buffer.from("%PDF-1.4"),
        mimeType: "application/pdf",
        fileSize: 8,
      }),
      provisionAccount: (input: Parameters<typeof provisionCustomerAccount>[0]) =>
        provisionCustomerAccount(input, {
          admin: mock.client,
        }),
    };

    const waId = "201005556677";
    await handleInboundMessage({ waMessageId: "a0", fromWaId: waId, fromUserId: null, type: "text", textBody: "مرحبا" }, deps);
    const seq = ["المورد", "الصين", "السخنة", "أجهزة", "10", "كراتين", "500", "لا", "staff.admin@example.com", "صناعية"];
    for (let i = 0; i < seq.length; i++) {
      await handleInboundMessage({ waMessageId: `a${i + 1}`, fromWaId: waId, fromUserId: null, type: "text", textBody: seq[i] }, deps);
    }
    await handleInboundMessage(
      { waMessageId: "a-doc", fromWaId: waId, fromUserId: null, type: "document", mediaId: "m1", mimeType: "application/pdf", fileName: "inv.pdf" },
      deps,
    );

    assert.equal(mock.authUsers.length, 0);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_status, "failed");
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_error, STAFF_EMAIL_CONFLICT_REASON);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].status, "ready_for_review");
    assert.equal(sentReplies[sentReplies.length - 1], CLOSING_MESSAGE_NEUTRAL);
    assert.doesNotMatch(sentReplies[sentReplies.length - 1], /أنشأنا لك حساباً/);
  });

  it("extracts inbound messages and ignores unsupported media without changing state", () => {
    const extracted = extractInboundMessages({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: "201001112233", profile: { name: "Karem" } }],
                messages: [
                  { id: "m1", from: "201001112233", type: "text", text: { body: "مرحبا" } },
                  { id: "m2", from: "201001112233", type: "sticker" },
                ],
              },
            },
          ],
        },
      ],
    });
    assert.equal(extracted.length, 2);
    assert.equal(extracted[0].type, "text");
    assert.equal(extracted[0].profileName, "Karem");
    assert.equal(extracted[1].type, "other");
  });
});

describe("WhatsApp BSUID (from_user_id) Support", () => {
  it("parses and persists a text message with only from_user_id (no from) and replies with recipient", async () => {
    const mock = createInMemorySupabase();
    const outboundPayloads: Array<Record<string, unknown>> = [];

    const extracted = extractInboundMessages({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                contacts: [
                  { user_id: "BSUID_USER_001", profile: { name: "Username Customer" } },
                ],
                messages: [
                  {
                    id: "wamid.bsuid.1",
                    from_user_id: "BSUID_USER_001",
                    timestamp: "1765680000",
                    type: "text",
                    text: { body: "مرحبا" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    assert.equal(extracted.length, 1);
    assert.equal(extracted[0].fromWaId, null);
    assert.equal(extracted[0].fromUserId, "BSUID_USER_001");
    assert.equal(extracted[0].profileName, "Username Customer");

    const deps = {
      admin: mock.client,
      markRead: async () => {},
      sendText: async (target: WhatsAppRecipient, body: string) => {
        outboundPayloads.push(buildOutboundTextPayload(target, body));
        return { waMessageId: `wamid.bsuid.out.${outboundPayloads.length}` };
      },
    };

    const r1 = await handleInboundMessage(extracted[0], deps);
    assert.equal(r1.duplicate, false);

    // Contact & conversation created with wa_user_id and wa_id = null
    assert.equal(mock.tables.whatsapp_contacts.length, 1);
    assert.equal(mock.tables.whatsapp_contacts[0].wa_id, null);
    assert.equal(mock.tables.whatsapp_contacts[0].wa_user_id, "BSUID_USER_001");
    assert.equal(mock.tables.whatsapp_conversations.length, 1);
    assert.equal(mock.tables.whatsapp_conversations[0].wa_user_id, "BSUID_USER_001");

    // Inbound row persisted with from_wa_user_id set and wa_id null
    const inbound = mock.tables.whatsapp_messages.find((m) => m.direction === "inbound");
    assert.ok(inbound);
    assert.equal(inbound.wa_id, null);
    assert.equal(inbound.from_wa_user_id, "BSUID_USER_001");

    // Outbound payload uses `recipient` and omits `to`
    assert.equal(outboundPayloads.length, 1);
    assert.equal(outboundPayloads[0].recipient, "BSUID_USER_001");
    assert.equal("to" in outboundPayloads[0], false);

    // Outbound row records the BSUID identifier used
    const outbound = mock.tables.whatsapp_messages.find((m) => m.direction === "outbound");
    assert.ok(outbound);
    assert.equal(outbound.wa_id, null);
    assert.equal(outbound.from_wa_user_id, "BSUID_USER_001");

    // Second message from the same BSUID resumes the same contact & conversation
    await handleInboundMessage(
      {
        waMessageId: "wamid.bsuid.2",
        fromWaId: null,
        fromUserId: "BSUID_USER_001",
        type: "text",
        textBody: "شركة النيل",
      },
      deps,
    );
    assert.equal(mock.tables.whatsapp_contacts.length, 1);
    assert.equal(mock.tables.whatsapp_conversations.length, 1);
    assert.equal(mock.tables.whatsapp_conversations[0].step_key, "country_of_origin");
  });

  it("prefers phone number (`to`) when both from and from_user_id are present, and backfills missing identity on status webhooks", async () => {
    const mock = createInMemorySupabase();
    const outboundPayloads: Array<Record<string, unknown>> = [];

    const extracted = extractInboundMessages({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                contacts: [
                  { wa_id: "201001234567", user_id: "BSUID_BOTH_001", profile: { name: "Phone Name" } },
                ],
                messages: [
                  {
                    id: "wamid.both.1",
                    from: "201001234567",
                    from_user_id: "BSUID_BOTH_001",
                    type: "text",
                    text: { body: "مرحبا" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    assert.equal(extracted.length, 1);
    assert.equal(extracted[0].fromWaId, "201001234567");
    assert.equal(extracted[0].fromUserId, "BSUID_BOTH_001");
    assert.equal(extracted[0].profileName, "Phone Name");

    await handleInboundMessage(extracted[0], {
      admin: mock.client,
      markRead: async () => {},
      sendText: async (target: WhatsAppRecipient, body: string) => {
        outboundPayloads.push(buildOutboundTextPayload(target, body));
        return { waMessageId: "wamid.both.out.1" };
      },
    });

    // Outbound body sends `to` and NEVER `recipient` when phone is known
    assert.equal(outboundPayloads.length, 1);
    assert.equal(outboundPayloads[0].to, "201001234567");
    assert.equal("recipient" in outboundPayloads[0], false);

    // Direct buildOutboundTextPayload assertions
    const phoneOnly = buildOutboundTextPayload({ toWaId: "201001234567", toUserId: "BSUID_X" }, "hi");
    assert.equal(phoneOnly.to, "201001234567");
    assert.equal("recipient" in phoneOnly, false);

    const bsuidOnly = buildOutboundTextPayload({ toWaId: null, toUserId: "BSUID_X" }, "hi");
    assert.equal(bsuidOnly.recipient, "BSUID_X");
    assert.equal("to" in bsuidOnly, false);

    // Delivery status webhook updates status by wa_message_id and fills missing wa_user_id
    mock.tables.whatsapp_contacts[0].wa_user_id = null;
    mock.tables.whatsapp_conversations[0].wa_user_id = null;
    await processDeliveryStatuses(
      {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                field: "messages",
                value: {
                  statuses: [
                    {
                      id: "wamid.both.out.1",
                      status: "delivered",
                      recipient_id: "201001234567",
                      recipient_user_id: "BSUID_BOTH_001",
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      mock.client,
    );

    const outRow = mock.tables.whatsapp_messages.find((m) => m.wa_message_id === "wamid.both.out.1");
    assert.equal(outRow?.status, "delivered");
    assert.equal(mock.tables.whatsapp_contacts[0].wa_user_id, "BSUID_BOTH_001");
    assert.equal(mock.tables.whatsapp_conversations[0].wa_user_id, "BSUID_BOTH_001");
  });
});

describe("WhatsApp Password Setup Link via generateLink", () => {
  it("mints recovery link via admin.auth.admin.generateLink (no mailer), includes link in WhatsApp closing message, and keeps account_status=created", async () => {
    const mock = createInMemorySupabase();
    const sentReplies: string[] = [];
    const deps = {
      admin: mock.client,
      origin: "https://out-pi-sable.vercel.app",
      markRead: async () => {},
      sendText: async (_target: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.gl.out.${sentReplies.length}` };
      },
      downloadMedia: async () => ({
        buffer: Buffer.from("%PDF-1.4"),
        mimeType: "application/pdf",
        fileSize: 8,
      }),
      provisionAccount: (input: Parameters<typeof provisionCustomerAccount>[0]) =>
        provisionCustomerAccount(input, { admin: mock.client }),
    };

    const waId = "201007778899";
    await handleInboundMessage({ waMessageId: "gl0", fromWaId: waId, fromUserId: null, type: "text", textBody: "مرحبا" }, deps);
    const seq = ["المورد", "كوريا", "الإسكندرية", "شحنة", "12", "كراتين", "300", "لا", "real.customer@external-company.com", "1"];
    for (let i = 0; i < seq.length; i++) {
      await handleInboundMessage({ waMessageId: `gl${i + 1}`, fromWaId: waId, fromUserId: null, type: "text", textBody: seq[i] }, deps);
    }
    await handleInboundMessage(
      { waMessageId: "gl-doc", fromWaId: waId, fromUserId: null, type: "document", mediaId: "m-gl", mimeType: "application/pdf", fileName: "inv.pdf" },
      deps,
    );

    const closing = sentReplies[sentReplies.length - 1];
    assert.ok(closing.includes("/auth/callback?token_hash=hashed_recovery_tok_123&type=recovery&next=%2Freset-password"));
    assert.doesNotMatch(closing, /#access_token/);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_status, "created");
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_error, null);
    assert.equal(mock.generatedLinks.length, 1);
    assert.equal(mock.generatedLinks[0].email, "real.customer@external-company.com");

    // Stored outbound transcript redacts the raw token
    const lastStoredOut = [...mock.tables.whatsapp_messages].reverse().find((m) => m.direction === "outbound");
    assert.doesNotMatch(String(lastStoredOut?.body || ""), /hashed_recovery_tok_123/);
  });

  it("falls back to neutral closing message and sets account_status=failed only when minting fails, while still allowing conversion with a warning", async () => {
    const mock = createInMemorySupabase();
    const sentReplies: string[] = [];
    const deps = {
      admin: mock.client,
      origin: "https://out-pi-sable.vercel.app",
      markRead: async () => {},
      sendText: async (_target: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.glf.out.${sentReplies.length}` };
      },
      downloadMedia: async () => ({
        buffer: Buffer.from("%PDF-1.4"),
        mimeType: "application/pdf",
        fileSize: 8,
      }),
      provisionAccount: (input: Parameters<typeof provisionCustomerAccount>[0]) =>
        provisionCustomerAccount(input, {
          admin: mock.client,
          generatePasswordSetupLink: async () => ({
            actionLink: null,
            error: { message: "link generation unavailable", code: "link_gen_failed" },
          }),
        }),
    };

    const waId = "201007778800";
    await handleInboundMessage({ waMessageId: "glf0", fromWaId: waId, fromUserId: null, type: "text", textBody: "مرحبا" }, deps);
    const seq = ["المورد", "كوريا", "الإسكندرية", "شحنة", "12", "كراتين", "300", "لا", "mint.fail@external-company.com", "3"];
    for (let i = 0; i < seq.length; i++) {
      await handleInboundMessage({ waMessageId: `glf${i + 1}`, fromWaId: waId, fromUserId: null, type: "text", textBody: seq[i] }, deps);
    }
    const done = await handleInboundMessage(
      { waMessageId: "glf-doc", fromWaId: waId, fromUserId: null, type: "document", mediaId: "m-glf", mimeType: "application/pdf", fileName: "inv.pdf" },
      deps,
    );

    const closing = sentReplies[sentReplies.length - 1];
    assert.equal(closing, CLOSING_MESSAGE_NEUTRAL);
    assert.equal(mock.tables.whatsapp_intake_drafts[0].account_status, "failed");
    assert.match(String(mock.tables.whatsapp_intake_drafts[0].account_error), new RegExp(PASSWORD_LINK_FAILED_REASON));
    assert.match(String(mock.tables.whatsapp_intake_drafts[0].account_error), /link_gen_failed/);
    assert.ok(mock.tables.whatsapp_intake_drafts[0].customer_id);

    // Conversion still succeeds (not blocked) and surfaces a warning
    const conv = await convertIntakeDraftCore(done.draftId!, "admin-op-1", mock.client);
    assert.equal(conv.success, true);
    assert.ok(conv.shipmentId);
    assert.ok(conv.warning);
  });

  it("includes a short error code in account_error when an unexpected error is thrown", async () => {
    const mock = createInMemorySupabase();
    const draftId = crypto.randomUUID();
    mock.tables.whatsapp_intake_drafts.push({
      id: draftId,
      status: "collecting",
      account_status: "pending",
    });

    const boomError = Object.assign(new Error("connection reset"), { code: "ECONNRESET" });
    const failingAdmin = {
      ...mock.client,
      auth: {
        admin: {
          async createUser() {
            throw boomError;
          },
        },
      },
    };

    const res = await provisionCustomerAccount(
      {
        draftId,
        email: "crash.test@external-company.com",
        waId: "201009990000",
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { admin: failingAdmin as any },
    );

    assert.equal(res.accountStatus, "failed");
    assert.match(res.accountError || "", /ECONNRESET/);
    assert.equal(res.passwordSetupLink, null);
  });

  it("mintPasswordSetupLink returns /auth/callback?token_hash=... with no #access_token, and fails with missing_hashed_token when omitted", async () => {
    const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    try {
      process.env.NEXT_PUBLIC_APP_URL = "https://out-pi-sable.vercel.app";
      const mock = createInMemorySupabase();

      const ok = await mintPasswordSetupLink(
        mock.client,
        "user@example.com",
        "https://out-pi-sable.vercel.app/auth/callback?next=%2Freset-password",
      );
      assert.equal(ok.error, null);
      assert.ok(ok.actionLink);
      assert.ok(ok.actionLink.includes("/auth/callback?token_hash=hashed_recovery_tok_123"));
      assert.ok(ok.actionLink.includes("type=recovery"));
      assert.ok(ok.actionLink.includes("next=%2Freset-password"));
      assert.doesNotMatch(ok.actionLink, /#access_token/);

      const missingTokenAdmin = {
        auth: {
          admin: {
            async generateLink() {
              return { data: { properties: { action_link: "https://supa/verify#access_token=xyz" } }, error: null };
            },
          },
        },
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const missing = await mintPasswordSetupLink(missingTokenAdmin as any, "user@example.com", "https://out-pi-sable.vercel.app/auth/callback");
      assert.equal(missing.actionLink, null);
      assert.equal(missing.error?.code, "missing_hashed_token");
    } finally {
      if (prevAppUrl !== undefined) process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
      else delete process.env.NEXT_PUBLIC_APP_URL;
    }
  });

  it("auth callback verifies recovery token_hash, sets recovery cookie, handles expired/reused tokens, and keeps missing-param error", async () => {
    const verifiedCalls: Array<{ type: string; token_hash: string }> = [];

    // 1. Valid recovery token_hash -> redirects to /reset-password and sets httpOnly recovery cookie
    const okRes = await handleAuthCallback(
      new Request(
        "https://out-pi-sable.vercel.app/auth/callback?token_hash=valid_hash_999&type=recovery&next=%2Freset-password",
      ),
      async () => ({
        auth: {
          exchangeCodeForSession: async () => ({ error: null }),
          verifyOtp: async (params) => {
            verifiedCalls.push(params);
            return { error: null };
          },
        },
      }),
    );
    assert.equal(okRes.status, 307);
    assert.equal(
      okRes.headers.get("location"),
      "https://out-pi-sable.vercel.app/reset-password",
    );
    assert.equal(verifiedCalls.length, 1);
    assert.deepEqual(verifiedCalls[0], { type: "recovery", token_hash: "valid_hash_999" });
    const recoveryCookie = okRes.cookies.get(RECOVERY_COOKIE_NAME);
    assert.equal(recoveryCookie?.value, "1");
    assert.equal(recoveryCookie?.httpOnly, true);

    // 2. Expired recovery token -> /login with Arabic expiry message
    const expiredRes = await handleAuthCallback(
      new Request(
        "https://out-pi-sable.vercel.app/auth/callback?token_hash=exp_hash&type=recovery&next=%2Freset-password",
      ),
      async () => ({
        auth: {
          exchangeCodeForSession: async () => ({ error: null }),
          verifyOtp: async () => ({ error: { message: "Token has expired or is invalid" } }),
        },
      }),
    );
    assert.equal(expiredRes.status, 307);
    assert.equal(
      expiredRes.headers.get("location"),
      `https://out-pi-sable.vercel.app/login?error=${encodeURIComponent("رابط التأكيد منتهي الصلاحية، يرجى طلب رابط جديد.")}`,
    );

    // 3. Reused/invalid recovery token -> /login with Arabic invalid message
    const invalidRes = await handleAuthCallback(
      new Request(
        "https://out-pi-sable.vercel.app/auth/callback?token_hash=used_hash&type=recovery&next=%2Freset-password",
      ),
      async () => ({
        auth: {
          exchangeCodeForSession: async () => ({ error: null }),
          verifyOtp: async () => ({ error: { message: "Invalid OTP token" } }),
        },
      }),
    );
    assert.equal(invalidRes.status, 307);
    assert.equal(
      invalidRes.headers.get("location"),
      `https://out-pi-sable.vercel.app/login?error=${encodeURIComponent("رابط التأكيد غير صالح أو تم استخدامه مسبقًا.")}`,
    );

    // 4. Neither code nor token_hash -> existing missing-auth error
    const missingRes = await handleAuthCallback(
      new Request("https://out-pi-sable.vercel.app/auth/callback"),
      async () => ({
        auth: {
          exchangeCodeForSession: async () => ({ error: null }),
          verifyOtp: async () => ({ error: null }),
        },
      }),
    );
    assert.equal(missingRes.status, 307);
    assert.equal(
      missingRes.headers.get("location"),
      `https://out-pi-sable.vercel.app/login?error=${encodeURIComponent("رمز المصادقة مفقود أو غير صالح.")}`,
    );
  });
});

describe("WhatsApp Goods Category & Submit Hardening", () => {
  it("parses every numbered option (ASCII & Arabic-Indic) and typed word for goods_category", () => {
    assert.equal(parseGoodsCategoryAnswer("1"), "agricultural");
    assert.equal(parseGoodsCategoryAnswer("١"), "agricultural");
    assert.equal(parseGoodsCategoryAnswer("زراعية"), "agricultural");
    assert.equal(parseGoodsCategoryAnswer("زراعي"), "agricultural");

    assert.equal(parseGoodsCategoryAnswer("2"), "industrial");
    assert.equal(parseGoodsCategoryAnswer("٢"), "industrial");
    assert.equal(parseGoodsCategoryAnswer("صناعية"), "industrial");
    assert.equal(parseGoodsCategoryAnswer("2- صناعية"), "industrial");

    assert.equal(parseGoodsCategoryAnswer("3"), "food");
    assert.equal(parseGoodsCategoryAnswer("٣"), "food");
    assert.equal(parseGoodsCategoryAnswer("غذائية"), "food");
    assert.equal(parseGoodsCategoryAnswer("أغذية"), "food");

    assert.equal(parseGoodsCategoryAnswer("4"), "other");
    assert.equal(parseGoodsCategoryAnswer("٤"), "other");
    assert.equal(parseGoodsCategoryAnswer("أخرى"), "other");
    assert.equal(parseGoodsCategoryAnswer("اخرى"), "other");

    assert.equal(parseGoodsCategoryAnswer("غير معروف"), null);
    assert.equal(parseGoodsCategoryAnswer("9"), null);
  });

  it("re-asks goods_category on invalid input and carries typed word into awaiting_pricing shipment", async () => {
    const mock = createInMemorySupabase();
    const sentReplies: string[] = [];
    const deps = {
      admin: mock.client,
      markRead: async () => {},
      sendText: async (_t: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.gc.out.${sentReplies.length}` };
      },
      downloadMedia: async () => ({
        buffer: Buffer.from("%PDF-1.4"),
        mimeType: "application/pdf",
        fileSize: 8,
      }),
      provisionAccount: (input: Parameters<typeof provisionCustomerAccount>[0]) =>
        provisionCustomerAccount(input, { admin: mock.client }),
    };

    const waId = "201008889900";
    await handleInboundMessage({ waMessageId: "gc0", fromWaId: waId, fromUserId: null, type: "text", textBody: "مرحبا" }, deps);
    const seq = ["المورد", "تركيا", "الإسكندرية", "فواكه طازجة", "50", "كراتين", "2000", "لا", "agri.customer@external-company.com"];
    for (let i = 0; i < seq.length; i++) {
      await handleInboundMessage({ waMessageId: `gc${i + 1}`, fromWaId: waId, fromUserId: null, type: "text", textBody: seq[i] }, deps);
    }

    // Invalid goods category -> stays on goods_category and re-asks
    await handleInboundMessage({ waMessageId: "gc-bad", fromWaId: waId, fromUserId: null, type: "text", textBody: "سيارات" }, deps);
    assert.equal(mock.tables.whatsapp_conversations[0].step_key, "goods_category");
    assert.match(sentReplies[sentReplies.length - 1], /يرجى اختيار نوع الشحنة/);

    // Typed Arabic word -> accepted and advances to preliminary_invoice
    await handleInboundMessage({ waMessageId: "gc-ok", fromWaId: waId, fromUserId: null, type: "text", textBody: "زراعية" }, deps);
    assert.equal(mock.tables.whatsapp_conversations[0].step_key, "preliminary_invoice");

    const done = await handleInboundMessage(
      { waMessageId: "gc-doc", fromWaId: waId, fromUserId: null, type: "document", mediaId: "m-gc", mimeType: "application/pdf", fileName: "inv.pdf" },
      deps,
    );

    const conv = await convertIntakeDraftCore(done.draftId!, "admin-op-1", mock.client);
    assert.equal(conv.success, true);
    assert.equal(mock.tables.shipments[0].status, "awaiting_pricing");
    assert.equal(mock.tables.shipments[0].goods_category, "agricultural");
  });

  it("rejects createOrSaveShipmentAction submit on a non-draft shipment and never resets its status", async () => {
    const custId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const shipId = crypto.randomUUID();
    const mock = createInMemorySupabase({
      shipments: [
        {
          id: shipId,
          company_id: compId,
          customer_id: custId,
          status: "price_agreed",
          reference_number: "OUT-2026-000123",
          goods_category: "industrial",
        },
      ],
    });

    const formData = new FormData();
    formData.set("shipment_id", shipId);
    formData.set("action_type", "submit");
    formData.set("goods_category", "industrial");
    formData.set("supplier_name", "Supplier");
    formData.set("country_of_origin", "China");
    formData.set("port_of_arrival", "Alexandria");
    formData.set("goods_description", "Goods");

    const res = await createOrSaveShipmentAction(formData, {
      requireAuth: async () => ({
        id: custId,
        email: "cust@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      getCustomerCompany: async () => ({
        id: compId,
        name: "Customer Co",
        commercial_registration_number: null,
        tax_card_number: null,
        import_card_number: null,
        vat_number: null,
        phone: null,
        email: null,
        address: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
      notifyAdmins: async () => ({ ok: true, sentCount: 1 }),
    });

    assert.equal(res.success, false);
    assert.match(res.error || "", /المسودة/);
    // Status remains untouched (NOT reset to awaiting_pricing)
    assert.equal(mock.tables.shipments[0].status, "price_agreed");
  });
});

describe("Operator WhatsApp Messaging from Shipment Page (Part A & B)", () => {
  it("migration 0027 adds nullable shipment_id & customer_id and allows interactive message type", () => {
    const migration = readFile("supabase/migrations/0027_whatsapp_shipment_messaging.sql");
    assert.match(migration, /ADD COLUMN IF NOT EXISTS shipment_id/i);
    assert.match(migration, /ADD COLUMN IF NOT EXISTS customer_id/i);
    assert.match(migration, /'interactive'/);
  });

  it("sendInteractiveButtons and sendTemplate payloads use 'to' when phone is known and 'recipient' when only BSUID is known", () => {
    const interactivePhone = buildInteractiveButtonsPayload(
      { toWaId: "201001112233", toUserId: "BSUID_1" },
      "هل تؤكد السعر؟",
      [
        { id: "approve_price", title: "موافق" },
        { id: "negotiate_price", title: "تفاوض" },
      ],
    );
    assert.equal(interactivePhone.to, "201001112233");
    assert.equal("recipient" in interactivePhone, false);
    assert.equal(interactivePhone.type, "interactive");

    const interactiveBsuid = buildInteractiveButtonsPayload(
      { toWaId: null, toUserId: "EG.BSUID.777" },
      "هل تؤكد السعر؟",
      [{ id: "approve_price", title: "موافق" }],
    );
    assert.equal(interactiveBsuid.recipient, "EG.BSUID.777");
    assert.equal("to" in interactiveBsuid, false);
    assert.equal(interactiveBsuid.type, "interactive");

    const templatePhone = buildTemplatePayload(
      { toWaId: "201001112233", toUserId: "BSUID_1" },
      "shipment_status_update",
      "ar",
    );
    assert.equal(templatePhone.to, "201001112233");
    assert.equal("recipient" in templatePhone, false);
    assert.equal(templatePhone.type, "template");

    const templateBsuid = buildTemplatePayload(
      { toWaId: null, toUserId: "EG.BSUID.777" },
      "shipment_status_update",
      "ar",
      [{ type: "body", parameters: [{ type: "text", text: "OUT-2026-0001" }] }],
    );
    assert.equal(templateBsuid.recipient, "EG.BSUID.777");
    assert.equal("to" in templateBsuid, false);
    assert.equal(templateBsuid.type, "template");
  });

  it("routes inbound messages from a known customer with a shipment conversation to that shipment instead of starting a new intake", async () => {
    const customerId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();

    const mock = createInMemorySupabase({
      profiles: [
        {
          id: customerId,
          full_name: "عميل شحنة قائمة",
          email: "existing.ship@example.com",
          phone: "+201005551234",
          role: "customer",
        },
      ],
    });
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201005551234",
      wa_user_id: "EG.BSUID.SHIP1",
      phone_e164: "+201005551234",
      profile_name: "عميل شحنة قائمة",
      customer_id: customerId,
      account_status: "created",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      wa_user_id: "EG.BSUID.SHIP1",
      customer_id: customerId,
      shipment_id: shipmentId,
      state: "completed",
      step_key: null,
      answers: {},
      window_expires_at: new Date(Date.now() - 3600_000).toISOString(),
    });

    const sentReplies: string[] = [];
    const res = await handleInboundMessage(
      {
        waMessageId: "wamid.ship.followup.1",
        fromWaId: "201005551234",
        fromUserId: "EG.BSUID.SHIP1",
        type: "text",
        textBody: "ما آخر تحديث على شحنتي؟",
      },
      {
        admin: mock.client,
        markRead: async () => {},
        sendText: async (_t, body) => {
          sentReplies.push(body);
          return { waMessageId: "wamid.unexpected" };
        },
      },
    );

    assert.equal(res.duplicate, false);
    assert.equal(res.conversationId, convId);
    assert.equal(res.shipmentId, shipmentId);
    // Did NOT start a new intake conversation and did NOT send intake Q1 greeting
    assert.equal(mock.tables.whatsapp_conversations.length, 1);
    assert.equal(sentReplies.length, 1);
    assert.equal(sentReplies[0], SHIPMENT_MESSAGE_RECEIVED_ACK);
    assert.equal(sentReplies[0].includes(INTAKE_QUESTIONS[0].prompt), false);
    // Appended inbound message + short acknowledgement outbound row and reopened the 24h window
    const inboundRow = mock.tables.whatsapp_messages.find(
      (m) => m.direction === "inbound",
    );
    const outboundRow = mock.tables.whatsapp_messages.find(
      (m) => m.direction === "outbound",
    );
    assert.ok(inboundRow);
    assert.equal(inboundRow.conversation_id, convId);
    assert.equal(inboundRow.body, "ما آخر تحديث على شحنتي؟");
    assert.ok(outboundRow);
    assert.equal(outboundRow.body, SHIPMENT_MESSAGE_RECEIVED_ACK);
    assert.equal(
      isConversationWindowOpen({
        window_expires_at: String(mock.tables.whatsapp_conversations[0].window_expires_at),
      }),
      true,
    );
  });

  it("normalizes interactive button_reply messages and never answers them with the unsupported-message prompt", async () => {
    const parsed = extractInboundMessages({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: "201009998877", user_id: "EG.BSUID.BTN", profile: { name: "سارة" } }],
                messages: [
                  {
                    id: "wamid.btn.1",
                    from: "201009998877",
                    from_user_id: "EG.BSUID.BTN",
                    type: "interactive",
                    interactive: {
                      type: "button_reply",
                      button_reply: {
                        id: "confirm_price_ok",
                        title: "موافق على السعر",
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].type, "interactive");
    assert.equal(parsed[0].buttonId, "confirm_price_ok");
    assert.equal(parsed[0].buttonTitle, "موافق على السعر");
    assert.equal(parsed[0].textBody, "موافق على السعر");

    // In a fresh intake conversation, an interactive reply is NOT treated as unsupported
    const mock = createInMemorySupabase();
    const sentReplies: string[] = [];
    await handleInboundMessage(parsed[0], {
      admin: mock.client,
      markRead: async () => {},
      sendText: async (_t, body) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.btn.out.${sentReplies.length}` };
      },
    });

    assert.equal(mock.tables.whatsapp_messages[0].type, "interactive");
    assert.equal(
      sentReplies.some((r) => r.includes("لا يدعم هذا النوع من الرسائل")),
      false,
    );
  });

  it("refuses sendShipmentWhatsAppMessageAction with the Arabic closed-window message BEFORE calling Meta when window_expires_at has elapsed", async () => {
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();

    const mock = createInMemorySupabase();
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201006667788",
      wa_user_id: null,
      phone_e164: "+201006667788",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() - 60_000).toISOString(),
    });

    let sendCalls = 0;
    const res = await sendShipmentWhatsAppMessageAction(
      shipmentId,
      "مرحباً، تم تحديث حالة شحنتك.",
      {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@out.eg",
          role: "admin",
          fullName: "Admin",
          phone: null,
          avatarUrl: null,
          isActive: true,
        }),
        admin: mock.client,
        sendText: async () => {
          sendCalls += 1;
          return { waMessageId: "wamid.should.not.fire" };
        },
        revalidatePath: () => {},
      },
    );

    assert.equal(res.success, false);
    assert.equal(res.error, "مغلقة — لن يصل إلا قالب معتمد");
    assert.equal(sendCalls, 0);
    assert.equal(mock.tables.whatsapp_messages.length, 0);
  });

  it("writes the outbound whatsapp_messages row and calls sendText when the 24h window is open", async () => {
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();

    const mock = createInMemorySupabase();
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201004443322",
      wa_user_id: "EG.BSUID.OPEN",
      phone_e164: "+201004443322",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
    });

    const sentPayloads: Array<{ target: WhatsAppRecipient; body: string }> = [];
    const res = await sendShipmentWhatsAppMessageAction(
      shipmentId,
      "تم اعتماد المستندات الأربعة وجارٍ استخراج رقم 46.",
      {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@out.eg",
          role: "admin",
          fullName: "Admin",
          phone: null,
          avatarUrl: null,
          isActive: true,
        }),
        admin: mock.client,
        sendText: async (target, body) => {
          sentPayloads.push({ target, body });
          return { waMessageId: "wamid.op.sent.42" };
        },
        revalidatePath: () => {},
      },
    );

    assert.equal(res.success, true);
    assert.equal(res.waMessageId, "wamid.op.sent.42");
    assert.equal(sentPayloads.length, 1);
    assert.deepEqual(sentPayloads[0], {
      target: { toWaId: "201004443322" },
      body: "تم اعتماد المستندات الأربعة وجارٍ استخراج رقم 46.",
    });

    assert.equal(mock.tables.whatsapp_messages.length, 1);
    const row = mock.tables.whatsapp_messages[0];
    assert.equal(row.conversation_id, convId);
    assert.equal(row.direction, "outbound");
    assert.equal(row.wa_message_id, "wamid.op.sent.42");
    assert.equal(row.wa_id, "201004443322");
    assert.equal(row.from_wa_user_id, null);
    assert.equal(row.type, "text");
    assert.equal(row.body, "تم اعتماد المستندات الأربعة وجارٍ استخراج رقم 46.");
    assert.equal(row.status, "sent");
  });
});

describe("Inbound WhatsApp Shipment Media & Signed URLs (Migration 0028)", () => {
  it("migration 0028 adds nullable storage_path and document_id to whatsapp_messages, and panel renders img thumbnails and فتح المرفق links", () => {
    const migration = readFile("supabase/migrations/0028_whatsapp_message_media.sql");
    assert.match(migration, /ADD COLUMN IF NOT EXISTS storage_path text/i);
    assert.match(migration, /ADD COLUMN IF NOT EXISTS document_id uuid REFERENCES public\.documents\(id\) ON DELETE SET NULL/i);

    const panel = readFile("src/components/whatsapp/shipment-whatsapp-panel.tsx");
    assert.match(panel, /<img\b/);
    assert.match(panel, /فتح المرفق/);
  });

  it("downloads, uploads, creates a documents row linked to the shipment, stores storage_path & document_id on the message row, and acknowledges", async () => {
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();

    const mock = createInMemorySupabase({
      shipments: [
        {
          id: shipmentId,
          customer_id: customerId,
          company_id: companyId,
          status: "awaiting_pricing",
        },
      ],
    });
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201001239876",
      wa_user_id: null,
      phone_e164: "+201001239876",
      customer_id: customerId,
      account_status: "created",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      customer_id: customerId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });

    const sentReplies: string[] = [];
    const downloadedMediaIds: string[] = [];
    const sampleJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const res = await handleInboundMessage(
      {
        waMessageId: "wamid.ship.img.1",
        fromWaId: "201001239876",
        fromUserId: null,
        type: "image",
        mediaId: "media-bol-img-1",
        mimeType: "image/jpeg",
        caption: "بوليصة الشحن الأصلية",
      },
      {
        admin: mock.client,
        markRead: async () => {},
        downloadMedia: async (mediaId) => {
          downloadedMediaIds.push(mediaId);
          return {
            buffer: sampleJpeg,
            mimeType: "image/jpeg",
            fileSize: sampleJpeg.byteLength,
          };
        },
        sendText: async (_t, body) => {
          sentReplies.push(body);
          return { waMessageId: `wamid.ship.img.ack.${sentReplies.length}` };
        },
      },
    );

    assert.equal(res.duplicate, false);
    assert.equal(res.shipmentId, shipmentId);
    assert.deepEqual(downloadedMediaIds, ["media-bol-img-1"]);

    // Uploaded to whatsapp-shipments/{shipmentId}/{uuid}/{safeName}
    assert.equal(mock.uploadedFiles.size, 1);
    const [uploadedPath] = Array.from(mock.uploadedFiles.keys());
    assert.match(
      uploadedPath,
      new RegExp(`^whatsapp-shipments/${shipmentId}/[0-9a-f-]+/document\\.jpg$`),
    );

    // Created public.documents row linked to shipment
    assert.equal(mock.tables.documents.length, 1);
    const doc = mock.tables.documents[0];
    assert.equal(doc.shipment_id, shipmentId);
    assert.equal(doc.customer_id, customerId);
    assert.equal(doc.company_id, companyId);
    assert.equal(doc.file_path, uploadedPath);
    assert.equal(doc.mime_type, "image/jpeg");
    assert.equal(doc.file_size, sampleJpeg.byteLength);
    assert.equal(doc.status, "pending");
    assert.equal(doc.document_type, "bill_of_lading");
    assert.equal(doc.title, "بوليصة الشحن");

    // Inbound whatsapp_messages row carries storage_path and document_id
    const inboundMsg = mock.tables.whatsapp_messages.find(
      (m) => m.direction === "inbound",
    );
    assert.ok(inboundMsg);
    assert.equal(inboundMsg.storage_path, uploadedPath);
    assert.equal(inboundMsg.document_id, doc.id);
    assert.equal(inboundMsg.mime_type, "image/jpeg");

    // Customer received one short Arabic acknowledgement
    assert.equal(sentReplies.length, 1);
    assert.equal(sentReplies[0], SHIPMENT_ATTACHMENT_RECEIVED_ACK);
  });

  it("replies with validation userMessage and writes no storage file or documents row on rejected mime type", async () => {
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();

    const mock = createInMemorySupabase({
      shipments: [
        {
          id: shipmentId,
          customer_id: customerId,
          company_id: companyId,
          status: "awaiting_pricing",
        },
      ],
    });
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201007654321",
      wa_user_id: null,
      phone_e164: "+201007654321",
      customer_id: customerId,
      account_status: "created",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      customer_id: customerId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });

    const sentReplies: string[] = [];
    let downloadCalls = 0;

    const res = await handleInboundMessage(
      {
        waMessageId: "wamid.ship.badmime.1",
        fromWaId: "201007654321",
        fromUserId: null,
        type: "document",
        mediaId: "media-bad-zip-1",
        mimeType: "application/zip",
        fileName: "archive.zip",
      },
      {
        admin: mock.client,
        markRead: async () => {},
        downloadMedia: async () => {
          downloadCalls += 1;
          return {
            buffer: Buffer.from("PK"),
            mimeType: "application/zip",
            fileSize: 2,
          };
        },
        sendText: async (_t, body) => {
          sentReplies.push(body);
          return { waMessageId: `wamid.ship.badmime.reply.${sentReplies.length}` };
        },
      },
    );

    assert.equal(res.duplicate, false);
    assert.equal(downloadCalls, 0);
    assert.equal(mock.uploadedFiles.size, 0);
    assert.equal(mock.tables.documents.length, 0);

    const inboundMsg = mock.tables.whatsapp_messages.find(
      (m) => m.direction === "inbound",
    );
    assert.ok(inboundMsg);
    assert.equal(inboundMsg.storage_path, null);
    assert.equal(inboundMsg.document_id, null);

    // Replied with the Arabic WhatsAppMediaValidationError userMessage
    assert.equal(sentReplies.length, 1);
    assert.match(sentReplies[0], /نوع الملف غير مدعوم/);
  });

  it("getShipmentWhatsAppThread returns a 3600s signed URL for messages with storage_path and null otherwise", async () => {
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();
    const storagePath = `whatsapp-shipments/${shipmentId}/${crypto.randomUUID()}/invoice.pdf`;

    const mock = createInMemorySupabase();
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201005559999",
      wa_user_id: null,
      phone_e164: "+201005559999",
      profile_name: "أحمد",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    mock.tables.whatsapp_messages.push(
      {
        id: crypto.randomUUID(),
        conversation_id: convId,
        direction: "inbound",
        wa_message_id: "wamid.t.1",
        type: "text",
        body: "أرسلت لك الفاتورة",
        storage_path: null,
        document_id: null,
        created_at: "2026-12-15T10:00:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        conversation_id: convId,
        direction: "inbound",
        wa_message_id: "wamid.t.2",
        type: "document",
        body: null,
        mime_type: "application/pdf",
        file_name: "invoice.pdf",
        storage_path: storagePath,
        document_id: crypto.randomUUID(),
        created_at: "2026-12-15T10:01:00.000Z",
      },
    );

    const thread = await getShipmentWhatsAppThread(shipmentId, {
      requireRole: async () => ({
        id: "admin-1",
        email: "admin@out.eg",
        role: "admin",
        fullName: "Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      admin: mock.client,
    });

    assert.equal(thread.messages.length, 2);
    assert.equal(thread.messages[0].signed_url, null);
    assert.ok(thread.messages[1].signed_url);
    assert.match(thread.messages[1].signed_url, /expires=3600/);
    assert.deepEqual(mock.signedUrlCalls, [{ path: storagePath, expiresIn: 3600 }]);
  });

  it("migration 0029 allows NULL document_type on public.documents", () => {
    const migration = readFile("supabase/migrations/0029_documents_nullable_type.sql");
    assert.match(
      migration,
      /ALTER TABLE public\.documents[\s\S]*ALTER COLUMN document_type DROP NOT NULL/i,
    );
  });

  it("stores an inbound image whose inferred document_type already exists with document_type=null, leaves the existing document untouched, and replies accurately", async () => {
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const contactId = crypto.randomUUID();
    const convId = crypto.randomUUID();
    const existingDocId = crypto.randomUUID();

    const mock = createInMemorySupabase({
      shipments: [
        {
          id: shipmentId,
          customer_id: customerId,
          company_id: companyId,
          status: "awaiting_pricing",
        },
      ],
      documents: [
        {
          id: existingDocId,
          shipment_id: shipmentId,
          customer_id: customerId,
          company_id: companyId,
          title: "الفاتورة المبدئية",
          file_name: "proforma_original.pdf",
          file_path: `${customerId}/${existingDocId}/proforma_original.pdf`,
          file_size: 1024,
          mime_type: "application/pdf",
          document_type: "فاتورة مبدئية",
          status: "approved",
        },
      ],
    });
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201009871111",
      wa_user_id: null,
      phone_e164: "+201009871111",
      customer_id: customerId,
      account_status: "created",
    });
    mock.tables.whatsapp_conversations.push({
      id: convId,
      contact_id: contactId,
      customer_id: customerId,
      shipment_id: shipmentId,
      state: "completed",
      window_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });

    const sentReplies: string[] = [];
    const sampleJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);

    const deps = {
      admin: mock.client,
      markRead: async () => {},
      downloadMedia: async () => ({
        buffer: sampleJpeg,
        mimeType: "image/jpeg",
        fileSize: sampleJpeg.byteLength,
      }),
      sendText: async (_t: WhatsAppRecipient, body: string) => {
        sentReplies.push(body);
        return { waMessageId: `wamid.dup.ack.${sentReplies.length}` };
      },
    };

    // First inbound image with no caption (infers preliminary_invoice -> "فاتورة مبدئية", which already exists)
    const r1 = await handleInboundMessage(
      {
        waMessageId: "wamid.dup.img.1",
        fromWaId: "201009871111",
        fromUserId: null,
        type: "image",
        mediaId: "media-dup-1",
        mimeType: "image/jpeg",
      },
      deps,
    );

    // Second inbound image with no caption — multiple unclassified rows on the same shipment must also succeed
    const r2 = await handleInboundMessage(
      {
        waMessageId: "wamid.dup.img.2",
        fromWaId: "201009871111",
        fromUserId: null,
        type: "image",
        mediaId: "media-dup-2",
        mimeType: "image/jpeg",
      },
      deps,
    );

    assert.equal(r1.duplicate, false);
    assert.equal(r2.duplicate, false);
    assert.equal(mock.tables.documents.length, 3);

    // Existing document row is completely untouched
    const originalDoc = mock.tables.documents.find((d) => d.id === existingDocId);
    assert.ok(originalDoc);
    assert.equal(originalDoc.document_type, "فاتورة مبدئية");
    assert.equal(originalDoc.title, "الفاتورة المبدئية");
    assert.equal(originalDoc.status, "approved");
    assert.equal(
      originalDoc.file_path,
      `${customerId}/${existingDocId}/proforma_original.pdf`,
    );

    // Both new attachments stored with document_type = null and explicit unclassified title
    const addedDocs = mock.tables.documents.filter((d) => d.id !== existingDocId);
    assert.equal(addedDocs.length, 2);
    for (const doc of addedDocs) {
      assert.equal(doc.document_type, null);
      assert.equal(doc.title, "مرفق واتساب — بانتظار التصنيف (document.jpg)");
      assert.equal(doc.status, "pending");
      assert.ok(mock.uploadedFiles.has(String(doc.file_path)));
    }

    // Customer received accurate acknowledgements that do NOT claim a specific document type
    assert.equal(sentReplies.length, 2);
    for (const reply of sentReplies) {
      assert.equal(reply, SHIPMENT_UNCLASSIFIED_ATTACHMENT_RECEIVED_ACK);
      assert.doesNotMatch(
        reply,
        /فاتورة مبدئية|فاتورة تجارية|بوليصة|قائمة التعبئة|شهادة المنشأ/,
      );
    }
  });

  it("removes the uploaded storage object when document metadata insert fails in storeShipmentAttachment", async () => {
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const mock = createInMemorySupabase();
    const removedPaths: string[] = [];

    const failingAdmin = {
      from(table: string) {
        if (table === "documents") {
          const base = mock.client.from("documents");
          return {
            ...base,
            insert() {
              return Promise.resolve({
                data: null,
                error: { code: "50000", message: "simulated metadata insert failure" },
              });
            },
          };
        }
        return mock.client.from(table);
      },
      storage: {
        from(bucket: string) {
          const base = mock.client.storage.from(bucket);
          return {
            ...base,
            async remove(paths: string[]) {
              removedPaths.push(...paths);
              return base.remove(paths);
            },
          };
        },
      },
    };

    const sampleJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

    await assert.rejects(
      () =>
        storeShipmentAttachment(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          failingAdmin as any,
          { id: shipmentId, customer_id: customerId, company_id: companyId },
          {
            waMessageId: "wamid.fail.meta.1",
            fromWaId: "201001112222",
            fromUserId: null,
            type: "image",
            mediaId: "media-fail-meta",
            mimeType: "image/jpeg",
          },
          async () => ({
            buffer: sampleJpeg,
            mimeType: "image/jpeg",
            fileSize: sampleJpeg.byteLength,
          }),
        ),
      /Document metadata insert failed: simulated metadata insert failure/,
    );

    // Uploaded object was removed and no orphaned files remain
    assert.equal(removedPaths.length, 1);
    assert.match(
      removedPaths[0],
      new RegExp(`^whatsapp-shipments/${shipmentId}/[0-9a-f-]+/document\\.jpg$`),
    );
    assert.equal(mock.uploadedFiles.size, 0);
    assert.equal(mock.tables.documents.length, 0);
  });
});

describe("Unified Contact WhatsApp Thread & Conversation Send (Part 1 & 2)", () => {
  it("getContactWhatsAppThread merges all conversations of the contact, orders oldest-first, picks newest open reply_conversation_id, attaches shipment_reference, and logs createSignedUrl failures", async () => {
    const contactId = crypto.randomUUID();
    const ship1Id = crypto.randomUUID();
    const ship2Id = crypto.randomUUID();
    const convShip1Id = crypto.randomUUID();
    const convShip2Id = crypto.randomUUID();
    const convUnlinkedId = crypto.randomUUID();

    const mock = createInMemorySupabase({
      shipments: [
        { id: ship1Id, reference_number: "OUT-2026-000059" },
        { id: ship2Id, reference_number: "OUT-2026-000061" },
      ],
    });
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201001234567",
      wa_user_id: null,
      phone_e164: "+201001234567",
      profile_name: "أحمد",
    });

    const now = Date.now();
    // convShip1 is closed; convUnlinked is open until +1h; convShip2 is open until +5h (newest)
    mock.tables.whatsapp_conversations.push(
      {
        id: convShip1Id,
        contact_id: contactId,
        shipment_id: ship1Id,
        state: "completed",
        window_expires_at: new Date(now - 3600_000).toISOString(),
        updated_at: "2026-12-15T10:00:00.000Z",
      },
      {
        id: convUnlinkedId,
        contact_id: contactId,
        shipment_id: null,
        state: "completed",
        window_expires_at: new Date(now + 3600_000).toISOString(),
        updated_at: "2026-12-15T11:00:00.000Z",
      },
      {
        id: convShip2Id,
        contact_id: contactId,
        shipment_id: ship2Id,
        state: "completed",
        window_expires_at: new Date(now + 5 * 3600_000).toISOString(),
        updated_at: "2026-12-15T12:00:00.000Z",
      },
    );

    mock.tables.whatsapp_messages.push(
      {
        id: crypto.randomUUID(),
        conversation_id: convShip2Id,
        direction: "inbound",
        wa_message_id: "wamid.u.3",
        type: "image",
        body: null,
        mime_type: "image/jpeg",
        file_name: "photo.jpg",
        storage_path: "whatsapp-shipments/missing/doc.jpg",
        created_at: "2026-12-15T12:00:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        conversation_id: convUnlinkedId,
        direction: "inbound",
        wa_message_id: "wamid.u.1",
        type: "text",
        body: "رسالة أولى",
        storage_path: null,
        created_at: "2026-12-15T09:00:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        conversation_id: convShip1Id,
        direction: "inbound",
        wa_message_id: "wamid.u.2",
        type: "image",
        body: null,
        mime_type: "image/jpeg",
        file_name: "ok.jpg",
        storage_path: "whatsapp-shipments/ok/doc.jpg",
        created_at: "2026-12-15T10:30:00.000Z",
      },
    );

    const consoleErrors: unknown[][] = [];
    const origConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      consoleErrors.push(args);
    };

    try {
      const storageStub = mock.client.storage;
      const customAdmin = {
        from: (t: string) => mock.client.from(t),
        storage: {
          from(bucket: string) {
            const base = storageStub.from(bucket);
            return {
              ...base,
              async createSignedUrl(storagePath: string, expiresIn: number) {
                if (storagePath.includes("missing")) {
                  return {
                    data: null,
                    error: { message: "Object not found" },
                  };
                }
                return base.createSignedUrl(storagePath, expiresIn);
              },
            };
          },
        },
      };

      const thread = await getContactWhatsAppThread(ship1Id, {
        requireRole: async () => ({
          id: "admin-1",
          email: "admin@out.eg",
          role: "admin",
          fullName: "Admin",
          phone: null,
          avatarUrl: null,
          isActive: true,
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        admin: customAdmin as any,
      });

      assert.equal(thread.conversations.length, 3);
      assert.equal(thread.reply_conversation_id, convShip2Id);
      assert.equal(thread.is_window_open, true);
      assert.equal(thread.contact?.id, contactId);

      // Merged oldest-first across all 3 conversations
      assert.equal(thread.messages.length, 3);
      assert.equal(thread.messages[0].wa_message_id, "wamid.u.1");
      assert.equal(thread.messages[0].shipment_reference, null);
      assert.equal(thread.messages[1].wa_message_id, "wamid.u.2");
      assert.equal(thread.messages[1].shipment_reference, "OUT-2026-000059");
      assert.ok(thread.messages[1].signed_url);
      assert.equal(thread.messages[2].wa_message_id, "wamid.u.3");
      assert.equal(thread.messages[2].shipment_reference, "OUT-2026-000061");
      assert.equal(thread.messages[2].signed_url, null);

      // Logged createSignedUrl failure with storage_path
      assert.ok(
        consoleErrors.some((args) =>
          JSON.stringify(args).includes("whatsapp-shipments/missing/doc.jpg"),
        ),
      );
    } finally {
      console.error = origConsoleError;
    }

    // Empty shipment returns empty ContactWhatsAppThread
    const emptyThread = await getContactWhatsAppThread(crypto.randomUUID(), {
      requireRole: async () => ({
        id: "admin-1",
        email: "admin@out.eg",
        role: "admin",
        fullName: "Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      admin: mock.client,
    });
    assert.deepEqual(emptyThread, {
      conversations: [],
      messages: [],
      reply_conversation_id: null,
      is_window_open: false,
      contact: null,
    });
  });

  it("sendWhatsAppMessageToConversationAction enforces 24h window, sends on target conversation, and revalidates shipment page", async () => {
    const contactId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();
    const openConvId = crypto.randomUUID();
    const closedConvId = crypto.randomUUID();

    const mock = createInMemorySupabase();
    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201003334455",
      wa_user_id: null,
      phone_e164: "+201003334455",
    });
    mock.tables.whatsapp_conversations.push(
      {
        id: closedConvId,
        contact_id: contactId,
        shipment_id: shipmentId,
        state: "completed",
        window_expires_at: new Date(Date.now() - 60_000).toISOString(),
      },
      {
        id: openConvId,
        contact_id: contactId,
        shipment_id: shipmentId,
        state: "completed",
        window_expires_at: new Date(Date.now() + 3600_000).toISOString(),
      },
    );

    const adminAuth = async () => ({
      id: "admin-1",
      email: "admin@out.eg",
      role: "admin" as const,
      fullName: "Admin",
      phone: null,
      avatarUrl: null,
      isActive: true,
    });

    let sendCalls = 0;
    const closedRes = await sendWhatsAppMessageToConversationAction(
      closedConvId,
      "تجربة إغلاق",
      {
        requireRole: adminAuth,
        admin: mock.client,
        sendText: async () => {
          sendCalls += 1;
          return { waMessageId: "wamid.nope" };
        },
        revalidatePath: () => {},
      },
    );
    assert.equal(closedRes.success, false);
    assert.equal(closedRes.error, "مغلقة — لن يصل إلا قالب معتمد");
    assert.equal(sendCalls, 0);

    const revalidatedPaths: string[] = [];
    const openRes = await sendWhatsAppMessageToConversationAction(
      openConvId,
      "تم استلام المستند وجارٍ المراجعة.",
      {
        requireRole: adminAuth,
        admin: mock.client,
        sendText: async (target, text) => {
          sendCalls += 1;
          assert.deepEqual(target, { toWaId: "201003334455" });
          assert.equal(text, "تم استلام المستند وجارٍ المراجعة.");
          return { waMessageId: "wamid.conv.sent.1" };
        },
        revalidatePath: (p: string) => {
          revalidatedPaths.push(p);
        },
      },
    );

    assert.equal(openRes.success, true);
    assert.equal(openRes.waMessageId, "wamid.conv.sent.1");
    assert.equal(sendCalls, 1);
    assert.deepEqual(revalidatedPaths, [`/shipments/${shipmentId}`]);
    assert.equal(mock.tables.whatsapp_messages.length, 1);
    assert.equal(mock.tables.whatsapp_messages[0].conversation_id, openConvId);
    assert.equal(mock.tables.whatsapp_messages[0].direction, "outbound");
  });

  it("ShipmentWhatsAppPanel renders unified thread props, shipment reference / بدون شحنة tags, signed media, and sends via sendWhatsAppMessageToConversationAction", () => {
    const panel = readFile("src/components/whatsapp/shipment-whatsapp-panel.tsx");
    assert.match(panel, /ContactWhatsAppThread/);
    assert.match(panel, /sendWhatsAppMessageToConversationAction/);
    assert.match(panel, /reply_conversation_id/);
    assert.match(panel, /بدون شحنة/);
    assert.match(panel, /<img\b/);
    assert.match(panel, /فتح المرفق/);
    assert.match(panel, /النافذة مغلقة — لن يصل إلا قالب معتمد/);

    const shipPage = readFile("src/app/(dashboard)/shipments/[id]/page.tsx");
    assert.match(shipPage, /getContactWhatsAppThread\(id\)/);
  });
});
