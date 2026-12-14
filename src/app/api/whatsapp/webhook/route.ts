/**
 * Meta WhatsApp Cloud API Webhook Route
 *
 * GET  /api/whatsapp/webhook — Meta verification handshake
 * POST /api/whatsapp/webhook — HMAC-SHA256 verified inbound events & statuses
 *
 * Security:
 * - Always verifies X-Hub-Signature-256 on raw body bytes with timingSafeEqual.
 * - Rejects unsigned or invalid requests with 403.
 * - Processes events before returning 200 so serverless execution never drops them.
 */

import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { processWebhookPayload } from "@/lib/whatsapp/session";
import type { WhatsAppWebhookPayload } from "@/lib/whatsapp/types";

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify Meta's `X-Hub-Signature-256` header against raw request bytes.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | undefined,
): boolean {
  if (!signatureHeader || !appSecret?.trim()) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;

  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", appSecret.trim())
      .update(Buffer.from(rawBody, "utf8"))
      .digest("hex");

  return timingSafeStringEqual(signatureHeader, expected);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();

  if (
    mode === "subscribe" &&
    token &&
    challenge &&
    expectedToken &&
    timingSafeStringEqual(token, expectedToken)
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const appSecret = process.env.WHATSAPP_APP_SECRET;

  if (!verifyMetaSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  let payload: WhatsAppWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  let phoneNumberIdInPayload: string | null = null;
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      if (change.value?.metadata?.phone_number_id) {
        phoneNumberIdInPayload = change.value.metadata.phone_number_id;
        break;
      }
    }
    if (phoneNumberIdInPayload) break;
  }

  console.log("[whatsapp/webhook] received", {
    changes: entries.length,
    field: entries[0]?.changes?.[0]?.field ?? null,
    hasMessages: Array.isArray(entries[0]?.changes?.[0]?.value?.messages),
    hasStatuses: Array.isArray(entries[0]?.changes?.[0]?.value?.statuses),
    messagesLength: entries[0]?.changes?.[0]?.value?.messages?.length ?? 0,
    statusValue: entries[0]?.changes?.[0]?.value?.statuses?.[0]?.status ?? null,
    phoneNumberIdInPayload,
    matchesEnv: phoneNumberIdInPayload === process.env.WHATSAPP_PHONE_NUMBER_ID,
  });

  const firstMessage = entries[0]?.changes?.[0]?.value?.messages?.[0];
  console.log("[whatsapp/webhook] first message", {
    keys: firstMessage ? Object.keys(firstMessage) : null,
    id: firstMessage?.id ?? null,
    from: firstMessage?.from ?? null,
    type: firstMessage?.type ?? null,
  });

  if (
    phoneNumberIdInPayload &&
    phoneNumberIdInPayload !== process.env.WHATSAPP_PHONE_NUMBER_ID
  ) {
    console.warn("[whatsapp/webhook] phone_number_id mismatch", {
      phoneNumberIdInPayload,
      envPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    });
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    `${request.headers.get("x-forwarded-proto") || "https"}://${request.headers.get("host") || "out-pi-sable.vercel.app"}`;

  try {
    await processWebhookPayload(payload, { origin });
  } catch (error: unknown) {
    console.error("[whatsapp/webhook] processing failed", {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
