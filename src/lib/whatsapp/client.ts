/**
 * Meta WhatsApp Cloud API (Graph v21.0) Client — SERVER ONLY
 *
 * Thin wrapper for WhatsApp messaging:
 * - sendText(target, body)
 * - sendInteractiveButtons(target, body, buttons)
 * - sendTemplate(target, templateName, languageCode, components)
 * - getMediaUrl(mediaId)
 * - downloadMedia(mediaId)
 * - markRead(waMessageId)
 *
 * Never logs WHATSAPP_ACCESS_TOKEN or customer document contents.
 */

import {
  WHATSAPP_ALLOWED_MIME_TYPES,
  WHATSAPP_MAX_FILE_SIZE_BYTES,
} from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/whatsapp/client.ts is server-only.");
}

const GRAPH_API_BASE = "https://graph.facebook.com/v21.0";
const DEFAULT_TIMEOUT_MS = 15_000;

export class WhatsAppGraphError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly subcode?: number;

  constructor(
    message: string,
    options: { status: number; code?: number; subcode?: number },
  ) {
    super(message);
    this.name = "WhatsAppGraphError";
    this.status = options.status;
    this.code = options.code;
    this.subcode = options.subcode;
  }
}

export class WhatsAppMediaValidationError extends Error {
  readonly userMessage: string;

  constructor(userMessage: string) {
    super(userMessage);
    this.name = "WhatsAppMediaValidationError";
    this.userMessage = userMessage;
  }
}

function getWhatsAppConfig(): { phoneNumberId: string; accessToken: string } {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();

  if (!phoneNumberId || !accessToken) {
    throw new WhatsAppGraphError(
      "WhatsApp Cloud API credentials are not configured.",
      { status: 500 },
    );
  }

  return { phoneNumberId, accessToken };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseGraphError(response: Response): Promise<WhatsAppGraphError> {
  let code: number | undefined;
  let subcode: number | undefined;
  let message = `WhatsApp Graph API error (HTTP ${response.status})`;

  try {
    const data = (await response.json()) as {
      error?: { message?: string; code?: number; error_subcode?: number };
    };
    if (data?.error) {
      message = data.error.message || message;
      code = data.error.code;
      subcode = data.error.error_subcode;
    }
  } catch {
    // Non-JSON response body
  }

  return new WhatsAppGraphError(message, {
    status: response.status,
    code,
    subcode,
  });
}

export interface SendTextResult {
  waMessageId: string | null;
}

export type WhatsAppRecipient =
  | string
  | {
      toWaId?: string | null;
      toUserId?: string | null;
    };

function resolveRecipientField(
  target: WhatsAppRecipient,
): { to: string } | { recipient: string } {
  const toWaId =
    typeof target === "string"
      ? target.trim() || null
      : target.toWaId?.trim() || null;
  const toUserId =
    typeof target === "string" ? null : target.toUserId?.trim() || null;

  if (!toWaId && !toUserId) {
    throw new WhatsAppGraphError(
      "Cannot send WhatsApp message without either a phone number or BSUID.",
      { status: 400 },
    );
  }

  return toWaId ? { to: toWaId } : { recipient: toUserId! };
}

/**
 * Build the Meta Cloud API text message payload.
 * - When a phone number (`toWaId`) is known, sends `to: <phone>` and never `recipient`.
 * - When only a BSUID (`toUserId`) is known, omits `to` and sends `recipient: <BSUID>`.
 */
export function buildOutboundTextPayload(
  target: WhatsAppRecipient,
  body: string,
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...resolveRecipientField(target),
    type: "text",
    text: {
      preview_url: false,
      body,
    },
  };
}

export interface WhatsAppInteractiveButton {
  id: string;
  title: string;
}

/**
 * Build the Meta Cloud API interactive reply-buttons payload.
 */
export function buildInteractiveButtonsPayload(
  target: WhatsAppRecipient,
  body: string,
  buttons: WhatsAppInteractiveButton[],
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...resolveRecipientField(target),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: "reply",
          reply: {
            id: b.id,
            title: b.title,
          },
        })),
      },
    },
  };
}

/**
 * Build the Meta Cloud API approved template message payload.
 */
export function buildTemplatePayload(
  target: WhatsAppRecipient,
  templateName: string,
  languageCode: string,
  components?: Array<Record<string, unknown>>,
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...resolveRecipientField(target),
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(components && components.length > 0 ? { components } : {}),
    },
  };
}

async function postMessagePayload(
  payload: Record<string, unknown>,
): Promise<SendTextResult> {
  const { phoneNumberId, accessToken } = getWhatsAppConfig();

  const response = await fetchWithTimeout(
    `${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw await parseGraphError(response);
  }

  const data = (await response.json()) as {
    messages?: Array<{ id?: string }>;
  };

  return {
    waMessageId: data?.messages?.[0]?.id ?? null,
  };
}

/**
 * Send a free-form text reply inside an open customer conversation window.
 */
export async function sendText(
  target: WhatsAppRecipient,
  body: string,
): Promise<SendTextResult> {
  return postMessagePayload(buildOutboundTextPayload(target, body));
}

/**
 * Send an interactive message with up to 3 quick-reply buttons inside an open window.
 */
export async function sendInteractiveButtons(
  target: WhatsAppRecipient,
  body: string,
  buttons: WhatsAppInteractiveButton[],
): Promise<SendTextResult> {
  return postMessagePayload(
    buildInteractiveButtonsPayload(target, body, buttons),
  );
}

/**
 * Send a Meta-approved template message (used when the 24h window is closed).
 */
export async function sendTemplate(
  target: WhatsAppRecipient,
  templateName: string,
  languageCode: string,
  components?: Array<Record<string, unknown>>,
): Promise<SendTextResult> {
  return postMessagePayload(
    buildTemplatePayload(target, templateName, languageCode, components),
  );
}

export interface MediaUrlInfo {
  url: string;
  mimeType: string;
  fileSize?: number;
}

/**
 * Resolve a temporary (5-minute) download URL for a WhatsApp media object.
 */
export async function getMediaUrl(mediaId: string): Promise<MediaUrlInfo> {
  const { accessToken } = getWhatsAppConfig();

  const response = await fetchWithTimeout(
    `${GRAPH_API_BASE}/${encodeURIComponent(mediaId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw await parseGraphError(response);
  }

  const data = (await response.json()) as {
    url?: string;
    mime_type?: string;
    file_size?: number;
  };

  if (!data?.url) {
    throw new WhatsAppGraphError("Media URL missing in Graph API response.", {
      status: 502,
    });
  }

  return {
    url: data.url,
    mimeType: (data.mime_type || "").split(";")[0].trim().toLowerCase(),
    fileSize: typeof data.file_size === "number" ? data.file_size : undefined,
  };
}

export interface DownloadedMedia {
  buffer: Buffer;
  mimeType: string;
  fileSize: number;
}

export function validateWhatsAppMediaMeta(
  mimeType: string,
  fileSize?: number,
): void {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
  if (
    !(WHATSAPP_ALLOWED_MIME_TYPES as readonly string[]).includes(cleanMime)
  ) {
    throw new WhatsAppMediaValidationError(
      "نوع الملف غير مدعوم. الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP).",
    );
  }

  if (typeof fileSize === "number" && fileSize > WHATSAPP_MAX_FILE_SIZE_BYTES) {
    throw new WhatsAppMediaValidationError(
      "حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت). الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP).",
    );
  }
}

/**
 * Resolve media metadata, validate allowlist & 20 MB limit, and download bytes.
 */
export async function downloadMedia(mediaId: string): Promise<DownloadedMedia> {
  const { accessToken } = getWhatsAppConfig();
  const info = await getMediaUrl(mediaId);

  validateWhatsAppMediaMeta(info.mimeType, info.fileSize);

  const response = await fetchWithTimeout(
    info.url,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    30_000,
  );

  if (!response.ok) {
    throw await parseGraphError(response);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const effectiveMime = (
    info.mimeType ||
    response.headers.get("content-type") ||
    ""
  )
    .split(";")[0]
    .trim()
    .toLowerCase();

  validateWhatsAppMediaMeta(effectiveMime, buffer.byteLength);

  return {
    buffer,
    mimeType: effectiveMime,
    fileSize: buffer.byteLength,
  };
}

/**
 * Send an optional read receipt for an inbound WhatsApp message.
 */
export async function markRead(waMessageId: string): Promise<void> {
  const { phoneNumberId, accessToken } = getWhatsAppConfig();

  const response = await fetchWithTimeout(
    `${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: waMessageId,
      }),
    },
  );

  if (!response.ok) {
    throw await parseGraphError(response);
  }
}
