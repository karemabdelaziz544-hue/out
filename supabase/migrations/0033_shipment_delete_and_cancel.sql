-- ============================================================
-- Migration: 0033_shipment_delete_and_cancel
-- Purpose:
--   1. Expand shipments_status_check to allow 'cancelled'.
--   2. Add cancellation audit columns on public.shipments
--      (cancelled_at, cancelled_by, cancellation_reason).
--   3. Create public.shipment_deletions audit table for permanent
--      admin deletion of clean draft shipments with zero activity.
--   4. Update public.get_reports_dashboard RPC to exclude
--      cancelled shipments from all report aggregations.
-- Safety:
--   - Additive only; never modifies already-applied migrations (0001-0032).
-- ============================================================

BEGIN;

-- ─── 1. Expand shipments.status CHECK Constraint ───────────────────────────────

ALTER TABLE public.shipments DROP CONSTRAINT IF EXISTS shipments_status_check;

ALTER TABLE public.shipments ADD CONSTRAINT shipments_status_check
  CHECK (status IN (
    'draft',
    'submitted',
    'awaiting_pricing',
    'price_proposed',
    'negotiation',
    'price_agreed',
    'awaiting_invoice_review',
    'invoice_revision_required',
    'invoice_approved',
    'acid_processing',
    'acid_issued',
    'awaiting_shipment_documents',
    'documents_completed',
    'ready_for_external_stage',
    'customs_in_progress',
    'customs_cleared',
    'delivered',
    'cancelled'
  ));

-- ─── 2. Cancellation Metadata Columns on public.shipments ─────────────────────

ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancellation_reason text NULL;

CREATE INDEX IF NOT EXISTS shipments_cancelled_at_idx
  ON public.shipments (cancelled_at DESC)
  WHERE cancelled_at IS NOT NULL;

-- ─── 3. Audit Table for Permanent Admin Shipment Deletions ────────────────────

CREATE TABLE IF NOT EXISTS public.shipment_deletions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  uuid NOT NULL,
  reference    text NOT NULL,
  company_id   uuid NULL REFERENCES public.companies(id) ON DELETE SET NULL,
  customer_id  uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_by   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason       text NOT NULL CHECK (char_length(btrim(reason)) >= 3),
  deleted_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shipment_deletions_deleted_at_idx
  ON public.shipment_deletions (deleted_at DESC);

CREATE INDEX IF NOT EXISTS shipment_deletions_reference_idx
  ON public.shipment_deletions (reference);

CREATE INDEX IF NOT EXISTS shipment_deletions_deleted_by_idx
  ON public.shipment_deletions (deleted_by);

ALTER TABLE public.shipment_deletions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shipment_deletions_select_admin_or_manager" ON public.shipment_deletions;
CREATE POLICY "shipment_deletions_select_admin_or_manager"
  ON public.shipment_deletions
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS "shipment_deletions_insert_admin" ON public.shipment_deletions;
CREATE POLICY "shipment_deletions_insert_admin"
  ON public.shipment_deletions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

COMMENT ON TABLE public.shipment_deletions IS
  'Immutable audit log of permanently deleted zero-activity draft shipments.';

-- ─── 4. Reports RPC: Exclude Cancelled Shipments ──────────────────────────────

CREATE OR REPLACE FUNCTION public.get_reports_dashboard(
  p_start_date date,
  p_end_date date,
  p_stalled_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start_date date;
  v_end_date date;
  v_start_ts timestamptz;
  v_end_exclusive_ts timestamptz;
  v_stalled_days integer := GREATEST(1, COALESCE(p_stalled_days, 7));
  v_now timestamptz := now();
  v_result jsonb;
BEGIN
  -- 1. Authorization guard: admin or manager only (allow SQL / service_role session when auth.uid() IS NULL)
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_manager() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_REPORTS_ACCESS: غير مصرح لك بالوصول إلى التقارير والإحصائيات.';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'INVALID_REPORT_RANGE: يجب تحديد تاريخ البداية وتاريخ النهاية للتقرير.';
  END IF;

  IF p_start_date <= p_end_date THEN
    v_start_date := p_start_date;
    v_end_date := p_end_date;
  ELSE
    v_start_date := p_end_date;
    v_end_date := p_start_date;
  END IF;

  -- Interpret calendar boundaries in Africa/Cairo timezone consistently with UI dates
  v_start_ts := (v_start_date::timestamp AT TIME ZONE 'Africa/Cairo');
  v_end_exclusive_ts := ((v_end_date + 1)::timestamp AT TIME ZONE 'Africa/Cairo');

  WITH
  -- Canonical 10-stage order definition matching AUTHORITATIVE_STAGES_CONFIG
  canonical_stages(stage_order, stage_key) AS (
    VALUES
      (1,  '01_intake'),
      (2,  '02_pricing'),
      (3,  '03_invoice_nafeza'),
      (4,  '04_documents'),
      (5,  '05_scouting'),
      (6,  '06_inspection'),
      (7,  '07_data_entry'),
      (8,  '08_valuation'),
      (9,  '09_settlement'),
      (10, '10_clearance_release')
  ),

  -- Non-cancelled shipments created within [v_start_ts, v_end_exclusive_ts)
  range_shipments AS MATERIALIZED (
    SELECT
      s.id,
      s.reference_number,
      s.status,
      s.company_id,
      s.customer_id,
      s.goods_category,
      s.port_of_arrival,
      s.classification_reviewed_at,
      s.created_at,
      s.updated_at,
      c.name AS company_name,
      p.full_name AS customer_name,
      sp.id AS pricing_id,
      sp.status AS pricing_status,
      sp.approval_type AS pricing_approval_type,
      sp.final_price AS pricing_final_price,
      sp.customer_approved_at AS pricing_customer_approved_at,
      sa.status AS acid_status,
      sa.acid_number AS acid_number
    FROM public.shipments s
    LEFT JOIN public.companies c ON c.id = s.company_id
    LEFT JOIN public.profiles p ON p.id = s.customer_id
    LEFT JOIN public.shipment_pricing sp ON sp.shipment_id = s.id
    LEFT JOIN public.shipment_acids sa ON sa.shipment_id = s.id
    WHERE s.created_at >= v_start_ts
      AND s.created_at < v_end_exclusive_ts
      AND s.status <> 'cancelled'
  ),

  -- Customs stages pivoted per shipment in range
  stage_flags AS (
    SELECT
      rs.id AS shipment_id,
      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_1_intake') AS st1_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_1_intake') AS st1_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_2_pricing') AS st2_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_2_pricing') AS st2_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_3_nafeza_acid') AS st3_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_3_nafeza_acid') AS st3_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_4_form_46') AS st4_status,
      MAX(scs.reference_number) FILTER (WHERE scs.stage_key = 'stage_4_form_46') AS st4_ref,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_4_form_46') AS st4_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_5_scouting') AS st5_status,
      BOOL_OR(scs.is_applicable) FILTER (WHERE scs.stage_key = 'stage_5_scouting') AS st5_is_applicable,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_5_scouting') AS st5_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_6_inspection') AS st6_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_6_inspection') AS st6_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_4_type_procedures') AS st_type_status,
      BOOL_OR(scs.is_applicable) FILTER (WHERE scs.stage_key = 'stage_4_type_procedures') AS st_type_is_applicable,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_7_data_entry') AS st7_status,
      MAX(scs.reference_number) FILTER (WHERE scs.stage_key = 'stage_7_data_entry') AS st7_ref,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_7_data_entry') AS st7_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_8_valuation') AS st8_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_8_valuation') AS st8_completed_at,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_9_fees_payments') AS st9_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_9_fees_payments') AS st9_completed_at,
      BOOL_OR(COALESCE(scs.stage_data ->> 'legacy_financial_resolution', '') = 'exempt_terminal_shipment')
        FILTER (WHERE scs.stage_key = 'stage_9_fees_payments') AS st9_legacy_exempt,

      MAX(scs.status) FILTER (WHERE scs.stage_key = 'stage_10_clearance_release') AS st10_status,
      MAX(scs.completed_at) FILTER (WHERE scs.stage_key = 'stage_10_clearance_release') AS st10_completed_at
    FROM range_shipments rs
    LEFT JOIN public.shipment_customs_stages scs ON scs.shipment_id = rs.id
    GROUP BY rs.id
  ),

  -- History & Document flags per shipment in range
  doc_hist_flags AS (
    SELECT
      rs.id AS shipment_id,
      EXISTS (
        SELECT 1 FROM public.shipment_pricing_history sph
        WHERE sph.shipment_id = rs.id AND sph.action = 'customer_approved'
      ) OR EXISTS (
        SELECT 1 FROM public.shipment_stage_history ssh
        WHERE ssh.shipment_id = rs.id AND ssh.action = 'customer_approved'
      ) AS has_prior_price_approval,
      (
        SELECT sir.action
        FROM public.shipment_invoice_reviews sir
        WHERE sir.shipment_id = rs.id
        ORDER BY sir.performed_at DESC
        LIMIT 1
      ) AS latest_invoice_review_action,
      EXISTS (
        SELECT 1 FROM public.documents d
        WHERE d.shipment_id = rs.id
          AND d.status = 'approved'
          AND d.document_type IN ('commercial_invoice', 'proforma_invoice', 'invoice', 'فاتورة مبدئية', 'الفاتورة التجارية')
      ) AS has_approved_prelim_invoice,
      (
        SELECT COUNT(DISTINCT d.document_type)
        FROM public.documents d
        WHERE d.shipment_id = rs.id
          AND d.status = 'approved'
          AND d.document_type IN ('commercial_invoice', 'packing_list', 'bill_of_lading', 'certificate_of_origin')
      )::integer AS approved_final_docs_count,
      EXISTS (
        SELECT 1 FROM public.shipment_regulatory_procedures srp
        WHERE srp.shipment_id = rs.id
      ) AS has_reg_procedures,
      (
        SELECT MAX(ssh.performed_at)
        FROM public.shipment_stage_history ssh
        WHERE ssh.shipment_id = rs.id
          AND ssh.action IN ('delivered_to_customer', 'customs_cleared')
      ) AS terminal_history_at,
      (
        SELECT MAX(ssh.performed_at)
        FROM public.shipment_stage_history ssh
        WHERE ssh.shipment_id = rs.id
      ) AS latest_stage_history_at
    FROM range_shipments rs
  ),

  -- Authoritative Migration 0019 financial ledger metrics per shipment in range
  financial_per_shipment AS (
    SELECT
      rs.id AS shipment_id,
      CASE
        WHEN rs.pricing_status = 'customer_approved'
             AND rs.pricing_approval_type = 'final_fixed'
             AND rs.pricing_final_price IS NOT NULL
             AND rs.pricing_final_price > 0
          THEN ROUND(rs.pricing_final_price::numeric, 2)
        ELSE 0.00::numeric(14,2)
      END AS confirmed_out_service_fee,
      (
        rs.pricing_status = 'customer_approved'
        AND rs.pricing_approval_type = 'estimated_range'
      ) AS is_estimated_only,
      COALESCE((
        SELECT SUM(o.assessed_amount)::numeric(14,2)
        FROM public.shipment_customs_obligations o
        WHERE o.shipment_id = rs.id AND o.status <> 'cancelled'
      ), 0.00::numeric(14,2)) AS assessed_customs_obligation,
      COALESCE(SUM(t.direction * t.amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'out_disbursement'
          AND t.entry_type = 'customs_duties'
      ), 0.00)::numeric(14,2) AS out_customs_disbursements,
      COALESCE(SUM(t.direction * t.amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'out_disbursement'
          AND t.is_billable_to_customer = true
      ), 0.00)::numeric(14,2) AS billable_out_disbursements,
      COALESCE(SUM(t.direction * t.allocated_customs_amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'customer_direct_customs_payment'
      ), 0.00)::numeric(14,2) AS verified_direct_customs_payments,
      COALESCE(SUM(t.amount) FILTER (
        WHERE t.entry_status = 'pending_verification'
          AND t.entry_category = 'customer_direct_customs_payment'
          AND t.direction = 1
      ), 0.00)::numeric(14,2) AS pending_direct_customs_payments,
      COALESCE(SUM(t.direction * t.amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'customer_charge'
      ), 0.00)::numeric(14,2) AS other_approved_customer_charges,
      COALESCE(SUM(t.direction * t.amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'credit_adjustment'
      ), 0.00)::numeric(14,2) AS approved_credits,
      COALESCE(SUM(t.direction * t.amount) FILTER (
        WHERE t.entry_status = 'posted'
          AND t.entry_category = 'customer_payment_to_out'
      ), 0.00)::numeric(14,2) AS total_received_by_out
    FROM range_shipments rs
    LEFT JOIN public.shipment_financial_transactions t ON t.shipment_id = rs.id
    GROUP BY
      rs.id,
      rs.pricing_status,
      rs.pricing_approval_type,
      rs.pricing_final_price
  ),

  financial_computed AS (
    SELECT
      fp.*,
      (fp.out_customs_disbursements + fp.verified_direct_customs_payments)::numeric(14,2) AS total_customs_covered,
      (
        fp.billable_out_disbursements
        + fp.confirmed_out_service_fee
        + fp.other_approved_customer_charges
        - fp.approved_credits
      )::numeric(14,2) AS total_customer_receivable_to_out,
      (
        (
          fp.billable_out_disbursements
          + fp.confirmed_out_service_fee
          + fp.other_approved_customer_charges
          - fp.approved_credits
        ) - fp.total_received_by_out
      )::numeric(14,2) AS outstanding_balance_to_out,
      (
        fp.confirmed_out_service_fee > 0
        AND fp.assessed_customs_obligation > 0.00
        AND (fp.out_customs_disbursements + fp.verified_direct_customs_payments) = fp.assessed_customs_obligation
        AND fp.pending_direct_customs_payments = 0.00
        AND (
          fp.billable_out_disbursements
          + fp.confirmed_out_service_fee
          + fp.other_approved_customer_charges
          - fp.approved_credits
        ) >= 0.00
        AND (
          (
            fp.billable_out_disbursements
            + fp.confirmed_out_service_fee
            + fp.other_approved_customer_charges
            - fp.approved_credits
          ) - fp.total_received_by_out
        ) = 0.00
      ) AS is_financial_settlement_complete
    FROM financial_per_shipment fp
  ),

  -- Raw stage completion booleans per shipment mirroring canonical-journey-adapter.ts
  raw_stage_eval AS MATERIALIZED (
    SELECT
      rs.*,
      sf.st1_status, sf.st1_completed_at,
      sf.st2_status, sf.st2_completed_at,
      sf.st3_status, sf.st3_completed_at,
      sf.st4_status, sf.st4_completed_at,
      sf.st5_status, sf.st5_is_applicable, sf.st5_completed_at,
      sf.st6_status, sf.st6_completed_at,
      sf.st7_status, sf.st7_completed_at,
      sf.st8_status, sf.st8_completed_at,
      sf.st9_status, sf.st9_completed_at,
      sf.st10_status, sf.st10_completed_at,
      dh.terminal_history_at,
      dh.latest_stage_history_at,
      fc.confirmed_out_service_fee,
      fc.is_estimated_only,
      fc.billable_out_disbursements,
      fc.other_approved_customer_charges,
      fc.approved_credits,
      fc.total_customer_receivable_to_out,
      fc.total_received_by_out,
      fc.outstanding_balance_to_out,
      (
        sf.st1_status = 'completed'
        OR (rs.classification_reviewed_at IS NOT NULL AND rs.status NOT IN ('draft', 'submitted'))
        OR (rs.goods_category IS NOT NULL AND rs.port_of_arrival IS NOT NULL AND rs.status NOT IN ('draft', 'submitted'))
      ) AS r1,
      (
        sf.st2_status = 'completed'
        OR dh.has_prior_price_approval
        OR (
          rs.pricing_id IS NOT NULL
          AND (rs.pricing_status = 'customer_approved' OR rs.pricing_customer_approved_at IS NOT NULL)
        )
        OR (rs.pricing_id IS NULL AND rs.status IN ('customs_cleared', 'delivered'))
      ) AS r2,
      (
        sf.st3_status = 'completed'
        OR (
          (
            dh.has_approved_prelim_invoice
            OR dh.latest_invoice_review_action = 'approved'
            OR rs.status IN (
              'invoice_approved', 'acid_processing', 'acid_issued',
              'awaiting_shipment_documents', 'documents_completed',
              'ready_for_external_stage', 'customs_in_progress',
              'customs_cleared', 'delivered'
            )
          )
          AND (
            (rs.acid_status = 'issued' AND rs.acid_number IS NOT NULL)
            OR rs.status IN (
              'acid_issued', 'awaiting_shipment_documents', 'documents_completed',
              'ready_for_external_stage', 'customs_in_progress',
              'customs_cleared', 'delivered'
            )
          )
        )
      ) AS r3,
      (
        sf.st4_status = 'completed'
        OR (
          dh.approved_final_docs_count >= 4
          AND (
            (sf.st4_status IN ('completed', 'skipped') AND NULLIF(btrim(COALESCE(sf.st4_ref, '')), '') IS NOT NULL)
            OR (sf.st7_status = 'completed' AND NULLIF(btrim(COALESCE(sf.st7_ref, '')), '') IS NOT NULL)
            OR rs.status IN ('customs_cleared', 'delivered')
          )
        )
      ) AS r4,
      (
        sf.st5_status IN ('completed', 'not_applicable')
        OR sf.st5_is_applicable = false
      ) AS r5,
      (
        sf.st6_status = 'completed'
        AND (
          NOT dh.has_reg_procedures
          OR COALESCE(sf.st_type_status, 'pending') IN ('completed', 'not_applicable')
        )
      ) AS r6,
      (sf.st7_status = 'completed' OR rs.status IN ('customs_cleared', 'delivered')) AS r7,
      (sf.st8_status = 'completed' OR rs.status IN ('customs_cleared', 'delivered')) AS r8,
      (
        COALESCE(sf.st9_legacy_exempt, false)
        OR (sf.st9_status = 'completed' AND fc.is_financial_settlement_complete)
      ) AS r9,
      (
        sf.st10_status = 'completed'
        OR (
          rs.status = 'delivered'
          AND (
            COALESCE(sf.st9_legacy_exempt, false)
            OR (sf.st9_status = 'completed' AND fc.is_financial_settlement_complete)
          )
        )
      ) AS r10
    FROM range_shipments rs
    JOIN stage_flags sf ON sf.shipment_id = rs.id
    JOIN doc_hist_flags dh ON dh.shipment_id = rs.id
    JOIN financial_computed fc ON fc.shipment_id = rs.id
  ),

  -- Flat sequential completion & current-stage resolution (no nested CTE inlining)
  stage_resolved AS MATERIALIZED (
    SELECT
      rse.*,
      (
        rse.r1
        AND (rse.r2 OR rse.st2_status = 'completed')
        AND (rse.r3 OR rse.st3_status = 'completed')
        AND (rse.r4 OR rse.st4_status = 'completed')
        AND (rse.r5 OR rse.st5_status IN ('completed', 'not_applicable') OR rse.st5_is_applicable = false)
        AND (rse.r6 OR rse.st6_status = 'completed')
        AND (rse.r7 OR rse.st7_status = 'completed')
        AND (rse.r8 OR rse.st8_status = 'completed')
        AND rse.r9
        AND (rse.r10 OR rse.st10_status = 'completed')
      ) AS is_completed,
      CASE
        WHEN NOT rse.r1 THEN '01_intake'
        WHEN NOT (rse.r2 OR rse.st2_status = 'completed') THEN '02_pricing'
        WHEN NOT (rse.r3 OR rse.st3_status = 'completed') THEN '03_invoice_nafeza'
        WHEN NOT (rse.r4 OR rse.st4_status = 'completed') THEN '04_documents'
        WHEN NOT (rse.r5 OR rse.st5_status IN ('completed', 'not_applicable') OR rse.st5_is_applicable = false) THEN '05_scouting'
        WHEN NOT (rse.r6 OR rse.st6_status = 'completed') THEN '06_inspection'
        WHEN NOT (rse.r7 OR rse.st7_status = 'completed') THEN '07_data_entry'
        WHEN NOT (rse.r8 OR rse.st8_status = 'completed') THEN '08_valuation'
        WHEN NOT rse.r9 THEN '09_settlement'
        ELSE '10_clearance_release'
      END AS current_stage_key
    FROM raw_stage_eval rse
  ),

  -- Compute stage entry timestamps and days in stage for each shipment
  shipment_metrics AS (
    SELECT
      sf.*,
      CASE
        WHEN sf.is_completed THEN COALESCE(sf.st10_completed_at, sf.terminal_history_at, sf.updated_at)
        ELSE NULL
      END AS shipment_completed_at,
      CASE
        WHEN sf.is_completed THEN NULL
        ELSE LEAST(
          v_now,
          COALESCE(
            (
              SELECT MIN(csh.performed_at)
              FROM public.shipment_customs_stage_history csh
              WHERE csh.shipment_id = sf.id
                AND csh.action = 'stage_activated'
                AND csh.stage_key = CASE sf.current_stage_key
                  WHEN '01_intake' THEN 'stage_1_intake'
                  WHEN '02_pricing' THEN 'stage_2_pricing'
                  WHEN '03_invoice_nafeza' THEN 'stage_3_nafeza_acid'
                  WHEN '04_documents' THEN 'stage_4_form_46'
                  WHEN '05_scouting' THEN 'stage_5_scouting'
                  WHEN '06_inspection' THEN 'stage_6_inspection'
                  WHEN '07_data_entry' THEN 'stage_7_data_entry'
                  WHEN '08_valuation' THEN 'stage_8_valuation'
                  WHEN '09_settlement' THEN 'stage_9_fees_payments'
                  WHEN '10_clearance_release' THEN 'stage_10_clearance_release'
                END
            ),
            CASE sf.current_stage_key
              WHEN '01_intake' THEN sf.created_at
              WHEN '02_pricing' THEN COALESCE(sf.st1_completed_at, sf.created_at)
              WHEN '03_invoice_nafeza' THEN COALESCE(sf.st2_completed_at, sf.pricing_customer_approved_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '04_documents' THEN COALESCE(sf.st3_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '05_scouting' THEN COALESCE(sf.st4_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '06_inspection' THEN COALESCE(sf.st5_completed_at, sf.st4_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '07_data_entry' THEN COALESCE(sf.st6_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '08_valuation' THEN COALESCE(sf.st7_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '09_settlement' THEN COALESCE(sf.st8_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
              WHEN '10_clearance_release' THEN COALESCE(sf.st9_completed_at, sf.latest_stage_history_at, sf.updated_at, sf.created_at)
            END,
            sf.updated_at,
            sf.created_at
          )
        )
      END AS stage_entered_at
    FROM stage_resolved sf
  ),

  shipment_with_delays AS MATERIALIZED (
    SELECT
      sm.*,
      CASE
        WHEN sm.is_completed OR sm.stage_entered_at IS NULL THEN 0.0::numeric
        ELSE GREATEST(
          0.0,
          ROUND((EXTRACT(EPOCH FROM (v_now - sm.stage_entered_at)) / 86400.0)::numeric, 1)
        )
      END AS days_in_stage,
      (
        NOT sm.is_completed
        AND sm.stage_entered_at IS NOT NULL
        AND (EXTRACT(EPOCH FROM (v_now - sm.stage_entered_at)) / 86400.0) > v_stalled_days
      ) AS is_delayed
    FROM shipment_metrics sm
  ),

  -- 1. Overview KPIs
  overview_agg AS (
    SELECT
      COUNT(*)::integer AS created_count,
      COUNT(*) FILTER (WHERE NOT is_completed)::integer AS in_progress_count,
      COUNT(*) FILTER (WHERE is_completed)::integer AS completed_count,
      ROUND(
        AVG(
          GREATEST(0.0, EXTRACT(EPOCH FROM (shipment_completed_at - created_at)) / 86400.0)
        ) FILTER (WHERE is_completed AND shipment_completed_at IS NOT NULL)::numeric,
        1
      ) AS avg_completion_days
    FROM shipment_with_delays
  ),

  -- 2. Stage counts across all 10 canonical stages
  stage_counts AS (
    SELECT
      cs.stage_order,
      cs.stage_key,
      COUNT(swd.id)::integer AS total_count,
      COUNT(swd.id) FILTER (WHERE NOT swd.is_completed)::integer AS active_count,
      COUNT(swd.id) FILTER (WHERE swd.is_completed)::integer AS completed_count
    FROM canonical_stages cs
    LEFT JOIN shipment_with_delays swd ON swd.current_stage_key = cs.stage_key
    GROUP BY cs.stage_order, cs.stage_key
    ORDER BY cs.stage_order
  ),

  -- 3. Top 10 stalled (longest unfinished) shipments
  stalled_top10 AS (
    SELECT
      swd.id AS shipment_id,
      swd.reference_number,
      swd.company_name,
      swd.customer_name,
      COALESCE(swd.company_name, swd.customer_name, 'غير محدد') AS display_customer,
      swd.current_stage_key,
      swd.stage_entered_at,
      swd.days_in_stage,
      swd.is_delayed
    FROM shipment_with_delays swd
    WHERE NOT swd.is_completed
    ORDER BY swd.days_in_stage DESC, swd.created_at ASC
    LIMIT 10
  ),

  -- 4. Collections summary (exact match to Migration 0019 financial ledger + shipment_pricing)
  collections_agg AS (
    SELECT
      'EGP'::text AS currency,
      COALESCE(SUM(confirmed_out_service_fee), 0.00)::numeric(14,2) AS agreed_service_fees,
      COALESCE(SUM(billable_out_disbursements + other_approved_customer_charges - approved_credits), 0.00)::numeric(14,2)
        AS billable_disbursements_and_charges,
      COALESCE(SUM(total_customer_receivable_to_out), 0.00)::numeric(14,2) AS total_receivable,
      COALESCE(SUM(total_received_by_out), 0.00)::numeric(14,2) AS total_collected,
      COALESCE(SUM(outstanding_balance_to_out), 0.00)::numeric(14,2) AS total_remaining,
      COUNT(*) FILTER (WHERE outstanding_balance_to_out > 0.00)::integer AS unpaid_shipments_count,
      COUNT(*) FILTER (WHERE outstanding_balance_to_out > 0.00 AND is_delayed = true)::integer AS overdue_unpaid_shipments_count,
      COUNT(*) FILTER (WHERE confirmed_out_service_fee > 0.00)::integer AS priced_shipments_count,
      COUNT(*) FILTER (WHERE is_estimated_only = true)::integer AS estimated_only_shipments_count
    FROM shipment_with_delays
  ),

  -- 5. Team performance from shipment_customs_stages + shipment_customs_stage_history (excluding cancelled)
  stage_activations AS MATERIALIZED (
    SELECT
      csh.shipment_id,
      csh.stage_key,
      MIN(csh.performed_at) AS activated_at
    FROM public.shipment_customs_stage_history csh
    WHERE csh.action = 'stage_activated'
    GROUP BY csh.shipment_id, csh.stage_key
  ),
  team_assigned_in_range AS (
    SELECT
      scs.assigned_to AS member_id,
      COUNT(DISTINCT scs.shipment_id)::integer AS assigned_shipments_count
    FROM public.shipment_customs_stages scs
    JOIN range_shipments rs ON rs.id = scs.shipment_id
    WHERE scs.assigned_to IS NOT NULL
    GROUP BY scs.assigned_to
  ),
  team_completed_in_range AS (
    SELECT
      COALESCE(scs.completed_by, scs.assigned_to) AS member_id,
      COUNT(DISTINCT scs.id)::integer AS completed_stages_count,
      COUNT(DISTINCT scs.shipment_id)::integer AS completed_shipments_count,
      ROUND(
        AVG(
          GREATEST(
            0.0,
            EXTRACT(
              EPOCH FROM (
                scs.completed_at - COALESCE(
                  CASE
                    WHEN sa.activated_at IS NOT NULL AND sa.activated_at <= scs.completed_at
                      THEN sa.activated_at
                    ELSE NULL
                  END,
                  scs.created_at
                )
              )
            ) / 86400.0
          )
        )::numeric,
        1
      ) AS avg_completion_days
    FROM public.shipment_customs_stages scs
    JOIN public.shipments s ON s.id = scs.shipment_id
    LEFT JOIN stage_activations sa
      ON sa.shipment_id = scs.shipment_id
      AND sa.stage_key = scs.stage_key
    WHERE s.status <> 'cancelled'
      AND scs.status = 'completed'
      AND scs.completed_at IS NOT NULL
      AND scs.completed_at >= v_start_ts
      AND scs.completed_at < v_end_exclusive_ts
      AND COALESCE(scs.completed_by, scs.assigned_to) IS NOT NULL
    GROUP BY COALESCE(scs.completed_by, scs.assigned_to)
  ),
  team_rows AS (
    SELECT
      p.id AS member_id,
      COALESCE(NULLIF(btrim(p.full_name), ''), p.email) AS full_name,
      p.role::text AS role,
      p.is_active,
      COALESCE(ta.assigned_shipments_count, 0)::integer AS assigned_shipments_count,
      COALESCE(tc.completed_shipments_count, 0)::integer AS completed_shipments_count,
      COALESCE(tc.completed_stages_count, 0)::integer AS completed_stages_count,
      tc.avg_completion_days
    FROM public.profiles p
    LEFT JOIN team_assigned_in_range ta ON ta.member_id = p.id
    LEFT JOIN team_completed_in_range tc ON tc.member_id = p.id
    WHERE p.role IN ('admin', 'manager', 'data_entry', 'scout', 'inspector')
      AND (COALESCE(ta.assigned_shipments_count, 0) > 0 OR COALESCE(tc.completed_stages_count, 0) > 0)
    ORDER BY
      COALESCE(ta.assigned_shipments_count, 0) DESC,
      COALESCE(tc.completed_shipments_count, 0) DESC,
      COALESCE(tc.completed_stages_count, 0) DESC,
      full_name ASC
  ),

  -- 6. Top 10 customers / companies in the range
  top_customers_rows AS (
    SELECT
      COALESCE(swd.company_id::text, 'customer:' || COALESCE(swd.customer_id::text, 'unknown')) AS entity_key,
      MAX(swd.company_id::text) AS company_id,
      MAX(swd.customer_id::text) AS customer_id,
      MAX(swd.company_name) AS company_name,
      MAX(swd.customer_name) AS customer_name,
      COALESCE(MAX(swd.company_name), MAX(swd.customer_name), 'غير محدد') AS display_name,
      COUNT(*)::integer AS shipment_count,
      COALESCE(SUM(swd.confirmed_out_service_fee), 0.00)::numeric(14,2) AS total_agreed_fees
    FROM shipment_with_delays swd
    GROUP BY COALESCE(swd.company_id::text, 'customer:' || COALESCE(swd.customer_id::text, 'unknown'))
    ORDER BY COUNT(*) DESC, COALESCE(SUM(swd.confirmed_out_service_fee), 0.00) DESC, display_name ASC
    LIMIT 10
  )

  SELECT jsonb_build_object(
    'start_date', v_start_date::text,
    'end_date', v_end_date::text,
    'stalled_days_threshold', v_stalled_days,
    'overview', (SELECT to_jsonb(oa) FROM overview_agg oa),
    'by_stage', COALESCE((SELECT jsonb_agg(to_jsonb(sc) ORDER BY sc.stage_order) FROM stage_counts sc), '[]'::jsonb),
    'stalled_shipments', COALESCE((SELECT jsonb_agg(to_jsonb(st)) FROM stalled_top10 st), '[]'::jsonb),
    'collections', (SELECT to_jsonb(ca) FROM collections_agg ca),
    'team_performance', COALESCE((SELECT jsonb_agg(to_jsonb(tr)) FROM team_rows tr), '[]'::jsonb),
    'top_customers', COALESCE((SELECT jsonb_agg(to_jsonb(tcr)) FROM top_customers_rows tcr), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_reports_dashboard(date, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reports_dashboard(date, date, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_reports_dashboard(date, date, integer) TO service_role;

COMMIT;
