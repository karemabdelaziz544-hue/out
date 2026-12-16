-- =============================================================================
-- Migration 0031: Team Activity Logs, Strict Staff Assignment & Data-Entry Access
-- =============================================================================
-- 1. Creates `public.team_activity_logs` for admin team management audit trail
--    (`member_created`, `role_changed`, `member_activated`, `member_disabled`).
-- 2. Tightens `is_staff_assigned_to_shipment` and `customs_stages_update_assigned_staff`
--    so `scout` and `inspector` see/update ONLY shipments explicitly assigned
--    to them (`assigned_to = auth.uid()`), while `data_entry` keeps operational
--    access and all Migration 0020 manager read-only policies stay intact.
-- 3. Allows `data_entry` to read `role = 'customer'` profiles for /customers.
-- =============================================================================

-- ─── 1. public.team_activity_logs ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.team_activity_logs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_user_id  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action          text NOT NULL CHECK (
                    action IN (
                      'member_created',
                      'role_changed',
                      'member_activated',
                      'member_disabled'
                    )
                  ),
  details         jsonb NOT NULL DEFAULT '{}'::jsonb,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_activity_logs_created_at_idx
  ON public.team_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS team_activity_logs_target_user_idx
  ON public.team_activity_logs (target_user_id, created_at DESC);

ALTER TABLE public.team_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_activity_logs_select_admin_manager" ON public.team_activity_logs;
CREATE POLICY "team_activity_logs_select_admin_manager"
  ON public.team_activity_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS "team_activity_logs_insert_admin" ON public.team_activity_logs;
CREATE POLICY "team_activity_logs_insert_admin"
  ON public.team_activity_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- ─── 2. Strict Staff Assignment Check (Scout & Inspector require explicit ID) ─

CREATE OR REPLACE FUNCTION public.is_staff_assigned_to_shipment(p_shipment_id uuid)
RETURNS boolean AS $$
  SELECT CASE
    WHEN public.get_auth_user_role() = 'data_entry' THEN true
    WHEN public.get_auth_user_role() IN ('scout', 'inspector') THEN EXISTS (
      SELECT 1
      FROM public.shipment_customs_stages scs
      WHERE scs.shipment_id = p_shipment_id
        AND scs.assigned_to = auth.uid()
    )
    ELSE false
  END;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

DROP POLICY IF EXISTS "customs_stages_update_assigned_staff" ON public.shipment_customs_stages;
CREATE POLICY "customs_stages_update_assigned_staff"
  ON public.shipment_customs_stages
  FOR UPDATE
  TO authenticated
  USING (
    (
      public.get_auth_user_role() = 'data_entry'
      AND expected_role = 'data_entry'
      AND (assigned_to IS NULL OR assigned_to = auth.uid())
    )
    OR (
      public.get_auth_user_role() IN ('scout', 'inspector')
      AND expected_role = (public.get_auth_user_role())::text
      AND assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    (
      public.get_auth_user_role() = 'data_entry'
      AND expected_role = 'data_entry'
      AND (assigned_to IS NULL OR assigned_to = auth.uid())
    )
    OR (
      public.get_auth_user_role() IN ('scout', 'inspector')
      AND expected_role = (public.get_auth_user_role())::text
      AND assigned_to = auth.uid()
    )
  );

-- ─── 3. Allow data_entry to read customer profiles (/customers) ───────────────

DROP POLICY IF EXISTS "profiles_select_customers_data_entry" ON public.profiles;
CREATE POLICY "profiles_select_customers_data_entry"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.get_auth_user_role() = 'data_entry'
    AND role = 'customer'
  );
