-- =============================================================================
-- Migration: 0040_document_deletions_and_team_delete_audit
-- Purpose:
--   1. Add nullable uploaded_by column to public.documents so customer
--      self-uploads can be distinguished from admin-on-behalf uploads.
--   2. Create public.document_deletions immutable audit log table.
--   3. Allow 'member_deleted' in public.team_activity_logs.action CHECK.
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0039).
-- =============================================================================

BEGIN;

-- ─── 1. Track who uploaded each document ─────────────────────────────────────

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS uploaded_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS documents_uploaded_by_idx
  ON public.documents (uploaded_by)
  WHERE uploaded_by IS NOT NULL;

COMMENT ON COLUMN public.documents.uploaded_by IS
  'Profile ID of the user who uploaded the document (used to restrict customer deletes to self-uploads).';

-- ─── 2. Immutable Document Deletions Audit Table ─────────────────────────────

CREATE TABLE IF NOT EXISTS public.document_deletions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     uuid NOT NULL,
  title           text NOT NULL,
  file_name       text NULL,
  file_path       text NULL,
  document_type   text NULL,
  customer_id     uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  company_id      uuid NULL REFERENCES public.companies(id) ON DELETE SET NULL,
  shipment_id     uuid NULL REFERENCES public.shipments(id) ON DELETE SET NULL,
  expires_at      date NULL,
  deleted_by      uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_by_name text NULL,
  deleted_by_email text NULL,
  deleted_by_role text NULL,
  deleted_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_deletions_deleted_at_idx
  ON public.document_deletions (deleted_at DESC);

CREATE INDEX IF NOT EXISTS document_deletions_customer_id_idx
  ON public.document_deletions (customer_id, deleted_at DESC);

ALTER TABLE public.document_deletions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "document_deletions_select_admin_manager" ON public.document_deletions;
CREATE POLICY "document_deletions_select_admin_manager"
  ON public.document_deletions
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS "document_deletions_insert_own" ON public.document_deletions;
CREATE POLICY "document_deletions_insert_own"
  ON public.document_deletions
  FOR INSERT
  TO authenticated
  WITH CHECK (deleted_by = auth.uid());

COMMENT ON TABLE public.document_deletions IS
  'Immutable audit log of deleted documents across admin and customer document lists.';

-- ─── 3. Extend team_activity_logs action CHECK to allow 'member_deleted' ─────

DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'team_activity_logs'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%action%'
  LOOP
    EXECUTE format('ALTER TABLE public.team_activity_logs DROP CONSTRAINT IF EXISTS %I', v_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.team_activity_logs
  ADD CONSTRAINT team_activity_logs_action_check
  CHECK (
    action IN (
      'member_created',
      'role_changed',
      'member_activated',
      'member_disabled',
      'member_deleted'
    )
  );

COMMIT;
