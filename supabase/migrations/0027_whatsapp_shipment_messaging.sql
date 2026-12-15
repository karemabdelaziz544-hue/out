-- ============================================================
-- Migration: 0027_whatsapp_shipment_messaging
-- Description: Link WhatsApp conversations to shipments and customers
--              for post-conversion operator messaging, and allow
--              'interactive' message types (button replies).
-- Safe & Idempotent: Can be run repeatedly without errors.
-- ============================================================

-- ─── 1. Link conversations to shipments and customers ─────────────────────────

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS shipment_id uuid REFERENCES public.shipments(id) ON DELETE SET NULL;

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS whatsapp_conversations_shipment_id_idx
  ON public.whatsapp_conversations (shipment_id)
  WHERE shipment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS whatsapp_conversations_customer_id_idx
  ON public.whatsapp_conversations (customer_id, updated_at DESC)
  WHERE customer_id IS NOT NULL;

-- Backfill any already-converted intake drafts so existing shipments inherit their conversation
UPDATE public.whatsapp_conversations c
SET
  shipment_id = d.converted_shipment_id,
  customer_id = COALESCE(c.customer_id, d.customer_id)
FROM public.whatsapp_intake_drafts d
WHERE d.conversation_id = c.id
  AND d.converted_shipment_id IS NOT NULL
  AND c.shipment_id IS NULL;

-- ─── 2. Allow 'interactive' in whatsapp_messages.type CHECK ───────────────────

DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_messages'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%type%'
      AND pg_get_constraintdef(oid) ILIKE '%document%'
  LOOP
    EXECUTE format('ALTER TABLE public.whatsapp_messages DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_type_check
  CHECK (type IN ('text', 'document', 'image', 'interactive', 'other'));
