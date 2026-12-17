import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  getWhatsAppTemplateByKey,
  renderWhatsAppTemplateBody,
  SHIPMENT_WHATSAPP_TEMPLATES,
  WHATSAPP_TEMPLATES,
} from "../../config/whatsapp-templates";
import { sendTemplate, WhatsAppGraphError } from "../whatsapp/client";
import { sendWhatsAppTemplateToConversationAction } from "../whatsapp/shipment-messaging";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

type Row = Record<string, unknown>;

function createInMemorySupabase() {
  const tables: Record<string, Row[]> = {
    whatsapp_contacts: [],
    whatsapp_conversations: [],
    whatsapp_messages: [],
    shipments: [],
  };

  function makeQuery(table: string) {
    const rows = tables[table];
    if (!rows) throw new Error(`Unknown mock table: ${table}`);

    let op: "select" | "insert" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    let limitN: number | null = null;

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: { from: (t: string) => makeQuery(t) } as any,
  };
}

describe("WhatsApp Template Registry, Payload & Send Action", () => {
  it("registers shipment_update (ar_EG) with named parameter shipment_number and renders preview text", () => {
    assert.equal(SHIPMENT_WHATSAPP_TEMPLATES.length, 1);
    assert.ok(WHATSAPP_TEMPLATES.some((t) => t.key === "document_expiry"));
    const tpl = getWhatsAppTemplateByKey("shipment_update");
    assert.ok(tpl);
    assert.equal(tpl.metaName, "shipment_update");
    assert.equal(tpl.languageCode, "ar_EG");
    assert.equal(tpl.category, "UTILITY");
    assert.deepEqual(tpl.variables, ["shipment_number"]);
    assert.deepEqual(tpl.quickReplyButtons, ["رد على الشحنة"]);

    const rendered = renderWhatsAppTemplateBody(tpl, {
      reference_number: "OUT-2026-000059",
    });
    assert.equal(
      rendered,
      "لديك تحديث بخصوص شحنتك رقم OUT-2026-000059. اضغط على الزر للتواصل مع فريق OUT.",
    );
  });

  it("sends exact Graph API JSON payload for shipment OUT-2026-000059 (no real network call)", async () => {
    const tpl = getWhatsAppTemplateByKey("shipment_update")!;
    const components = tpl.buildComponents({
      reference_number: "OUT-2026-000059",
    });

    const prevFetch = globalThis.fetch;
    const prevPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;

    const capturedPayloads: Array<Record<string, unknown>> = [];
    process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789012345";
    process.env.WHATSAPP_ACCESS_TOKEN = "test-dummy-token";

    globalThis.fetch = (async (_url, init) => {
      const parsed = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      capturedPayloads.push(parsed);
      return new Response(
        JSON.stringify({ messages: [{ id: "wamid.mock.template.59" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const resPhone = await sendTemplate(
        { toWaId: "201003334455" },
        tpl.metaName,
        tpl.languageCode,
        components,
      );
      assert.equal(resPhone.waMessageId, "wamid.mock.template.59");

      assert.deepEqual(capturedPayloads[0], {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: "201003334455",
        type: "template",
        template: {
          name: "shipment_update",
          language: { code: "ar_EG" },
          components: [
            {
              type: "body",
              parameters: [
                {
                  type: "text",
                  parameter_name: "shipment_number",
                  text: "OUT-2026-000059",
                },
              ],
            },
          ],
        },
      });

      const resBsuid = await sendTemplate(
        { toUserId: "BSUID_USER_99" },
        tpl.metaName,
        tpl.languageCode,
        components,
      );
      assert.equal(resBsuid.waMessageId, "wamid.mock.template.59");
      assert.equal("to" in capturedPayloads[1], false);
      assert.equal(capturedPayloads[1].recipient, "BSUID_USER_99");
    } finally {
      globalThis.fetch = prevFetch;
      if (prevPhoneId === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID;
      else process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhoneId;
      if (prevToken === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN;
      else process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
    }
  });

  it("sendWhatsAppTemplateToConversationAction bypasses closed 24h window, records rendered body, refuses missing shipment_id, and records Meta errors", async () => {
    const mock = createInMemorySupabase();
    const contactId = crypto.randomUUID();
    const shipmentId = "56ffe15b-20c0-46cc-ac6b-398f5b97b6b5";
    const closedConvId = crypto.randomUUID();
    const noShipmentConvId = crypto.randomUUID();

    mock.tables.whatsapp_contacts.push({
      id: contactId,
      wa_id: "201003334455",
      wa_user_id: null,
      phone_e164: "+201003334455",
    });
    mock.tables.shipments.push({
      id: shipmentId,
      reference_number: "OUT-2026-000059",
    });
    mock.tables.whatsapp_conversations.push(
      {
        id: closedConvId,
        contact_id: contactId,
        shipment_id: shipmentId,
        state: "completed",
        window_expires_at: new Date(Date.now() - 86_400_000).toISOString(),
      },
      {
        id: noShipmentConvId,
        contact_id: contactId,
        shipment_id: null,
        state: "asking",
        window_expires_at: new Date(Date.now() - 86_400_000).toISOString(),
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

    // 1. Refuses non-admin caller cleanly
    const nonAdminRes = await sendWhatsAppTemplateToConversationAction(
      closedConvId,
      "shipment_update",
      {
        requireRole: async () => {
          throw new Error("unauthorized");
        },
        admin: mock.client,
        sendTemplate: async () => {
          throw new Error("should not call Meta");
        },
        revalidatePath: () => {},
      },
    );
    assert.equal(nonAdminRes.success, false);

    // 2. Refuses conversation without shipment_id
    let metaCalls = 0;
    const noShipmentRes = await sendWhatsAppTemplateToConversationAction(
      noShipmentConvId,
      "shipment_update",
      {
        requireRole: adminAuth,
        admin: mock.client,
        sendTemplate: async () => {
          metaCalls += 1;
          return { waMessageId: "wamid.nope" };
        },
        revalidatePath: () => {},
      },
    );
    assert.equal(noShipmentRes.success, false);
    assert.match(noShipmentRes.error || "", /غير مرتبطة بشحنة/);
    assert.equal(metaCalls, 0);

    // 3. Succeeds even though 24h window is closed
    const revalidated: string[] = [];
    const okRes = await sendWhatsAppTemplateToConversationAction(
      closedConvId,
      "shipment_update",
      {
        requireRole: adminAuth,
        admin: mock.client,
        sendTemplate: async (target, templateName, languageCode, components) => {
          metaCalls += 1;
          assert.deepEqual(target, { toWaId: "201003334455" });
          assert.equal(templateName, "shipment_update");
          assert.equal(languageCode, "ar_EG");
          assert.deepEqual(components, [
            {
              type: "body",
              parameters: [
                {
                  type: "text",
                  parameter_name: "shipment_number",
                  text: "OUT-2026-000059",
                },
              ],
            },
          ]);
          return { waMessageId: "wamid.tpl.ok.1" };
        },
        revalidatePath: (p: string) => {
          revalidated.push(p);
        },
      },
    );
    assert.equal(okRes.success, true);
    assert.equal(okRes.waMessageId, "wamid.tpl.ok.1");
    assert.equal(metaCalls, 1);
    assert.deepEqual(revalidated, [`/shipments/${shipmentId}`]);
    assert.equal(mock.tables.whatsapp_messages.length, 1);
    assert.equal(mock.tables.whatsapp_messages[0].status, "sent");
    assert.equal(
      mock.tables.whatsapp_messages[0].body,
      "لديك تحديث بخصوص شحنتك رقم OUT-2026-000059. اضغط على الزر للتواصل مع فريق OUT.",
    );

    // 4. Meta Graph API failure records failed row with error code & message and returns Arabic error
    const failRes = await sendWhatsAppTemplateToConversationAction(
      closedConvId,
      "shipment_update",
      {
        requireRole: adminAuth,
        admin: mock.client,
        sendTemplate: async () => {
          throw new WhatsAppGraphError("(#132000) Number of parameters does not match", {
            status: 400,
            code: 132000,
            subcode: 2494010,
          });
        },
        revalidatePath: () => {},
      },
    );
    assert.equal(failRes.success, false);
    assert.match(failRes.error || "", /تعذر إرسال القالب/);
    assert.equal(mock.tables.whatsapp_messages.length, 2);
    assert.equal(mock.tables.whatsapp_messages[1].status, "failed");
    assert.match(String(mock.tables.whatsapp_messages[1].error), /Meta 132000\/2494010/);
  });

  it("ShipmentWhatsAppPanel renders template trigger, confirmation dialog, and disables composer when closed", () => {
    const panel = readRepoFile("src/components/whatsapp/shipment-whatsapp-panel.tsx");
    assert.match(panel, /إرسال قالب/);
    assert.match(panel, /<Modal/);
    assert.match(panel, /sendWhatsAppTemplateToConversationAction/);
    assert.match(panel, /disabled=\{isPending \|\| !reply_conversation_id\}/);
  });
});
