/**
 * WhatsApp Intake — Server-Only Admin Queries
 *
 * Protected by requireRole(["admin", "manager"]) and executed through
 * the server-only service-role client (RLS on whatsapp_* tables has no
 * client-role policies).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { isConversationWindowOpen } from "./session";
import type {
  WhatsAppContactRow,
  WhatsAppConversationRow,
  WhatsAppDraftStatus,
  WhatsAppIntakeDocumentRow,
  WhatsAppIntakeDocumentWithPreview,
  WhatsAppIntakeDraftRow,
  WhatsAppIntakeQueueItem,
  WhatsAppMessageRow,
} from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/whatsapp/queries.ts is server-only.");
}

export interface CustomerOption {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
}

export interface IntakeDetailPayload {
  draft: WhatsAppIntakeDraftRow;
  goodsCategory: "agricultural" | "industrial" | "food" | "other" | null;
  contact: WhatsAppContactRow | null;
  documents: WhatsAppIntakeDocumentWithPreview[];
  messages: WhatsAppMessageRow[];
  linkedCustomer: CustomerOption | null;
  customers: CustomerOption[];
  currentUserRole: "admin" | "manager";
}

/**
 * List WhatsApp intake drafts for the admin review queue, newest first.
 */
export async function getWhatsAppIntakeQueue(filterStatus?: string): Promise<{
  items: WhatsAppIntakeQueueItem[];
  counts: Record<string, number>;
}> {
  await requireRole(["admin", "manager"]);
  const admin = createAdminClient();

  const { data: allDrafts, error } = await admin
    .from("whatsapp_intake_drafts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error || !allDrafts) {
    console.error("[whatsapp/queries] getWhatsAppIntakeQueue error", {
      error: error?.message,
    });
    return { items: [], counts: { all: 0 } };
  }

  const drafts = allDrafts as WhatsAppIntakeDraftRow[];
  const counts: Record<string, number> = {
    all: drafts.length,
    ready_for_review: 0,
    collecting: 0,
    converted: 0,
    rejected: 0,
  };
  for (const d of drafts) {
    counts[d.status] = (counts[d.status] ?? 0) + 1;
  }

  const validStatuses: WhatsAppDraftStatus[] = [
    "collecting",
    "ready_for_review",
    "converted",
    "rejected",
  ];
  const filtered =
    filterStatus && validStatuses.includes(filterStatus as WhatsAppDraftStatus)
      ? drafts.filter((d) => d.status === filterStatus)
      : drafts;

  if (filtered.length === 0) {
    return { items: [], counts };
  }

  const contactIds = Array.from(
    new Set(filtered.map((d) => d.contact_id).filter(Boolean) as string[]),
  );
  const customerIds = Array.from(
    new Set(filtered.map((d) => d.customer_id).filter(Boolean) as string[]),
  );
  const draftIds = filtered.map((d) => d.id);

  const [contactsRes, docsRes, customersRes] = await Promise.all([
    contactIds.length > 0
      ? admin
          .from("whatsapp_contacts")
          .select("id, wa_id, wa_user_id, phone_e164, profile_name")
          .in("id", contactIds)
      : Promise.resolve({ data: [] }),
    admin
      .from("whatsapp_intake_documents")
      .select("id, draft_id")
      .in("draft_id", draftIds),
    customerIds.length > 0
      ? admin
          .from("profiles")
          .select("id, full_name, email, phone")
          .in("id", customerIds)
      : Promise.resolve({ data: [] }),
  ]);

  const contactsById = new Map<
    string,
    Pick<WhatsAppContactRow, "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name">
  >();
  for (const c of (contactsRes.data || []) as Array<
    Pick<WhatsAppContactRow, "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name">
  >) {
    contactsById.set(c.id, c);
  }

  const docCountByDraft = new Map<string, number>();
  for (const doc of (docsRes.data || []) as Array<{ id: string; draft_id: string }>) {
    docCountByDraft.set(
      doc.draft_id,
      (docCountByDraft.get(doc.draft_id) ?? 0) + 1,
    );
  }

  const customersById = new Map<string, CustomerOption>();
  for (const cust of (customersRes.data || []) as CustomerOption[]) {
    customersById.set(cust.id, cust);
  }

  const items: WhatsAppIntakeQueueItem[] = filtered.map((draft) => ({
    ...draft,
    contact: draft.contact_id ? contactsById.get(draft.contact_id) ?? null : null,
    documents_count: docCountByDraft.get(draft.id) ?? 0,
    linked_customer: draft.customer_id
      ? customersById.get(draft.customer_id) ?? null
      : null,
  }));

  return { items, counts };
}

/**
 * Fetch a single intake draft with contact, files (+ signed preview URLs),
 * conversation transcript, linked customer, and customer list for re-linking.
 */
export async function getWhatsAppIntakeDetail(
  draftId: string,
): Promise<IntakeDetailPayload | null> {
  const currentUser = await requireRole(["admin", "manager"]);
  const admin = createAdminClient();

  const { data: draft, error } = await admin
    .from("whatsapp_intake_drafts")
    .select("*")
    .eq("id", draftId)
    .maybeSingle();

  if (error || !draft) {
    return null;
  }

  const typedDraft = draft as WhatsAppIntakeDraftRow;

  const [contactRes, convRes, docsRes, msgsRes, customersRes] = await Promise.all([
    typedDraft.contact_id
      ? admin
          .from("whatsapp_contacts")
          .select("*")
          .eq("id", typedDraft.contact_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    typedDraft.conversation_id
      ? admin
          .from("whatsapp_conversations")
          .select("answers")
          .eq("id", typedDraft.conversation_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("whatsapp_intake_documents")
      .select("*")
      .eq("draft_id", typedDraft.id)
      .order("created_at", { ascending: true }),
    typedDraft.conversation_id
      ? admin
          .from("whatsapp_messages")
          .select("*")
          .eq("conversation_id", typedDraft.conversation_id)
          .order("created_at", { ascending: true })
          .limit(100)
      : Promise.resolve({ data: [] }),
    admin
      .from("profiles")
      .select("id, full_name, email, phone")
      .eq("role", "customer")
      .order("created_at", { ascending: false })
      .limit(250),
  ]);

  const rawCategory = (
    convRes.data as { answers?: Record<string, unknown> } | null
  )?.answers?.goods_category;
  const goodsCategory =
    rawCategory === "agricultural" ||
    rawCategory === "industrial" ||
    rawCategory === "food" ||
    rawCategory === "other"
      ? rawCategory
      : null;

  const rawDocs = (docsRes.data || []) as WhatsAppIntakeDocumentRow[];
  const documents: WhatsAppIntakeDocumentWithPreview[] = await Promise.all(
    rawDocs.map(async (doc) => {
      const { data: signed } = await admin.storage
        .from("documents")
        .createSignedUrl(doc.storage_path, 3600);
      return {
        ...doc,
        signed_url: signed?.signedUrl ?? null,
      };
    }),
  );

  const customers = (customersRes.data || []) as CustomerOption[];
  let linkedCustomer: CustomerOption | null = null;

  if (typedDraft.customer_id) {
    linkedCustomer =
      customers.find((c) => c.id === typedDraft.customer_id) ?? null;
    if (!linkedCustomer) {
      const { data: singleCust } = await admin
        .from("profiles")
        .select("id, full_name, email, phone")
        .eq("id", typedDraft.customer_id)
        .maybeSingle();
      linkedCustomer = (singleCust as CustomerOption | null) ?? null;
    }
  }

  return {
    draft: typedDraft,
    goodsCategory,
    contact: (contactRes.data as WhatsAppContactRow | null) ?? null,
    documents,
    messages: (msgsRes.data || []) as WhatsAppMessageRow[],
    linkedCustomer,
    customers,
    currentUserRole: currentUser.role === "admin" ? "admin" : "manager",
  };
}

export interface ShipmentWhatsAppMessage extends WhatsAppMessageRow {
  signed_url: string | null;
}

export interface ShipmentWhatsAppThread {
  conversation: Pick<
    WhatsAppConversationRow,
    "id" | "shipment_id" | "window_expires_at" | "state"
  > | null;
  contact: Pick<
    WhatsAppContactRow,
    "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name"
  > | null;
  messages: ShipmentWhatsAppMessage[];
  isWindowOpen: boolean;
}

export interface ShipmentWhatsAppThreadDeps {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
}

/**
 * Fetch the WhatsApp conversation transcript and 24h window state for a shipment.
 * Generates 3600s signed URLs for messages that carry a stored attachment path.
 * Admin only.
 */
export async function getShipmentWhatsAppThread(
  shipmentId: string,
  deps?: ShipmentWhatsAppThreadDeps,
): Promise<ShipmentWhatsAppThread> {
  await (deps?.requireRole ?? requireRole)(["admin"]);
  const admin = deps?.admin ?? createAdminClient();

  const { data: convData } = await admin
    .from("whatsapp_conversations")
    .select("id, contact_id, shipment_id, window_expires_at, state")
    .eq("shipment_id", shipmentId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const conv = convData as
    | (Pick<
        WhatsAppConversationRow,
        "id" | "contact_id" | "shipment_id" | "window_expires_at" | "state"
      >)
    | null;

  if (!conv) {
    return {
      conversation: null,
      contact: null,
      messages: [],
      isWindowOpen: false,
    };
  }

  const [contactRes, msgsRes] = await Promise.all([
    admin
      .from("whatsapp_contacts")
      .select("id, wa_id, wa_user_id, phone_e164, profile_name")
      .eq("id", conv.contact_id)
      .maybeSingle(),
    admin
      .from("whatsapp_messages")
      .select("*")
      .eq("conversation_id", conv.id)
      .order("created_at", { ascending: true })
      .limit(150),
  ]);

  const rawMessages = (msgsRes.data || []) as WhatsAppMessageRow[];
  const messages: ShipmentWhatsAppMessage[] = await Promise.all(
    rawMessages.map(async (msg) => {
      if (!msg.storage_path) {
        return { ...msg, signed_url: null };
      }
      const { data: signed } = await admin.storage
        .from("documents")
        .createSignedUrl(msg.storage_path, 3600);
      return {
        ...msg,
        signed_url: signed?.signedUrl ?? null,
      };
    }),
  );

  return {
    conversation: {
      id: conv.id,
      shipment_id: conv.shipment_id,
      window_expires_at: conv.window_expires_at,
      state: conv.state,
    },
    contact:
      (contactRes.data as Pick<
        WhatsAppContactRow,
        "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name"
      > | null) ?? null,
    messages,
    isWindowOpen: isConversationWindowOpen(conv),
  };
}

export interface ContactWhatsAppMessage extends WhatsAppMessageRow {
  signed_url: string | null;
  shipment_reference: string | null;
}

export interface ContactWhatsAppConversation {
  id: string;
  shipment_id: string | null;
  shipment_reference: string | null;
  window_expires_at: string | null;
  is_window_open: boolean;
}

export interface ContactWhatsAppThread {
  conversations: ContactWhatsAppConversation[];
  messages: ContactWhatsAppMessage[];
  reply_conversation_id: string | null;
  is_window_open: boolean;
  contact: Pick<
    WhatsAppContactRow,
    "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name"
  > | null;
}

/**
 * Fetch all WhatsApp conversations and messages belonging to the contact
 * linked to a shipment, without merging conversations in the database.
 * Admin only.
 */
export async function getContactWhatsAppThread(
  shipmentId: string,
  deps?: ShipmentWhatsAppThreadDeps,
): Promise<ContactWhatsAppThread> {
  await (deps?.requireRole ?? requireRole)(["admin"]);
  const admin = deps?.admin ?? createAdminClient();

  const { data: seedConvData } = await admin
    .from("whatsapp_conversations")
    .select("id, contact_id, shipment_id, window_expires_at, state")
    .eq("shipment_id", shipmentId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const seedConv = seedConvData as Pick<
    WhatsAppConversationRow,
    "id" | "contact_id" | "shipment_id" | "window_expires_at" | "state"
  > | null;

  if (!seedConv || !seedConv.contact_id) {
    return {
      conversations: [],
      messages: [],
      reply_conversation_id: null,
      is_window_open: false,
      contact: null,
    };
  }

  const [contactRes, convsRes] = await Promise.all([
    admin
      .from("whatsapp_contacts")
      .select("id, wa_id, wa_user_id, phone_e164, profile_name")
      .eq("id", seedConv.contact_id)
      .maybeSingle(),
    admin
      .from("whatsapp_conversations")
      .select("id, shipment_id, window_expires_at")
      .eq("contact_id", seedConv.contact_id)
      .order("updated_at", { ascending: false }),
  ]);

  const rawConvs = (convsRes.data || []) as Array<
    Pick<WhatsAppConversationRow, "id" | "shipment_id" | "window_expires_at">
  >;
  const convIds = rawConvs.map((c) => c.id);
  const shipmentIds = Array.from(
    new Set(
      rawConvs
        .map((c) => c.shipment_id)
        .filter((sid): sid is string => Boolean(sid)),
    ),
  );

  const [shipmentsRes, msgsRes] = await Promise.all([
    shipmentIds.length > 0
      ? admin
          .from("shipments")
          .select("id, reference_number")
          .in("id", shipmentIds)
      : Promise.resolve({
          data: [] as Array<{ id: string; reference_number: string | null }>,
        }),
    convIds.length > 0
      ? admin
          .from("whatsapp_messages")
          .select("*")
          .in("conversation_id", convIds)
          .order("created_at", { ascending: true })
          .limit(300)
      : Promise.resolve({ data: [] as WhatsAppMessageRow[] }),
  ]);

  const shipmentRefById = new Map<string, string | null>();
  for (const row of (shipmentsRes.data || []) as Array<{
    id: string;
    reference_number: string | null;
  }>) {
    shipmentRefById.set(row.id, row.reference_number ?? null);
  }

  const nowMs = Date.now();
  const convRefById = new Map<string, string | null>();
  let replyConversationId: string | null = null;
  let newestOpenExpiryMs = -Infinity;

  const conversations: ContactWhatsAppConversation[] = rawConvs.map((c) => {
    const shipmentRef = c.shipment_id
      ? (shipmentRefById.get(c.shipment_id) ?? null)
      : null;
    convRefById.set(c.id, shipmentRef);

    const isOpen = isConversationWindowOpen(c, nowMs);
    if (isOpen && c.window_expires_at) {
      const expiresMs = new Date(c.window_expires_at).getTime();
      if (!Number.isNaN(expiresMs) && expiresMs > newestOpenExpiryMs) {
        newestOpenExpiryMs = expiresMs;
        replyConversationId = c.id;
      }
    }

    return {
      id: c.id,
      shipment_id: c.shipment_id ?? null,
      shipment_reference: shipmentRef,
      window_expires_at: c.window_expires_at ?? null,
      is_window_open: isOpen,
    };
  });

  const rawMessages = (msgsRes.data || []) as WhatsAppMessageRow[];
  const messages: ContactWhatsAppMessage[] = await Promise.all(
    rawMessages.map(async (msg) => {
      const shipmentRef = convRefById.get(msg.conversation_id) ?? null;
      if (!msg.storage_path) {
        return {
          ...msg,
          signed_url: null,
          shipment_reference: shipmentRef,
        };
      }
      const { data: signed, error: signError } = await admin.storage
        .from("documents")
        .createSignedUrl(msg.storage_path, 3600);
      if (!signed?.signedUrl) {
        console.error("[whatsapp/queries] createSignedUrl returned no data", {
          storage_path: msg.storage_path,
          message_id: msg.id,
          error: signError?.message ?? "no_signed_url",
        });
      }
      return {
        ...msg,
        signed_url: signed?.signedUrl ?? null,
        shipment_reference: shipmentRef,
      };
    }),
  );

  return {
    conversations,
    messages,
    reply_conversation_id: replyConversationId,
    is_window_open: replyConversationId !== null,
    contact:
      (contactRes.data as Pick<
        WhatsAppContactRow,
        "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name"
      > | null) ?? null,
  };
}
