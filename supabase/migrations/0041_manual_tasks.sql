-- =============================================================================
-- Migration 0041: Manual Operational Tasks (`public.manual_tasks`)
-- =============================================================================
-- Purpose:
--   Add manual tasks created and assigned by `admin` or `manager` alongside
--   the existing derived stage tasks from `shipment_customs_stages`.
--   Completing a manual task NEVER mutates `shipments` or `shipment_customs_stages`.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.manual_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 200),
  description text NULL,
  shipment_id uuid NULL REFERENCES public.shipments(id) ON DELETE SET NULL,
  assigned_role public.user_role NULL CHECK (
    assigned_role IS NULL OR assigned_role IN ('admin', 'manager', 'data_entry', 'scout', 'inspector')
  ),
  assigned_to uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('urgent', 'high', 'medium', 'low')),
  due_date timestamptz NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  notes text NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  completed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_manual_tasks_assignee CHECK (assigned_role IS NOT NULL OR assigned_to IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_manual_tasks_status_due_date
  ON public.manual_tasks (status, due_date);

CREATE INDEX IF NOT EXISTS idx_manual_tasks_assigned_to
  ON public.manual_tasks (assigned_to);

CREATE INDEX IF NOT EXISTS idx_manual_tasks_assigned_role
  ON public.manual_tasks (assigned_role);

CREATE INDEX IF NOT EXISTS idx_manual_tasks_shipment_id
  ON public.manual_tasks (shipment_id);

CREATE INDEX IF NOT EXISTS idx_manual_tasks_created_at
  ON public.manual_tasks (created_at DESC);

ALTER TABLE public.manual_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "manual_tasks_select" ON public.manual_tasks;
CREATE POLICY "manual_tasks_select"
  ON public.manual_tasks
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_or_manager()
    OR assigned_to = auth.uid()
    OR (assigned_to IS NULL AND assigned_role = public.get_auth_user_role())
  );

DROP POLICY IF EXISTS "manual_tasks_insert_admin_manager" ON public.manual_tasks;
CREATE POLICY "manual_tasks_insert_admin_manager"
  ON public.manual_tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin_or_manager()
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "manual_tasks_update_authorized" ON public.manual_tasks;
CREATE POLICY "manual_tasks_update_authorized"
  ON public.manual_tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin_or_manager()
    OR assigned_to = auth.uid()
    OR (assigned_to IS NULL AND assigned_role = public.get_auth_user_role())
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR assigned_to = auth.uid()
    OR (assigned_to IS NULL AND assigned_role = public.get_auth_user_role())
  );

DROP POLICY IF EXISTS "manual_tasks_delete_admin" ON public.manual_tasks;
CREATE POLICY "manual_tasks_delete_admin"
  ON public.manual_tasks
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.manual_tasks TO authenticated;
