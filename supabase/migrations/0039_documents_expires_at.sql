-- ============================================================
-- Migration: 0039_documents_expires_at
-- Purpose:
--   Add optional expires_at (date) column to public.documents so
--   customer (/my-documents) and admin (/documents) uploaded
--   documents feed the same expiry warning strip, header badge,
--   and automated 30/14/7/1/0 reminder engine.
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0038).
-- ============================================================

BEGIN;

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS expires_at date NULL;

CREATE INDEX IF NOT EXISTS documents_expires_at_idx
  ON public.documents (expires_at)
  WHERE expires_at IS NOT NULL;

COMMENT ON COLUMN public.documents.expires_at IS
  'Optional expiry date for uploaded customer/admin documents; scanned by the document expiry reminder engine.';

COMMIT;
