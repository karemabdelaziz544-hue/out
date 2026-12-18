-- ============================================================
-- Migration: 0037_duty_estimate_origin_country_code
-- Purpose:
--   1. Add nullable `origin_country_code` text column on
--      `public.shipment_duty_estimates` so origin stores both
--      Arabic country name and ISO 3166-1 alpha-2 code.
--   2. Update `public.save_shipment_duty_estimate(jsonb)` to persist
--      `origin_country_code`.
--   3. Enhance `public.search_tariff_lines(text, integer)` scoring with
--      `word_similarity` so short Arabic queries surface exact and
--      plural/singular tariff matches cleanly.
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0036).
-- ============================================================

BEGIN;

ALTER TABLE public.shipment_duty_estimates
  ADD COLUMN IF NOT EXISTS origin_country_code text NULL;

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
      word_similarity(p.q, tl.search_text),
      CASE
        WHEN p.q_digits <> '' AND replace(tl.code, '/', '') LIKE p.q_digits || '%' THEN 1.0::real
        WHEN p.q <> '' AND tl.code ILIKE p.q || '%' THEN 0.98::real
        WHEN p.q <> '' AND tl.search_text ILIKE '%' || p.q || '%' THEN 0.85::real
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
      OR word_similarity(p.q, tl.search_text) >= 0.35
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
    origin_country_code,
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
    NULLIF(trim(COALESCE(p_payload->>'origin_country', '')), ''),
    NULLIF(upper(trim(COALESCE(p_payload->>'origin_country_code', ''))), ''),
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
