-- =============================================================================
-- Migration 0042: Public Contact Messages (`public.contact_messages`)
-- =============================================================================
-- Purpose:
--   Persist submissions from the public `/contact` form and track how many
--   active admins/managers were notified. Public writes happen server-side via
--   service role after strict validation; only admin/manager may read/review.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 120),
  phone text NOT NULL CHECK (char_length(trim(phone)) >= 8 AND char_length(phone) <= 32),
  email text NULL,
  subject text NULL,
  message text NULL,
  source text NOT NULL DEFAULT 'contact_page',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  notified_admins_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at
  ON public.contact_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_messages_status
  ON public.contact_messages (status);

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contact_messages_select_admin_manager" ON public.contact_messages;
CREATE POLICY "contact_messages_select_admin_manager"
  ON public.contact_messages
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS "contact_messages_update_admin_manager" ON public.contact_messages;
CREATE POLICY "contact_messages_update_admin_manager"
  ON public.contact_messages
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

DROP POLICY IF EXISTS "contact_messages_delete_admin" ON public.contact_messages;
CREATE POLICY "contact_messages_delete_admin"
  ON public.contact_messages
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

GRANT SELECT, UPDATE, DELETE ON public.contact_messages TO authenticated;
