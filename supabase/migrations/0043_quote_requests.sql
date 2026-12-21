-- =============================================================================
-- Migration 0043: Public Quote Request Leads (`public.quote_requests`)
-- =============================================================================
-- Purpose:
--   Persist public `/quote` requests as leads visible to admin, manager, and
--   data_entry inside the dashboard. Public submissions write server-side via
--   service role after strict validation; manager remains strictly read-only.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.quote_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  shipment_direction text NOT NULL CHECK (shipment_direction IN ('import', 'export')),
  origin_country text NOT NULL CHECK (char_length(trim(origin_country)) >= 2 AND char_length(origin_country) <= 120),
  destination_port text NOT NULL CHECK (char_length(trim(destination_port)) >= 2 AND char_length(destination_port) <= 120),
  goods_type text NOT NULL CHECK (char_length(trim(goods_type)) >= 2 AND char_length(goods_type) <= 120),
  approx_weight_kg numeric(12,2) NULL CHECK (approx_weight_kg IS NULL OR approx_weight_kg > 0),
  packages_count integer NULL CHECK (packages_count IS NULL OR packages_count > 0),
  goods_description text NULL,
  customer_name text NOT NULL CHECK (char_length(trim(customer_name)) >= 2 AND char_length(customer_name) <= 120),
  customer_phone text NOT NULL CHECK (char_length(trim(customer_phone)) >= 8 AND char_length(customer_phone) <= 32),
  customer_email text NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'quoted', 'converted', 'archived')),
  notified_admins_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quote_requests_created_at
  ON public.quote_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quote_requests_status
  ON public.quote_requests (status);

ALTER TABLE public.quote_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quote_requests_select_staff" ON public.quote_requests;
CREATE POLICY "quote_requests_select_staff"
  ON public.quote_requests
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_or_manager()
    OR public.get_auth_user_role() = 'data_entry'
  );

DROP POLICY IF EXISTS "quote_requests_update_staff" ON public.quote_requests;
CREATE POLICY "quote_requests_update_staff"
  ON public.quote_requests
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR public.get_auth_user_role() = 'data_entry'
  )
  WITH CHECK (
    public.is_admin()
    OR public.get_auth_user_role() = 'data_entry'
  );

DROP POLICY IF EXISTS "quote_requests_delete_admin" ON public.quote_requests;
CREATE POLICY "quote_requests_delete_admin"
  ON public.quote_requests
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

GRANT SELECT, UPDATE, DELETE ON public.quote_requests TO authenticated;
