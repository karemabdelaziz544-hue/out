-- ============================================================
-- Migration: 0026_whatsapp_bsuid
-- Description: Support Meta WhatsApp Business-Scoped User IDs (BSUID)
--              when username-enabled accounts omit the phone number (`from`).
-- Safe & Idempotent: Can be run repeatedly without errors.
-- ============================================================

-- ─── 1. WhatsApp Contacts: nullable wa_id + unique wa_user_id ─────────────────

ALTER TABLE public.whatsapp_contacts
  ALTER COLUMN wa_id DROP NOT NULL;

ALTER TABLE public.whatsapp_contacts
  ADD COLUMN IF NOT EXISTS wa_user_id text;

-- Note: PostgreSQL UNIQUE constraints natively allow multiple NULL values,
-- so the existing UNIQUE constraint on wa_id already tolerates NULL.
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_contacts_wa_user_id_uniq
  ON public.whatsapp_contacts (wa_user_id)
  WHERE wa_user_id IS NOT NULL;

-- ─── 2. WhatsApp Conversations: track wa_user_id ──────────────────────────────

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS wa_user_id text;

CREATE INDEX IF NOT EXISTS whatsapp_conversations_wa_user_id_idx
  ON public.whatsapp_conversations (wa_user_id, updated_at DESC)
  WHERE wa_user_id IS NOT NULL;

-- ─── 3. WhatsApp Messages: record phone wa_id and/or BSUID from_wa_user_id ────

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS wa_id text;

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS from_wa_user_id text;

CREATE INDEX IF NOT EXISTS whatsapp_messages_from_wa_user_id_idx
  ON public.whatsapp_messages (from_wa_user_id)
  WHERE from_wa_user_id IS NOT NULL;
