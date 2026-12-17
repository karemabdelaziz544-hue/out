-- ============================================================
-- Migration: 0035_company_document_expiry_and_reminders
-- Purpose:
--   1. Add nullable date columns on public.companies for the 4 core
--      company papers: commercial_registration_expiry, tax_card_expiry,
--      import_card_expiry, vat_expiry.
--   2. Add nullable expires_at (date) on public.company_documents.
--   3. Create public.document_reminders table with unique deduplication
--      constraint on (company_id, document_key, expires_on, threshold_days)
--      and admin-only SELECT RLS policy.
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0034).
-- ============================================================

BEGIN;

-- ─── 1. Expiry Date Columns on public.companies ───────────────────────────────

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS commercial_registration_expiry date NULL,
  ADD COLUMN IF NOT EXISTS tax_card_expiry date NULL,
  ADD COLUMN IF NOT EXISTS import_card_expiry date NULL,
  ADD COLUMN IF NOT EXISTS vat_expiry date NULL;

-- ─── 2. Optional Expiry Date on public.company_documents ──────────────────────

ALTER TABLE public.company_documents
  ADD COLUMN IF NOT EXISTS expires_at date NULL;

-- ─── 3. Document Expiry Reminders Ledger Table ─────────────────────────────────

CREATE TABLE IF NOT EXISTS public.document_reminders (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  document_key   text NOT NULL CHECK (
    document_key IN ('commercial_registration', 'tax_card', 'import_card', 'vat')
    OR document_key LIKE 'document:%'
  ),
  expires_on     date NOT NULL,
  threshold_days integer NOT NULL,
  sent_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT document_reminders_unique_key
    UNIQUE (company_id, document_key, expires_on, threshold_days)
);

CREATE INDEX IF NOT EXISTS document_reminders_company_sent_idx
  ON public.document_reminders (company_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS document_reminders_expires_on_idx
  ON public.document_reminders (expires_on);

ALTER TABLE public.document_reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "document_reminders_select_admin" ON public.document_reminders;
CREATE POLICY "document_reminders_select_admin"
  ON public.document_reminders
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

COMMENT ON TABLE public.document_reminders IS
  'Deduplicated log of company document expiry reminders sent via in-app notification and WhatsApp.';

COMMIT;
