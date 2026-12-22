-- =============================================================================
-- Migration 0044: Contact Message Read State & Manual Task Cancellation
-- =============================================================================
-- 1. Add read_at / read_by tracking to public.contact_messages with partial
--    index for fast unread badge counts in the dashboard sidebar.
-- 2. Allow 'cancelled' status on public.manual_tasks with cancelled_at /
--    cancelled_by audit columns.
-- =============================================================================

-- 1. Contact messages read state
ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS read_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS read_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.contact_messages
SET read_at = created_at
WHERE status IN ('reviewed', 'archived')
  AND read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_contact_messages_unread
  ON public.contact_messages (created_at DESC)
  WHERE read_at IS NULL;

-- 2. Manual tasks cancellation support
ALTER TABLE public.manual_tasks
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'manual_tasks'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%status%'
      AND pg_get_constraintdef(con.oid) LIKE '%completed%'
  LOOP
    EXECUTE format('ALTER TABLE public.manual_tasks DROP CONSTRAINT IF EXISTS %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.manual_tasks
  ADD CONSTRAINT manual_tasks_status_check
  CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled'));
