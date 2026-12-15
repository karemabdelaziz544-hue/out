/**
 * WhatsApp Intake Channel — Types & Constants
 *
 * Standalone additive types for Phase 1 WhatsApp intake.
 */

export type WhatsAppContactAccountStatus =
  | "unknown"
  | "linked_existing"
  | "created"
  | "failed";

export type WhatsAppDraftAccountStatus =
  | "pending"
  | "created"
  | "linked_existing"
  | "failed";

export type WhatsAppConversationState =
  | "greeting"
  | "asking"
  | "confirming"
  | "completed"
  | "abandoned";

export type WhatsAppDraftStatus =
  | "collecting"
  | "ready_for_review"
  | "converted"
  | "rejected";

export type WhatsAppIntakeDocumentType =
  | "preliminary_invoice"
  | "commercial_invoice"
  | "packing_list"
  | "bill_of_lading"
  | "certificate_of_origin";

export const WHATSAPP_INTAKE_DOCUMENT_TYPES: WhatsAppIntakeDocumentType[] = [
  "preliminary_invoice",
  "commercial_invoice",
  "packing_list",
  "bill_of_lading",
  "certificate_of_origin",
];

export const WHATSAPP_INTAKE_DOCUMENT_LABELS: Record<
  WhatsAppIntakeDocumentType,
  string
> = {
  preliminary_invoice: "الفاتورة المبدئية",
  commercial_invoice: "الفاتورة التجارية",
  packing_list: "قائمة التعبئة",
  bill_of_lading: "بوليصة الشحن",
  certificate_of_origin: "شهادة المنشأ",
};

/**
 * Map WhatsApp document types onto the exact `public.documents`
 * taxonomy used by the existing shipment document review screens.
 */
export function mapIntakeDocTypeToShipmentDocument(
  docType: WhatsAppIntakeDocumentType,
): {
  document_type: string;
  title: string;
} {
  if (docType === "preliminary_invoice") {
    return {
      document_type: "فاتورة مبدئية",
      title: "الفاتورة المبدئية",
    };
  }
  return {
    document_type: docType,
    title: WHATSAPP_INTAKE_DOCUMENT_LABELS[docType],
  };
}

export const WHATSAPP_DRAFT_STATUS_LABELS: Record<WhatsAppDraftStatus, string> = {
  collecting: "جاري الاستقبال",
  ready_for_review: "جاهز للمراجعة",
  converted: "تم التحويل لشحنة",
  rejected: "مرفوض",
};

export const WHATSAPP_ACCOUNT_STATUS_LABELS: Record<
  WhatsAppDraftAccountStatus,
  string
> = {
  pending: "قيد التجهيز",
  created: "تم إنشاء حساب",
  linked_existing: "مرتبط بحساب موجود",
  failed: "فشل إنشاء الحساب",
};

export const WHATSAPP_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export const WHATSAPP_ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export interface WhatsAppContactRow {
  id: string;
  wa_id: string | null;
  wa_user_id: string | null;
  phone_e164: string | null;
  profile_name: string | null;
  first_seen_at: string;
  last_seen_at: string;
  customer_id: string | null;
  account_status: WhatsAppContactAccountStatus;
  account_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppConversationRow {
  id: string;
  contact_id: string;
  wa_user_id: string | null;
  shipment_id: string | null;
  customer_id: string | null;
  state: WhatsAppConversationState;
  step_key: string | null;
  answers: Record<string, unknown>;
  window_expires_at: string | null;
  started_at: string;
  updated_at: string;
  intake_draft_id: string | null;
}

export interface WhatsAppMessageRow {
  id: string;
  conversation_id: string;
  direction: "inbound" | "outbound";
  wa_message_id: string | null;
  wa_id: string | null;
  from_wa_user_id: string | null;
  type: "text" | "document" | "image" | "interactive" | "other" | null;
  body: string | null;
  media_id: string | null;
  mime_type: string | null;
  file_name: string | null;
  storage_path: string | null;
  document_id: string | null;
  status: "received" | "sent" | "delivered" | "read" | "failed" | null;
  error: string | null;
  created_at: string;
}

export interface WhatsAppIntakeDraftRow {
  id: string;
  conversation_id: string | null;
  contact_id: string | null;
  status: WhatsAppDraftStatus;
  customer_email: string | null;
  supplier_name: string | null;
  country_of_origin: string | null;
  port_of_arrival: string | null;
  package_type: string | null;
  goods_description: string | null;
  notes: string | null;
  packages_count: number | null;
  gross_weight: number | null;
  customer_id: string | null;
  company_id: string | null;
  account_status: WhatsAppDraftAccountStatus;
  account_error: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  converted_shipment_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppIntakeDocumentRow {
  id: string;
  draft_id: string;
  document_type: WhatsAppIntakeDocumentType;
  storage_path: string;
  mime_type: string | null;
  file_size: number | null;
  original_file_name: string | null;
  media_id: string | null;
  created_at: string;
}

export interface WhatsAppIntakeQueueItem extends WhatsAppIntakeDraftRow {
  contact: Pick<
    WhatsAppContactRow,
    "id" | "wa_id" | "wa_user_id" | "phone_e164" | "profile_name"
  > | null;
  documents_count: number;
  linked_customer?: {
    id: string;
    full_name: string | null;
    email: string;
    phone: string | null;
  } | null;
}

export interface WhatsAppIntakeDocumentWithPreview extends WhatsAppIntakeDocumentRow {
  signed_url: string | null;
}

export interface WhatsAppWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          profile?: { name?: string };
          wa_id?: string;
          user_id?: string;
        }>;
        messages?: Array<{
          from?: string;
          from_user_id?: string;
          id?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          image?: {
            id?: string;
            mime_type?: string;
            sha256?: string;
            caption?: string;
          };
          document?: {
            id?: string;
            mime_type?: string;
            sha256?: string;
            filename?: string;
            caption?: string;
          };
          interactive?: {
            type?: string;
            button_reply?: {
              id?: string;
              title?: string;
            };
          };
        }>;
        statuses?: Array<{
          id?: string;
          status?: string;
          timestamp?: string;
          recipient_id?: string;
          recipient_user_id?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}
