-- ============================================================
-- Migration: 0028_whatsapp_message_media
-- Description: Store Supabase Storage path and linked public.documents row
--              on whatsapp_messages for inbound shipment media attachments.
-- Safe & Idempotent: Can be run repeatedly without errors.
-- ============================================================

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS storage_path text;

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS whatsapp_messages_document_id_idx
  ON public.whatsapp_messages (document_id)
  WHERE document_id IS NOT NULL;
