-- ============================================================
-- Migration: 0038_post_settlement_price_correction
-- Purpose:
--   Adds an atomic, admin-only, auditable RPC for correcting the
--   OUT service price (`shipment_pricing.final_price`) AFTER financial
--   settlement (Stage 09) is complete:
--     1. Expands `shipment_pricing_history_action_check` with
--        `'price_corrected_after_settlement'`.
--     2. Creates immutable audit table `public.shipment_price_corrections`
--        recording old_price, new_price, difference, currency, reason
--        (>= 10 chars), corrected_by, and corrected_at.
--     3. Updates `public.enforce_customs_stage_guards()` so Stage 10
--        can complete after a post-settlement service price correction
--        while keeping Stage 09 completed and non-negative receivable.
--     4. Adds `public.correct_service_price_after_settlement_atomic(...)`
--        which updates `shipment_pricing.final_price` in place (single
--        source of truth for `get_shipment_financial_summary`), NEVER
--        reopens Stages 02–09, NEVER resets customer approval fields,
--        writes immutable audit + pricing history + activity entries,
--        and returns the recomputed financial summary atomically.
-- Safe & Idempotent: Can be applied safely on production.
-- ============================================================

BEGIN;

-- ─── 1. Expand shipment_pricing_history action CHECK ──────────────────────────

ALTER TABLE public.shipment_pricing_history
  DROP CONSTRAINT IF EXISTS shipment_pricing_history_action_check;

ALTER TABLE public.shipment_pricing_history
  ADD CONSTRAINT shipment_pricing_history_action_check
  CHECK (action IN (
    'estimate_created',
    'negotiation_requested',
    'final_price_set',
    'customer_approved',
    'price_corrected_after_settlement'
  ));

-- ─── 2. Immutable Audit Table: public.shipment_price_corrections ──────────────

CREATE TABLE IF NOT EXISTS public.shipment_price_corrections (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id     uuid NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  pricing_id      uuid NOT NULL REFERENCES public.shipment_pricing(id) ON DELETE CASCADE,
  old_price       numeric(14,2) NOT NULL CHECK (old_price > 0),
  new_price       numeric(14,2) NOT NULL CHECK (new_price > 0 AND new_price <> old_price),
  difference      numeric(14,2) NOT NULL,
  currency        text NOT NULL DEFAULT 'EGP',
  reason          text NOT NULL CHECK (char_length(btrim(reason)) >= 10),
  corrected_by    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  corrected_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shipment_price_corrections_shipment
  ON public.shipment_price_corrections (shipment_id, corrected_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_price_correction_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_AUDIT_RECORD: سجل تصحيح الأسعار غير قابل للتعديل أو الحذف.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS shipment_price_corrections_immutable ON public.shipment_price_corrections;
CREATE TRIGGER shipment_price_corrections_immutable
  BEFORE UPDATE OR DELETE ON public.shipment_price_corrections
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_price_correction_mutation();

ALTER TABLE public.shipment_price_corrections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "price_corrections_select_admin_manager" ON public.shipment_price_corrections;
CREATE POLICY "price_corrections_select_admin_manager"
  ON public.shipment_price_corrections
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager());

DROP POLICY IF EXISTS "price_corrections_select_customer_own" ON public.shipment_price_corrections;
CREATE POLICY "price_corrections_select_customer_own"
  ON public.shipment_price_corrections
  FOR SELECT
  TO authenticated
  USING (public.is_authorized_customer_for_shipment(shipment_id));

DROP POLICY IF EXISTS "price_corrections_insert_admin" ON public.shipment_price_corrections;
CREATE POLICY "price_corrections_insert_admin"
  ON public.shipment_price_corrections
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    AND corrected_by = auth.uid()
  );

-- ─── 3. Preserve Stage 10 Completion Gate After Post-Settlement Correction ────

CREATE OR REPLACE FUNCTION public.enforce_customs_stage_guards()
RETURNS trigger AS $$
DECLARE
  v_role public.user_role;
  v_unapproved_count integer;
  v_fin_summary record;
  v_stage9_row public.shipment_customs_stages%ROWTYPE;
  v_shipment_status text;
BEGIN
  v_role := public.get_auth_user_role();

  -- 1. Operational staff structural column immutability guard
  IF auth.uid() IS NOT NULL AND v_role NOT IN ('admin', 'manager') THEN
    IF TG_OP = 'UPDATE' THEN
      IF NEW.shipment_id IS DISTINCT FROM OLD.shipment_id
         OR NEW.stage_key IS DISTINCT FROM OLD.stage_key
         OR NEW.stage_order IS DISTINCT FROM OLD.stage_order
         OR NEW.expected_role IS DISTINCT FROM OLD.expected_role
         OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
         OR NEW.is_applicable IS DISTINCT FROM OLD.is_applicable
      THEN
        RAISE EXCEPTION 'UNAUTHORIZED_STRUCTURAL_COLUMN_MUTATION: غير مصرح بتعديل الخصائص الهيكلية أو الإسناد للمرحلة';
      END IF;
    END IF;
  END IF;

  -- 2. Manager read-only financial guard on stage_2_pricing and stage_9_fees_payments
  IF auth.uid() IS NOT NULL AND v_role = 'manager' AND NEW.stage_key IN ('stage_2_pricing', 'stage_9_fees_payments') THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MANAGER_FINANCIAL_WRITE: صلاحية المدير (Manager) قراءة فقط للبيانات والمراحل المالية.';
  END IF;

  -- 3. Regulatory procedures completion gate on stage_4_type_procedures
  IF NEW.stage_key = 'stage_4_type_procedures' AND NEW.status = 'completed' THEN
    SELECT COUNT(*) INTO v_unapproved_count
    FROM public.shipment_regulatory_procedures
    WHERE shipment_id = NEW.shipment_id
      AND status <> 'approved';

    IF v_unapproved_count > 0 THEN
      RAISE EXCEPTION 'UNAPPROVED_REGULATORY_PROCEDURES: لا يمكن اعتماد اكتمال مرحلة الجهات الرقابية لوجود % إجراء غير معتمد بعد', v_unapproved_count;
    END IF;
  END IF;

  -- 4. Financial Stage (stage_9_fees_payments) Completion & Reopen Gates
  IF NEW.stage_key = 'stage_9_fees_payments' THEN
    IF TG_OP = 'UPDATE'
       AND OLD.status = 'completed'
       AND NEW.status <> 'completed'
       AND NEW.stage_data ? 'legacy_financial_resolution'
    THEN
      NEW.stage_data := jsonb_set(
        NEW.stage_data,
        '{legacy_financial_resolution}',
        '"reopened_requires_full_ledger_settlement"'::jsonb,
        true
      );
    END IF;

    IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status <> 'completed') THEN
      SELECT status INTO v_shipment_status
      FROM public.shipments
      WHERE id = NEW.shipment_id;

      IF NOT (
        v_shipment_status IN ('customs_cleared', 'delivered')
        AND NEW.stage_data->>'legacy_financial_resolution' = 'exempt_terminal_shipment'
      ) THEN
        SELECT * INTO v_fin_summary
        FROM public.get_shipment_financial_summary(NEW.shipment_id);

        IF v_fin_summary.has_confirmed_final_price IS NOT TRUE THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_UNCONFIRMED_FINAL_PRICE: لا يمكن إغلاق مرحلة الرسوم والمدفوعات قبل تثبيت واعتماد السعر النهائي لأتعاب خدمة OUT.';
        END IF;

        IF v_fin_summary.assessed_customs_obligation <= 0.00 THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_MISSING_CUSTOMS_ASSESSMENT: لا يمكن إغلاق مرحلة الرسوم والمدفوعات قبل تسجيل قيمة المطالبة الجمركية الرسمية المقررة.';
        END IF;

        IF v_fin_summary.pending_direct_customs_payments > 0.00 THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_UNVERIFIED_CUSTOMS_PAYMENT: توجد إيصالات سداد جمركي مباشر من العميل بقيمة % ج.م بانتظار التحقق والاعتماد.',
            v_fin_summary.pending_direct_customs_payments;
        END IF;

        IF v_fin_summary.is_customs_coverage_complete IS NOT TRUE THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_INCOMPLETE_CUSTOMS_COVERAGE: الالتزام الجمركي غير مغطى بالكامل (المتبقي لتغطية الجمارك: % ج.م).',
            v_fin_summary.remaining_customs_obligation;
        END IF;

        IF v_fin_summary.outstanding_balance_to_out > 0.00 THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_OUTSTANDING_BALANCE: لا يمكن إغلاق مرحلة الرسوم والمدفوعات لوجود رصيد مستحق لصالح OUT على العميل بقيمة % ج.م لم يتم تحصيله بعد.',
            v_fin_summary.outstanding_balance_to_out;
        END IF;

        IF v_fin_summary.outstanding_balance_to_out < 0.00 THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_OVERPAYMENT_UNSETTLED: يوجد رصيد دائن/فائض تحصيل للعميل بقيمة % ج.م يتطلب تسوية قبل إغلاق المرحلة المالية.',
            ABS(v_fin_summary.outstanding_balance_to_out);
        END IF;

        IF v_fin_summary.is_financial_settlement_complete IS NOT TRUE THEN
          RAISE EXCEPTION 'FINANCIAL_GATE_NOT_SETTLED: لم تكتمل شروط التسوية المالية الإلزامية للشحنة.';
        END IF;
      END IF;
    END IF;
  END IF;

  -- 5. Final Clearance Stage (stage_10_clearance_release) Prerequisite Gate on Stage 9
  IF NEW.stage_key = 'stage_10_clearance_release'
     AND NEW.status = 'completed'
     AND (TG_OP = 'INSERT' OR OLD.status <> 'completed')
  THEN
    SELECT status INTO v_shipment_status
    FROM public.shipments
    WHERE id = NEW.shipment_id;

    SELECT * INTO v_stage9_row
    FROM public.shipment_customs_stages
    WHERE shipment_id = NEW.shipment_id
      AND stage_key = 'stage_9_fees_payments';

    IF NOT FOUND OR v_stage9_row.status <> 'completed' THEN
      RAISE EXCEPTION 'STAGE_10_REQUIRES_FINANCIAL_COMPLETION: لا يمكن إغلاق مرحلة الإفراج النهائي قبل اكتمال واعتماد مرحلة الرسوم الجمركية والتسوية المالية (المرحلة 9).';
    END IF;

    IF NOT (
      v_shipment_status IN ('customs_cleared', 'delivered')
      AND v_stage9_row.stage_data->>'legacy_financial_resolution' = 'exempt_terminal_shipment'
    ) THEN
      SELECT * INTO v_fin_summary
      FROM public.get_shipment_financial_summary(NEW.shipment_id);

      IF NOT (
        v_fin_summary.is_financial_settlement_complete IS TRUE
        OR (
          COALESCE((v_stage9_row.stage_data->>'post_settlement_price_corrected')::boolean, false) = true
          AND v_fin_summary.total_customer_receivable_to_out >= 0.00
        )
      ) THEN
        RAISE EXCEPTION 'STAGE_10_REQUIRES_FINANCIAL_COMPLETION: لا يمكن إغلاق مرحلة الإفراج النهائي لوجود التزامات مالية معلقة أو عدم اكتمال التسوية المالية في دفتر الأستاذ.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ─── 4. Atomic Admin-Only Post-Settlement Price Correction RPC ────────────────

CREATE OR REPLACE FUNCTION public.correct_service_price_after_settlement_atomic(
  p_shipment_id uuid,
  p_new_price numeric(14,2),
  p_reason text
)
RETURNS jsonb AS $$
DECLARE
  v_actor_id uuid;
  v_shipment public.shipments%ROWTYPE;
  v_stage9 public.shipment_customs_stages%ROWTYPE;
  v_has_stage9 boolean := false;
  v_pricing public.shipment_pricing%ROWTYPE;
  v_old_price numeric(14,2);
  v_new_price numeric(14,2);
  v_diff numeric(14,2);
  v_diff_sign text;
  v_currency text;
  v_reason text;
  v_now timestamptz := now();
  v_correction_id uuid;
  v_summary record;
  v_note text;
  v_stage9_status text;
BEGIN
  -- 1. Strict Admin-only authorization
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_FINANCIAL_ACCESS: تصحيح سعر الخدمة بعد التسوية مقصور على مدير النظام (Admin) فقط.';
  END IF;

  -- 2. Input validation
  IF p_new_price IS NULL OR ROUND(p_new_price, 2) <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: السعر الجديد يجب أن يكون قيمة رقمية أكبر من صفر.';
  END IF;

  v_reason := btrim(COALESCE(p_reason, ''));
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: يرجى إدخال سبب التصحيح (10 أحرف على الأقل).';
  END IF;

  -- 3. Lock shipment row
  SELECT * INTO v_shipment
  FROM public.shipments
  WHERE id = p_shipment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: الشحنة غير موجودة.';
  END IF;

  IF v_shipment.status = 'cancelled' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: لا يمكن تصحيح سعر خدمة لشحنة ملغاة.';
  END IF;

  -- 4. Lock Stage 9 row & require completed settlement
  SELECT * INTO v_stage9
  FROM public.shipment_customs_stages
  WHERE shipment_id = p_shipment_id
    AND stage_key = 'stage_9_fees_payments'
  FOR UPDATE;
  v_has_stage9 := FOUND;

  IF NOT (
    (v_has_stage9 AND v_stage9.status = 'completed')
    OR v_shipment.status IN ('customs_cleared', 'delivered')
  ) THEN
    RAISE EXCEPTION 'SETTLEMENT_NOT_COMPLETED: تصحيح سعر الخدمة متاح فقط بعد اكتمال التسوية المالية (المرحلة التاسعة).';
  END IF;

  v_stage9_status := CASE WHEN v_has_stage9 THEN v_stage9.status ELSE 'completed' END;

  -- 5. Lock pricing row & preserve customer approval integrity
  SELECT * INTO v_pricing
  FROM public.shipment_pricing
  WHERE shipment_id = p_shipment_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_pricing.final_price IS NULL
     OR v_pricing.final_price <= 0
     OR v_pricing.status <> 'customer_approved'
     OR v_pricing.approval_type <> 'final_fixed'
  THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: لا يوجد سعر خدمة نهائي معتمد لتصحيحه على هذه الشحنة.';
  END IF;

  v_old_price := ROUND(v_pricing.final_price::numeric, 2);
  v_new_price := ROUND(p_new_price::numeric, 2);
  v_diff := (v_new_price - v_old_price)::numeric(14,2);
  v_currency := COALESCE(NULLIF(btrim(v_pricing.currency), ''), 'EGP');

  IF v_diff = 0.00 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: السعر الجديد مطابق للسعر الحالي تمامًا.';
  END IF;

  -- 6. Update ONLY final_price, updated_by, updated_at (NEVER reset approval fields)
  UPDATE public.shipment_pricing
  SET
    final_price = v_new_price,
    updated_by = v_actor_id,
    updated_at = v_now
  WHERE id = v_pricing.id;

  -- 7. Write immutable audit row
  INSERT INTO public.shipment_price_corrections (
    shipment_id,
    pricing_id,
    old_price,
    new_price,
    difference,
    currency,
    reason,
    corrected_by,
    corrected_at
  )
  VALUES (
    p_shipment_id,
    v_pricing.id,
    v_old_price,
    v_new_price,
    v_diff,
    v_currency,
    v_reason,
    v_actor_id,
    v_now
  )
  RETURNING id INTO v_correction_id;

  -- 8. Record metadata on Stage 9 WITHOUT touching status, completed_at, or completed_by
  IF v_has_stage9 THEN
    UPDATE public.shipment_customs_stages
    SET
      stage_data = COALESCE(stage_data, '{}'::jsonb) || jsonb_build_object(
        'post_settlement_price_corrected', true,
        'last_price_correction', jsonb_build_object(
          'correction_id', v_correction_id,
          'old_price', v_old_price,
          'new_price', v_new_price,
          'difference', v_diff,
          'currency', v_currency,
          'reason', v_reason,
          'corrected_by', v_actor_id,
          'corrected_at', v_now
        )
      ),
      updated_at = v_now,
      updated_by = v_actor_id
    WHERE id = v_stage9.id;
  END IF;

  -- 9. Recompute authoritative financial summary from the ledger (single source of truth)
  SELECT * INTO v_summary
  FROM public.get_shipment_financial_summary(p_shipment_id);

  IF v_summary.total_customer_receivable_to_out < 0.00 THEN
    RAISE EXCEPTION 'INVALID_FINANCIAL_BALANCE: لا يمكن أن يصبح إجمالي مستحقات OUT أقل من صفر.';
  END IF;

  -- 10. Build readable Arabic audit note & log to pricing, activity, and customs stage history
  v_diff_sign := CASE WHEN v_diff > 0 THEN '+' ELSE '' END;
  v_note := format(
    'تم تصحيح سعر الخدمة من %s إلى %s %s (الفرق: %s%s %s) — السبب: %s',
    to_char(v_old_price, 'FM999,999,990.##'),
    to_char(v_new_price, 'FM999,999,990.##'),
    v_currency,
    v_diff_sign,
    to_char(v_diff, 'FM999,999,990.##'),
    v_currency,
    v_reason
  );

  INSERT INTO public.shipment_pricing_history (
    shipment_id,
    pricing_id,
    action,
    estimated_min_price,
    estimated_max_price,
    final_price,
    currency,
    performed_by,
    performed_at,
    notes
  )
  VALUES (
    p_shipment_id,
    v_pricing.id,
    'price_corrected_after_settlement',
    v_pricing.estimated_min_price,
    v_pricing.estimated_max_price,
    v_new_price,
    v_currency,
    v_actor_id,
    v_now,
    v_note
  );

  INSERT INTO public.shipment_stage_history (
    shipment_id,
    action,
    note,
    performed_by,
    performed_at
  )
  VALUES (
    p_shipment_id,
    'price_corrected_after_settlement',
    v_note,
    v_actor_id,
    v_now
  );

  IF v_has_stage9 THEN
    INSERT INTO public.shipment_customs_stage_history (
      shipment_id,
      stage_key,
      action,
      from_status,
      to_status,
      notes,
      metadata,
      performed_by
    )
    VALUES (
      p_shipment_id,
      'stage_9_fees_payments',
      'price_corrected_after_settlement',
      v_stage9_status,
      v_stage9_status,
      v_note,
      jsonb_build_object(
        'correction_id', v_correction_id,
        'old_price', v_old_price,
        'new_price', v_new_price,
        'difference', v_diff,
        'currency', v_currency,
        'reason', v_reason,
        'total_customer_receivable_to_out', v_summary.total_customer_receivable_to_out,
        'outstanding_balance_to_out', v_summary.outstanding_balance_to_out
      ),
      v_actor_id
    );
  END IF;

  RETURN jsonb_build_object(
    'correction_id', v_correction_id,
    'old_price', v_old_price,
    'new_price', v_new_price,
    'difference', v_diff,
    'currency', v_currency,
    'reason', v_reason,
    'corrected_by', v_actor_id,
    'corrected_at', v_now,
    'summary', to_jsonb(v_summary)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.correct_service_price_after_settlement_atomic(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.correct_service_price_after_settlement_atomic(uuid, numeric, text) TO authenticated;

COMMIT;
