-- ============================================================
-- Migration: 0025_whatsapp_intake
-- Description: Additive Phase 1 tables for the WhatsApp shipment
--              intake channel. Server-only tables (RLS enabled with
--              no public/authenticated policies; all access via
--              service_role).
-- Safe & Idempotent: Can be run repeatedly without errors.
-- ============================================================

-- ─── 1. WhatsApp Contacts ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whatsapp_contacts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id           text NOT NULL UNIQUE,
  phone_e164      text,
  profile_name    text,
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  customer_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  account_status  text NOT NULL DEFAULT 'unknown'
                  CHECK (account_status IN ('unknown', 'linked_existing', 'created', 'failed')),
  account_error   text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_contacts_phone_e164_idx
  ON public.whatsapp_contacts (phone_e164);

CREATE INDEX IF NOT EXISTS whatsapp_contacts_customer_id_idx
  ON public.whatsapp_contacts (customer_id);

DROP TRIGGER IF EXISTS whatsapp_contacts_updated_at ON public.whatsapp_contacts;
CREATE TRIGGER whatsapp_contacts_updated_at
  BEFORE UPDATE ON public.whatsapp_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ─── 2. WhatsApp Conversations ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id        uuid NOT NULL REFERENCES public.whatsapp_contacts(id) ON DELETE CASCADE,
  state             text NOT NULL DEFAULT 'greeting'
                    CHECK (state IN ('greeting', 'asking', 'confirming', 'completed', 'abandoned')),
  step_key          text,
  answers           jsonb NOT NULL DEFAULT '{}'::jsonb,
  window_expires_at timestamptz,
  started_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  intake_draft_id   uuid
);

CREATE INDEX IF NOT EXISTS whatsapp_conversations_contact_updated_idx
  ON public.whatsapp_conversations (contact_id, updated_at DESC);

DROP TRIGGER IF EXISTS whatsapp_conversations_updated_at ON public.whatsapp_conversations;
CREATE TRIGGER whatsapp_conversations_updated_at
  BEFORE UPDATE ON public.whatsapp_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ─── 3. WhatsApp Messages ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  uuid NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  direction        text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  wa_message_id    text UNIQUE,
  type             text CHECK (type IN ('text', 'document', 'image', 'other')),
  body             text,
  media_id         text,
  mime_type        text,
  file_name        text,
  status           text CHECK (status IN ('received', 'sent', 'delivered', 'read', 'failed')),
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_messages_conversation_created_idx
  ON public.whatsapp_messages (conversation_id, created_at ASC);

-- ─── 4. WhatsApp Intake Drafts ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whatsapp_intake_drafts (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id        uuid REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  contact_id             uuid REFERENCES public.whatsapp_contacts(id) ON DELETE SET NULL,
  status                 text NOT NULL DEFAULT 'collecting'
                         CHECK (status IN ('collecting', 'ready_for_review', 'converted', 'rejected')),
  customer_email         text,
  supplier_name          text,
  country_of_origin      text,
  port_of_arrival        text,
  package_type           text,
  goods_description      text,
  notes                  text,
  packages_count         integer,
  gross_weight           numeric,
  customer_id            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  company_id             uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  account_status         text NOT NULL DEFAULT 'pending'
                         CHECK (account_status IN ('pending', 'created', 'linked_existing', 'failed')),
  account_error          text,
  reviewed_by            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at            timestamptz,
  converted_shipment_id  uuid REFERENCES public.shipments(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- Link whatsapp_conversations.intake_draft_id -> whatsapp_intake_drafts(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_whatsapp_conversations_intake_draft'
  ) THEN
    ALTER TABLE public.whatsapp_conversations
      ADD CONSTRAINT fk_whatsapp_conversations_intake_draft
      FOREIGN KEY (intake_draft_id) REFERENCES public.whatsapp_intake_drafts(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS whatsapp_intake_drafts_status_created_idx
  ON public.whatsapp_intake_drafts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_intake_drafts_customer_email_idx
  ON public.whatsapp_intake_drafts (lower(customer_email));

CREATE INDEX IF NOT EXISTS whatsapp_intake_drafts_customer_id_idx
  ON public.whatsapp_intake_drafts (customer_id);

DROP TRIGGER IF EXISTS whatsapp_intake_drafts_updated_at ON public.whatsapp_intake_drafts;
CREATE TRIGGER whatsapp_intake_drafts_updated_at
  BEFORE UPDATE ON public.whatsapp_intake_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ─── 5. WhatsApp Intake Documents ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whatsapp_intake_documents (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id            uuid NOT NULL REFERENCES public.whatsapp_intake_drafts(id) ON DELETE CASCADE,
  document_type       text NOT NULL DEFAULT 'preliminary_invoice'
                      CHECK (
                        document_type IN (
                          'preliminary_invoice',
                          'commercial_invoice',
                          'packing_list',
                          'bill_of_lading',
                          'certificate_of_origin'
                        )
                      ),
  storage_path        text NOT NULL,
  mime_type           text,
  file_size           bigint,
  original_file_name  text,
  media_id            text,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_intake_documents_draft_id_idx
  ON public.whatsapp_intake_documents (draft_id);

-- ─── 6. Row Level Security (Server-Only / Service Role Access Only) ───────────

ALTER TABLE public.whatsapp_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_intake_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_intake_documents ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke direct client-role privileges; server-side service_role only.
REVOKE ALL ON TABLE public.whatsapp_contacts FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_conversations FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_messages FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_intake_drafts FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_intake_documents FROM anon, authenticated;

GRANT ALL ON TABLE public.whatsapp_contacts TO service_role;
GRANT ALL ON TABLE public.whatsapp_conversations TO service_role;
GRANT ALL ON TABLE public.whatsapp_messages TO service_role;
GRANT ALL ON TABLE public.whatsapp_intake_drafts TO service_role;
GRANT ALL ON TABLE public.whatsapp_intake_documents TO service_role;
