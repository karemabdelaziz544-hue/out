-- ============================================================
-- Migration: 0036_tariff_and_duty_estimates
-- Purpose:
--   1. Add tariff reference tables:
--      - public.tariff_imports (imported tariff snapshots from customs.gov.eg)
--      - public.tariff_lines (HS lines with pg_trgm search index and rates)
--   2. Add public.shipment_duty_estimates (deterministic duty/tax estimates
--      with single is_current invariant per shipment via superseded_by chain).
--   3. Configure strict RLS policies and atomic RPCs:
--      - public.search_tariff_lines(text, integer)
--      - public.save_shipment_duty_estimate(jsonb)
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0035).
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ─── 1. Staff Role Helpers ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'manager', 'data_entry', 'scout', 'inspector')
      AND is_active = true
      AND COALESCE(provisioning_status, 'active') = 'active'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_writable_staff()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'data_entry')
      AND is_active = true
      AND COALESCE(provisioning_status, 'active') = 'active'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ─── 2. Tariff Imports Table ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.tariff_imports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL DEFAULT 'customs.gov.eg',
  source_url    text NULL,
  lines_count   integer NOT NULL DEFAULT 0 CHECK (lines_count >= 0),
  imported_by   uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  imported_at   timestamptz NOT NULL DEFAULT now(),
  notes         text NULL,
  file_checksum text NULL,
  is_active     boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS tariff_imports_single_active_idx
  ON public.tariff_imports (is_active)
  WHERE is_active = true;

-- ─── 3. Tariff Lines Table ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.tariff_lines (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id             uuid NOT NULL REFERENCES public.tariff_imports(id) ON DELETE CASCADE,
  code                  text NOT NULL CHECK (code ~ '^\d{2}/\d{2}/\d{2}/\d{2}/\d{2}$'),
  chapter               text NOT NULL,
  description_ar        text NOT NULL,
  duty_rate_text        text NOT NULL DEFAULT '',
  duty_rate_pct         numeric NULL,
  duty_rate_type        text NOT NULL CHECK (duty_rate_type IN ('ad_valorem', 'specific', 'discount', 'none')),
  specific_unit_text    text NULL,
  vat_rate_text         text NULL,
  vat_rate_pct          numeric NULL,
  schedule_tax_rate_text text NULL,
  schedule_tax_note     text NULL,
  chamber_fee_text      text NULL,
  health_insurance_text text NULL,
  agreements            jsonb NOT NULL DEFAULT '[]'::jsonb,
  instructions          jsonb NOT NULL DEFAULT '[]'::jsonb,
  search_text           text NOT NULL,
  source_url            text NULL,
  updated_at            timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT tariff_lines_import_code_unique UNIQUE (import_id, code)
);

CREATE INDEX IF NOT EXISTS tariff_lines_search_trgm_idx
  ON public.tariff_lines USING gin (search_text gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tariff_lines_code_idx
  ON public.tariff_lines (code);

CREATE INDEX IF NOT EXISTS tariff_lines_chapter_idx
  ON public.tariff_lines (chapter);

CREATE INDEX IF NOT EXISTS tariff_lines_import_id_idx
  ON public.tariff_lines (import_id);

-- ─── 4. Shipment Duty Estimates Table ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.shipment_duty_estimates (
  id                              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id                     uuid NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  company_id                      uuid NULL REFERENCES public.companies(id) ON DELETE SET NULL,
  created_by                      uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  hs_code                         text NULL,
  hs_description_ar               text NULL,
  tariff_line_id                  uuid NULL REFERENCES public.tariff_lines(id) ON DELETE SET NULL,
  tariff_import_id                uuid NULL REFERENCES public.tariff_imports(id) ON DELETE SET NULL,
  classification_status           text NOT NULL DEFAULT 'confirmed'
                                  CHECK (classification_status IN ('confirmed', 'pending_review')),
  goods_value                     numeric(14,2) NOT NULL CHECK (goods_value >= 0),
  goods_currency                  text NOT NULL DEFAULT 'EGP',
  fx_rate                         numeric(14,6) NOT NULL DEFAULT 1 CHECK (fx_rate > 0),
  fx_rate_date                    date NOT NULL DEFAULT CURRENT_DATE,
  freight_amount                  numeric(14,2) NULL,
  insurance_amount                numeric(14,2) NULL,
  cif_egp                         numeric(14,2) NOT NULL CHECK (cif_egp >= 0),
  net_weight_kg                   numeric(14,3) NULL,
  duty_rate_text                  text NULL,
  duty_amount                     numeric(14,2) NOT NULL DEFAULT 0,
  schedule_tax_rate_text          text NULL,
  schedule_tax_amount             numeric(14,2) NOT NULL DEFAULT 0,
  vat_rate_pct                    numeric(5,2) NOT NULL DEFAULT 14,
  vat_amount                      numeric(14,2) NOT NULL DEFAULT 0,
  chamber_fee_amount              numeric(14,2) NOT NULL DEFAULT 0,
  health_insurance_amount         numeric(14,2) NOT NULL DEFAULT 0,
  withholding_1pct_amount         numeric(14,2) NOT NULL DEFAULT 0,
  service_fees_min                numeric(14,2) NOT NULL DEFAULT 250,
  service_fees_max                numeric(14,2) NOT NULL DEFAULT 10000,
  total_estimated_cash_at_release numeric(14,2) NOT NULL DEFAULT 0,
  total_estimated_cost            numeric(14,2) NOT NULL DEFAULT 0,
  origin_country                  text NULL,
  notes                           text NULL,
  is_current                      boolean NOT NULL DEFAULT true,
  superseded_by                   uuid NULL REFERENCES public.shipment_duty_estimates(id) ON DELETE SET NULL,
  created_at                      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shipment_duty_estimates_shipment_created_idx
  ON public.shipment_duty_estimates (shipment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS shipment_duty_estimates_company_idx
  ON public.shipment_duty_estimates (company_id);

CREATE UNIQUE INDEX IF NOT EXISTS shipment_duty_estimates_one_current_idx
  ON public.shipment_duty_estimates (shipment_id)
  WHERE shipment_id IS NOT NULL AND is_current = true;

-- ─── 5. Row Level Security ────────────────────────────────────────────────────

ALTER TABLE public.tariff_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tariff_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_duty_estimates ENABLE ROW LEVEL SECURITY;

-- tariff_imports: read-only for authenticated, writable by service role only
DROP POLICY IF EXISTS "tariff_imports_select_authenticated" ON public.tariff_imports;
CREATE POLICY "tariff_imports_select_authenticated"
  ON public.tariff_imports
  FOR SELECT
  TO authenticated
  USING (true);

-- tariff_lines: read-only for authenticated, writable by service role only
DROP POLICY IF EXISTS "tariff_lines_select_authenticated" ON public.tariff_lines;
CREATE POLICY "tariff_lines_select_authenticated"
  ON public.tariff_lines
  FOR SELECT
  TO authenticated
  USING (true);

-- shipment_duty_estimates:
-- Staff read all estimates
DROP POLICY IF EXISTS "shipment_duty_estimates_select_staff" ON public.shipment_duty_estimates;
CREATE POLICY "shipment_duty_estimates_select_staff"
  ON public.shipment_duty_estimates
  FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

-- Customer reads only estimates for shipments belonging to their own company
DROP POLICY IF EXISTS "shipment_duty_estimates_select_customer" ON public.shipment_duty_estimates;
CREATE POLICY "shipment_duty_estimates_select_customer"
  ON public.shipment_duty_estimates
  FOR SELECT
  TO authenticated
  USING (
    shipment_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shipments s
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE s.id = shipment_duty_estimates.shipment_id
        AND p.role = 'customer'
        AND p.is_active = true
        AND COALESCE(p.provisioning_status, 'active') = 'active'
        AND p.company_id IS NOT NULL
        AND s.company_id = p.company_id
    )
  );

-- Customer may insert only for their own company and only with shipment_id set
DROP POLICY IF EXISTS "shipment_duty_estimates_insert_customer" ON public.shipment_duty_estimates;
CREATE POLICY "shipment_duty_estimates_insert_customer"
  ON public.shipment_duty_estimates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    shipment_id IS NOT NULL
    AND company_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shipments s
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE s.id = shipment_duty_estimates.shipment_id
        AND p.role = 'customer'
        AND p.is_active = true
        AND COALESCE(p.provisioning_status, 'active') = 'active'
        AND p.company_id IS NOT NULL
        AND s.company_id = p.company_id
        AND shipment_duty_estimates.company_id = p.company_id
    )
  );

-- Writable staff (admin / data_entry) can insert and update estimates
DROP POLICY IF EXISTS "shipment_duty_estimates_insert_staff" ON public.shipment_duty_estimates;
CREATE POLICY "shipment_duty_estimates_insert_staff"
  ON public.shipment_duty_estimates
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_writable_staff());

DROP POLICY IF EXISTS "shipment_duty_estimates_update_staff" ON public.shipment_duty_estimates;
CREATE POLICY "shipment_duty_estimates_update_staff"
  ON public.shipment_duty_estimates
  FOR UPDATE
  TO authenticated
  USING (public.is_writable_staff())
  WITH CHECK (public.is_writable_staff());

-- ─── 6. RPC: Trigram Search over Active Tariff Lines ──────────────────────────

CREATE OR REPLACE FUNCTION public.search_tariff_lines(
  p_query text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid,
  import_id uuid,
  code text,
  chapter text,
  description_ar text,
  duty_rate_text text,
  duty_rate_pct numeric,
  duty_rate_type text,
  specific_unit_text text,
  vat_rate_text text,
  vat_rate_pct numeric,
  schedule_tax_rate_text text,
  schedule_tax_note text,
  chamber_fee_text text,
  health_insurance_text text,
  similarity_score real
)
LANGUAGE sql
STABLE
SET search_path = public, extensions, pg_temp
AS $$
  WITH active_imp AS (
    SELECT ti.id
    FROM public.tariff_imports ti
    WHERE ti.is_active = true
    ORDER BY ti.imported_at DESC
    LIMIT 1
  ),
  params AS (
    SELECT
      GREATEST(1, LEAST(COALESCE(p_limit, 20), 50)) AS lim,
      trim(COALESCE(p_query, '')) AS q,
      regexp_replace(trim(COALESCE(p_query, '')), '[^0-9]', '', 'g') AS q_digits
  )
  SELECT
    tl.id,
    tl.import_id,
    tl.code,
    tl.chapter,
    tl.description_ar,
    tl.duty_rate_text,
    tl.duty_rate_pct,
    tl.duty_rate_type,
    tl.specific_unit_text,
    tl.vat_rate_text,
    tl.vat_rate_pct,
    tl.schedule_tax_rate_text,
    tl.schedule_tax_note,
    tl.chamber_fee_text,
    tl.health_insurance_text,
    GREATEST(
      similarity(tl.search_text, p.q),
      CASE
        WHEN p.q_digits <> '' AND replace(tl.code, '/', '') LIKE p.q_digits || '%' THEN 1.0::real
        WHEN p.q <> '' AND tl.code ILIKE p.q || '%' THEN 0.98::real
        WHEN p.q <> '' AND tl.search_text ILIKE '%' || p.q || '%' THEN 0.75::real
        ELSE 0.0::real
      END
    ) AS similarity_score
  FROM public.tariff_lines tl
  CROSS JOIN active_imp ai
  CROSS JOIN params p
  WHERE tl.import_id = ai.id
    AND (
      p.q = ''
      OR tl.search_text % p.q
      OR tl.search_text ILIKE '%' || p.q || '%'
      OR tl.code ILIKE p.q || '%'
      OR (p.q_digits <> '' AND replace(tl.code, '/', '') LIKE p.q_digits || '%')
    )
  ORDER BY
    similarity_score DESC,
    tl.code ASC
  LIMIT (SELECT lim FROM params);
$$;

REVOKE ALL ON FUNCTION public.search_tariff_lines(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_tariff_lines(text, integer) TO authenticated, service_role;

-- ─── 7. RPC: Atomic Save & Supersede Shipment Duty Estimate ───────────────────

CREATE OR REPLACE FUNCTION public.save_shipment_duty_estimate(p_payload jsonb)
RETURNS public.shipment_duty_estimates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid uuid := auth.uid();
  v_role text := COALESCE(auth.role(), '');
  v_is_service boolean := (v_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin'));
  v_is_staff boolean := false;
  v_customer_company_id uuid := NULL;
  v_shipment_id uuid := NULLIF(trim(COALESCE(p_payload->>'shipment_id', '')), '')::uuid;
  v_company_id uuid := NULLIF(trim(COALESCE(p_payload->>'company_id', '')), '')::uuid;
  v_created_by uuid := NULLIF(trim(COALESCE(p_payload->>'created_by', '')), '')::uuid;
  v_ship_company_id uuid := NULL;
  v_new_id uuid := gen_random_uuid();
  v_inserted public.shipment_duty_estimates;
BEGIN
  IF NOT v_is_service THEN
    IF v_auth_uid IS NULL THEN
      RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.';
    END IF;

    v_is_staff := public.is_writable_staff();
    IF NOT v_is_staff THEN
      SELECT p.company_id
      INTO v_customer_company_id
      FROM public.profiles p
      WHERE p.id = v_auth_uid
        AND p.role = 'customer'
        AND p.is_active = true
        AND COALESCE(p.provisioning_status, 'active') = 'active';

      IF v_customer_company_id IS NULL OR v_shipment_id IS NULL THEN
        RAISE EXCEPTION 'غير مصرح بحفظ تقدير الرسوم لهذه الشحنة.';
      END IF;
    END IF;
    v_created_by := v_auth_uid;
  END IF;

  IF v_shipment_id IS NOT NULL THEN
    SELECT s.company_id
    INTO v_ship_company_id
    FROM public.shipments s
    WHERE s.id = v_shipment_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'الشحنة غير موجودة.';
    END IF;

    IF v_company_id IS NULL THEN
      v_company_id := v_ship_company_id;
    END IF;

    IF NOT v_is_service AND NOT v_is_staff THEN
      IF v_ship_company_id IS DISTINCT FROM v_customer_company_id
         OR v_company_id IS DISTINCT FROM v_customer_company_id THEN
        RAISE EXCEPTION 'غير مصرح بحفظ تقدير الرسوم لشحنة شركة أخرى.';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.shipment_duty_estimates (
    id,
    shipment_id,
    company_id,
    created_by,
    hs_code,
    hs_description_ar,
    tariff_line_id,
    tariff_import_id,
    classification_status,
    goods_value,
    goods_currency,
    fx_rate,
    fx_rate_date,
    freight_amount,
    insurance_amount,
    cif_egp,
    net_weight_kg,
    duty_rate_text,
    duty_amount,
    schedule_tax_rate_text,
    schedule_tax_amount,
    vat_rate_pct,
    vat_amount,
    chamber_fee_amount,
    health_insurance_amount,
    withholding_1pct_amount,
    service_fees_min,
    service_fees_max,
    total_estimated_cash_at_release,
    total_estimated_cost,
    origin_country,
    notes,
    is_current,
    superseded_by
  )
  VALUES (
    v_new_id,
    v_shipment_id,
    v_company_id,
    v_created_by,
    NULLIF(p_payload->>'hs_code', ''),
    NULLIF(p_payload->>'hs_description_ar', ''),
    NULLIF(trim(COALESCE(p_payload->>'tariff_line_id', '')), '')::uuid,
    NULLIF(trim(COALESCE(p_payload->>'tariff_import_id', '')), '')::uuid,
    COALESCE(NULLIF(p_payload->>'classification_status', ''), 'confirmed'),
    (p_payload->>'goods_value')::numeric(14,2),
    COALESCE(NULLIF(p_payload->>'goods_currency', ''), 'EGP'),
    COALESCE((p_payload->>'fx_rate')::numeric(14,6), 1),
    COALESCE(NULLIF(p_payload->>'fx_rate_date', '')::date, CURRENT_DATE),
    NULLIF(p_payload->>'freight_amount', '')::numeric(14,2),
    NULLIF(p_payload->>'insurance_amount', '')::numeric(14,2),
    (p_payload->>'cif_egp')::numeric(14,2),
    NULLIF(p_payload->>'net_weight_kg', '')::numeric(14,3),
    NULLIF(p_payload->>'duty_rate_text', ''),
    COALESCE((p_payload->>'duty_amount')::numeric(14,2), 0),
    NULLIF(p_payload->>'schedule_tax_rate_text', ''),
    COALESCE((p_payload->>'schedule_tax_amount')::numeric(14,2), 0),
    COALESCE((p_payload->>'vat_rate_pct')::numeric(5,2), 14),
    COALESCE((p_payload->>'vat_amount')::numeric(14,2), 0),
    COALESCE((p_payload->>'chamber_fee_amount')::numeric(14,2), 0),
    COALESCE((p_payload->>'health_insurance_amount')::numeric(14,2), 0),
    COALESCE((p_payload->>'withholding_1pct_amount')::numeric(14,2), 0),
    COALESCE((p_payload->>'service_fees_min')::numeric(14,2), 250),
    COALESCE((p_payload->>'service_fees_max')::numeric(14,2), 10000),
    COALESCE((p_payload->>'total_estimated_cash_at_release')::numeric(14,2), 0),
    COALESCE((p_payload->>'total_estimated_cost')::numeric(14,2), 0),
    NULLIF(p_payload->>'origin_country', ''),
    NULLIF(p_payload->>'notes', ''),
    false,
    NULL
  );

  IF v_shipment_id IS NOT NULL THEN
    UPDATE public.shipment_duty_estimates
    SET is_current = false,
        superseded_by = v_new_id
    WHERE shipment_id = v_shipment_id
      AND is_current = true
      AND id <> v_new_id;
  END IF;

  UPDATE public.shipment_duty_estimates
  SET is_current = true
  WHERE id = v_new_id
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.save_shipment_duty_estimate(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_shipment_duty_estimate(jsonb) TO authenticated, service_role;

COMMIT;
