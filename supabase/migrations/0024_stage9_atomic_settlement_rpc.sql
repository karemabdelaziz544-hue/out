-- ============================================================
-- Migration: 0024_stage9_atomic_settlement_rpc
-- Purpose:
--   Provides a single-transaction PostgreSQL RPC
--   `public.save_stage9_settlement_atomic(...)` for saving Stage 09
--   (`stage_9_fees_payments`) settlement inputs directly into the
--   authoritative Migration 0019 Financial Ledger:
--     1. Upserts the active primary customs obligation (`shipment_customs_obligations`).
--     2. Idempotently reconciles the OUT customs disbursement OR verified
--        direct customer customs payment (`shipment_financial_transactions`),
--        reversing and re-posting only when amount/reference/mode changes.
--     3. Idempotently reconciles customer collection (`customer_payment_to_out`),
--        reversing and re-posting on edits without creating duplicates.
--     4. Recomputes authoritative `get_shipment_financial_summary(p_shipment_id)`
--        and derives the 4 Stage 09 checklist items directly from the ledger.
--     5. Persists `stage_9_fees_payments` (preserving typed `stage_data`
--        alongside the ledger truth), records `shipment_customs_stage_history`,
--        and activates `stage_10_clearance_release` when Stage 09 completes.
--   Because every write runs in one PostgreSQL transaction, any failure
--   (constraint, over-allocation, duplicate reference, or Stage 9 gate
--   rejection) rolls back all writes atomically.
--
-- NOTE: Do NOT apply silently to production without operator review.
-- Safe & Idempotent: Uses CREATE OR REPLACE FUNCTION.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.save_stage9_settlement_atomic(
  p_shipment_id uuid,
  p_target_status text,
  p_settlement_mode text,
  p_assessed_amount numeric(14,2) DEFAULT NULL,
  p_paid_by_out_amount numeric(14,2) DEFAULT NULL,
  p_out_payment_reference text DEFAULT NULL,
  p_collected_from_customer numeric(14,2) DEFAULT NULL,
  p_customer_collection_reference text DEFAULT NULL,
  p_direct_payment_reference text DEFAULT NULL,
  p_payment_method text DEFAULT 'bank_transfer',
  p_notes text DEFAULT NULL,
  p_rejection_or_delay_reason text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb AS $$
DECLARE
  v_actor_id uuid;
  v_shipment public.shipments%ROWTYPE;
  v_existing_stage public.shipment_customs_stages%ROWTYPE;
  v_has_existing_stage boolean := false;
  v_mode text;
  v_payment_method text;
  v_assessed numeric(14,2);
  v_paid_by_out numeric(14,2);
  v_collected numeric(14,2);
  v_out_ref text;
  v_coll_ref text;
  v_direct_ref text;
  v_obligation_id uuid;
  v_existing_ob public.shipment_customs_obligations%ROWTYPE;
  v_has_existing_ob boolean := false;
  v_customs_tx_count integer := 0;
  v_customs_tx_matches boolean := false;
  v_target_customs_category text := NULL;
  v_target_customs_amount numeric(14,2) := 0.00;
  v_target_customs_ref text := NULL;
  v_coll_tx_count integer := 0;
  v_coll_tx_matches boolean := false;
  v_tx record;
  v_summary record;
  v_now timestamptz := now();
  v_merged_stage_data jsonb;
  v_typed_settlement jsonb;
  v_checklist jsonb;
  v_stage_ref text;
  v_stage_outcome text;
  v_from_status text;
  v_next_stage public.shipment_customs_stages%ROWTYPE;
  v_has_next_stage boolean := false;
  v_saved_stage_updated_at timestamptz;
BEGIN
  -- 1. Strict Admin-only authorization
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_FINANCIAL_ACCESS: حفظ وتسوية المرحلة التاسعة مقصور على مدير النظام (Admin) فقط.';
  END IF;

  -- 2. Validate stage status & settlement mode
  IF p_target_status NOT IN (
    'pending',
    'in_progress',
    'awaiting_external_response',
    'needs_correction',
    'completed',
    'blocked'
  ) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: حالة المرحلة التاسعة المحددة غير صالحة.';
  END IF;

  v_mode := CASE
    WHEN p_settlement_mode = 'customer_paid_direct' THEN 'customer_paid_direct'
    ELSE 'paid_by_out'
  END;

  v_payment_method := CASE
    WHEN p_payment_method IN ('bank_transfer', 'nafeza_epay', 'instapay', 'cash', 'cheque', 'pos_card', 'other')
      THEN p_payment_method
    ELSE 'bank_transfer'
  END;

  v_assessed := COALESCE(ROUND(p_assessed_amount, 2), 0.00);
  v_paid_by_out := COALESCE(ROUND(p_paid_by_out_amount, 2), 0.00);
  v_collected := COALESCE(ROUND(p_collected_from_customer, 2), 0.00);
  v_out_ref := NULLIF(btrim(COALESCE(p_out_payment_reference, '')), '');
  v_coll_ref := NULLIF(btrim(COALESCE(p_customer_collection_reference, '')), '');
  v_direct_ref := NULLIF(btrim(COALESCE(p_direct_payment_reference, '')), '');

  IF v_assessed < 0 OR v_paid_by_out < 0 OR v_collected < 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: لا يمكن أن تكون المبالغ المالية قيماً سالبة.';
  END IF;

  IF v_mode = 'paid_by_out' AND v_paid_by_out > 0 THEN
    IF v_assessed <= 0 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: يرجى إدخال إجمالي الرسوم الجمركية المقررة قبل تسجيل سداد OUT.';
    END IF;
    IF v_paid_by_out > v_assessed THEN
      RAISE EXCEPTION 'CUSTOMS_OBLIGATION_OVERALLOCATION: المبلغ المسدد من OUT للجمارك (% ج.م) لا يمكن أن يتجاوز قيمة المطالبة الجمركية المقررة (% ج.م).', v_paid_by_out, v_assessed;
    END IF;
    IF v_out_ref IS NULL OR length(v_out_ref) < 2 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: يرجى إدخال مرجع سداد OUT للجمارك (حرفان على الأقل).';
    END IF;
  END IF;

  IF v_mode = 'customer_paid_direct' AND v_direct_ref IS NOT NULL THEN
    IF v_assessed <= 0 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: يرجى إدخال إجمالي الرسوم الجمركية المقررة مع إيصال السداد المباشر.';
    END IF;
    IF length(v_direct_ref) < 2 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: رقم إيصال السداد المباشر الرسمي يجب أن يكون حرفين على الأقل.';
    END IF;
  END IF;

  IF v_collected > 0 AND (v_coll_ref IS NULL OR length(v_coll_ref) < 2) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: يرجى إدخال مرجع تحصيل العميل (حرفان على الأقل) عند تسجيل مبلغ محصل.';
  END IF;

  -- 3. Lock shipment row to serialize concurrent settlement saves
  SELECT * INTO v_shipment
  FROM public.shipments
  WHERE id = p_shipment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: لم يتم العثور على بيانات الشحنة.';
  END IF;

  -- 4. Lock existing Stage 9 row & enforce OCC when supplied
  SELECT * INTO v_existing_stage
  FROM public.shipment_customs_stages
  WHERE shipment_id = p_shipment_id
    AND stage_key = 'stage_9_fees_payments'
  FOR UPDATE;

  v_has_existing_stage := FOUND;

  IF v_has_existing_stage AND p_expected_updated_at IS NOT NULL THEN
    IF date_trunc('milliseconds', v_existing_stage.updated_at) IS DISTINCT FROM date_trunc('milliseconds', p_expected_updated_at) THEN
      RAISE EXCEPTION 'CONCURRENCY_CONFLICT: تم تعديل بيانات هذه المرحلة بواسطة مستخدم آخر. يرجى تحديث الصفحة والمحاولة مجدداً لمنع تضارب البيانات.';
    END IF;
  END IF;

  -- 5. Compute desired customs-covering target
  IF v_mode = 'paid_by_out' AND v_paid_by_out > 0 THEN
    v_target_customs_category := 'out_disbursement';
    v_target_customs_amount := v_paid_by_out;
    v_target_customs_ref := v_out_ref;
  ELSIF v_mode = 'customer_paid_direct' AND v_assessed > 0 AND v_direct_ref IS NOT NULL THEN
    v_target_customs_category := 'customer_direct_customs_payment';
    v_target_customs_amount := v_assessed;
    v_target_customs_ref := v_direct_ref;
  END IF;

  -- 6. Check whether existing active customs-covering tx(s) already match exactly (idempotency)
  SELECT COUNT(*) INTO v_customs_tx_count
  FROM public.shipment_financial_transactions
  WHERE shipment_id = p_shipment_id
    AND entry_status = 'posted'
    AND direction = 1
    AND is_reversed = false
    AND entry_type = 'customs_duties'
    AND entry_category IN ('out_disbursement', 'customer_direct_customs_payment');

  IF v_target_customs_category IS NULL THEN
    v_customs_tx_matches := (v_customs_tx_count = 0);
  ELSIF v_customs_tx_count = 1 THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.shipment_financial_transactions
      WHERE shipment_id = p_shipment_id
        AND entry_status = 'posted'
        AND direction = 1
        AND is_reversed = false
        AND entry_type = 'customs_duties'
        AND entry_category = v_target_customs_category
        AND amount = v_target_customs_amount
        AND lower(btrim(COALESCE(reference_number, ''))) = lower(btrim(v_target_customs_ref))
    ) INTO v_customs_tx_matches;
  END IF;

  -- Reverse outdated active customs-covering transactions BEFORE updating obligation amount
  -- so lowering assessed_amount never hits CUSTOMS_OBLIGATION_BELOW_COVERED and reusing a reference succeeds.
  IF NOT v_customs_tx_matches THEN
    FOR v_tx IN
      SELECT *
      FROM public.shipment_financial_transactions
      WHERE shipment_id = p_shipment_id
        AND entry_status = 'posted'
        AND direction = 1
        AND is_reversed = false
        AND entry_type = 'customs_duties'
        AND entry_category IN ('out_disbursement', 'customer_direct_customs_payment')
      ORDER BY created_at ASC
    LOOP
      INSERT INTO public.shipment_financial_transactions (
        shipment_id,
        customs_obligation_id,
        entry_category,
        entry_type,
        entry_status,
        direction,
        amount,
        allocated_customs_amount,
        currency,
        is_billable_to_customer,
        customer_visible,
        payment_method,
        reference_number,
        recipient_or_counterparty,
        transaction_date,
        attachment_document_id,
        description,
        idempotency_key,
        reversal_of_transaction_id,
        reversal_reason,
        created_by,
        verified_by,
        verified_at
      )
      VALUES (
        v_tx.shipment_id,
        v_tx.customs_obligation_id,
        v_tx.entry_category,
        v_tx.entry_type,
        'posted',
        -1,
        v_tx.amount,
        v_tx.allocated_customs_amount,
        v_tx.currency,
        v_tx.is_billable_to_customer,
        v_tx.customer_visible,
        v_tx.payment_method,
        v_tx.reference_number,
        v_tx.recipient_or_counterparty,
        v_now,
        v_tx.attachment_document_id,
        'قيد عكسي لتعديل سداد الرسوم الجمركية في المرحلة التاسعة',
        'stage9_rev_' || v_tx.id::text || '_' || gen_random_uuid()::text,
        v_tx.id,
        'تعديل بيانات تسوية الرسوم الجمركية في المرحلة التاسعة',
        v_actor_id,
        v_actor_id,
        v_now
      );
    END LOOP;
  END IF;

  -- 7. Upsert primary customs obligation
  SELECT * INTO v_existing_ob
  FROM public.shipment_customs_obligations
  WHERE shipment_id = p_shipment_id
    AND claim_type = 'primary_assessment'
    AND status <> 'cancelled'
  FOR UPDATE;

  v_has_existing_ob := FOUND;

  IF v_assessed > 0 THEN
    IF v_has_existing_ob THEN
      v_obligation_id := v_existing_ob.id;
      IF v_existing_ob.assessed_amount IS DISTINCT FROM v_assessed THEN
        UPDATE public.shipment_customs_obligations
        SET
          assessed_amount = v_assessed,
          updated_by = v_actor_id,
          updated_at = v_now
        WHERE id = v_obligation_id;
      END IF;
    ELSE
      INSERT INTO public.shipment_customs_obligations (
        shipment_id,
        claim_type,
        assessed_amount,
        currency,
        status,
        assessed_at,
        notes,
        created_by,
        updated_by
      )
      VALUES (
        p_shipment_id,
        'primary_assessment',
        v_assessed,
        'EGP',
        'assessed',
        v_now,
        'مطالبة جمركية مسجلة من شاشة تسوية المرحلة التاسعة',
        v_actor_id,
        v_actor_id
      )
      RETURNING id INTO v_obligation_id;
    END IF;
  ELSIF v_has_existing_ob THEN
    v_obligation_id := v_existing_ob.id;
  END IF;

  -- 8. Post new customs-covering transaction if needed
  IF NOT v_customs_tx_matches AND v_target_customs_category IS NOT NULL THEN
    IF v_obligation_id IS NULL THEN
      RAISE EXCEPTION 'OBLIGATION_NOT_FOUND: تعذر إنشاء أو إيجاد سجل المطالبة الجمركية.';
    END IF;

    IF v_target_customs_category = 'out_disbursement' THEN
      INSERT INTO public.shipment_financial_transactions (
        shipment_id,
        customs_obligation_id,
        entry_category,
        entry_type,
        entry_status,
        direction,
        amount,
        allocated_customs_amount,
        currency,
        is_billable_to_customer,
        customer_visible,
        payment_method,
        reference_number,
        recipient_or_counterparty,
        transaction_date,
        description,
        idempotency_key,
        created_by,
        verified_by,
        verified_at
      )
      VALUES (
        p_shipment_id,
        v_obligation_id,
        'out_disbursement',
        'customs_duties',
        'posted',
        1,
        v_target_customs_amount,
        v_target_customs_amount,
        'EGP',
        true,
        true,
        v_payment_method,
        v_target_customs_ref,
        'مصلحة الجمارك المصرية',
        v_now,
        'سداد رسوم جمركية بواسطة OUT بالنيابة (المرحلة التاسعة)',
        'stage9_out_customs_' || p_shipment_id::text || '_' || gen_random_uuid()::text,
        v_actor_id,
        v_actor_id,
        v_now
      );
    ELSE
      INSERT INTO public.shipment_financial_transactions (
        shipment_id,
        customs_obligation_id,
        entry_category,
        entry_type,
        entry_status,
        direction,
        amount,
        allocated_customs_amount,
        currency,
        is_billable_to_customer,
        customer_visible,
        payment_method,
        reference_number,
        recipient_or_counterparty,
        transaction_date,
        description,
        idempotency_key,
        created_by,
        verified_by,
        verified_at
      )
      VALUES (
        p_shipment_id,
        v_obligation_id,
        'customer_direct_customs_payment',
        'customs_duties',
        'posted',
        1,
        v_target_customs_amount,
        v_target_customs_amount,
        'EGP',
        false,
        true,
        v_payment_method,
        v_target_customs_ref,
        'مصلحة الجمارك المصرية',
        v_now,
        'سداد جمركي مباشر من العميل لمصلحة الجمارك (معتمد في المرحلة التاسعة)',
        'stage9_direct_customs_' || p_shipment_id::text || '_' || gen_random_uuid()::text,
        v_actor_id,
        v_actor_id,
        v_now
      );
    END IF;
  END IF;

  -- 9. Reconcile customer collection (`customer_payment_to_out`) idempotently
  SELECT COUNT(*) INTO v_coll_tx_count
  FROM public.shipment_financial_transactions
  WHERE shipment_id = p_shipment_id
    AND entry_status = 'posted'
    AND direction = 1
    AND is_reversed = false
    AND entry_category = 'customer_payment_to_out';

  IF v_collected <= 0 THEN
    v_coll_tx_matches := (v_coll_tx_count = 0);
  ELSIF v_coll_tx_count = 1 THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.shipment_financial_transactions
      WHERE shipment_id = p_shipment_id
        AND entry_status = 'posted'
        AND direction = 1
        AND is_reversed = false
        AND entry_category = 'customer_payment_to_out'
        AND amount = v_collected
        AND lower(btrim(COALESCE(reference_number, ''))) = lower(btrim(v_coll_ref))
    ) INTO v_coll_tx_matches;
  END IF;

  IF NOT v_coll_tx_matches THEN
    FOR v_tx IN
      SELECT *
      FROM public.shipment_financial_transactions
      WHERE shipment_id = p_shipment_id
        AND entry_status = 'posted'
        AND direction = 1
        AND is_reversed = false
        AND entry_category = 'customer_payment_to_out'
      ORDER BY created_at ASC
    LOOP
      INSERT INTO public.shipment_financial_transactions (
        shipment_id,
        customs_obligation_id,
        entry_category,
        entry_type,
        entry_status,
        direction,
        amount,
        allocated_customs_amount,
        currency,
        is_billable_to_customer,
        customer_visible,
        payment_method,
        reference_number,
        recipient_or_counterparty,
        transaction_date,
        attachment_document_id,
        description,
        idempotency_key,
        reversal_of_transaction_id,
        reversal_reason,
        created_by,
        verified_by,
        verified_at
      )
      VALUES (
        v_tx.shipment_id,
        NULL,
        'customer_payment_to_out',
        v_tx.entry_type,
        'posted',
        -1,
        v_tx.amount,
        0.00,
        v_tx.currency,
        true,
        true,
        v_tx.payment_method,
        v_tx.reference_number,
        v_tx.recipient_or_counterparty,
        v_now,
        v_tx.attachment_document_id,
        'قيد عكسي لتعديل مبلغ التحصيل من العميل في المرحلة التاسعة',
        'stage9_coll_rev_' || v_tx.id::text || '_' || gen_random_uuid()::text,
        v_tx.id,
        'تعديل مبلغ أو مرجع التحصيل من العميل في المرحلة التاسعة',
        v_actor_id,
        v_actor_id,
        v_now
      );
    END LOOP;

    IF v_collected > 0 THEN
      INSERT INTO public.shipment_financial_transactions (
        shipment_id,
        customs_obligation_id,
        entry_category,
        entry_type,
        entry_status,
        direction,
        amount,
        allocated_customs_amount,
        currency,
        is_billable_to_customer,
        customer_visible,
        payment_method,
        reference_number,
        recipient_or_counterparty,
        transaction_date,
        description,
        idempotency_key,
        created_by,
        verified_by,
        verified_at
      )
      VALUES (
        p_shipment_id,
        NULL,
        'customer_payment_to_out',
        CASE WHEN p_target_status = 'completed' THEN 'final_settlement' ELSE 'customer_installment' END,
        'posted',
        1,
        v_collected,
        0.00,
        'EGP',
        true,
        true,
        v_payment_method,
        v_coll_ref,
        'خزينة / حسابات شركة OUT',
        v_now,
        'تحصيل مستحقات من العميل لصالح OUT (المرحلة التاسعة)',
        'stage9_coll_' || p_shipment_id::text || '_' || gen_random_uuid()::text,
        v_actor_id,
        v_actor_id,
        v_now
      );
    END IF;
  END IF;

  -- 10. Read authoritative financial summary after ledger writes
  SELECT * INTO v_summary
  FROM public.get_shipment_financial_summary(p_shipment_id);

  -- 11. Build derived 4-item Stage 09 checklist from authoritative summary
  v_checklist := jsonb_build_array(
    jsonb_build_object(
      'id', 'chk_claim_received',
      'label', 'استلام إشعار ومطالبة الرسوم الجمركية الرسمية',
      'isRequired', true,
      'status', CASE WHEN v_summary.assessed_customs_obligation > 0 OR v_summary.is_financial_settlement_complete THEN 'completed' ELSE 'pending' END,
      'completedAt', CASE WHEN v_summary.assessed_customs_obligation > 0 OR v_summary.is_financial_settlement_complete THEN v_now ELSE NULL END
    ),
    jsonb_build_object(
      'id', 'chk_bank_payment',
      'label', 'إتمام سداد الرسوم إلكترونياً أو عبر البنك',
      'isRequired', true,
      'status', CASE WHEN v_summary.remaining_customs_obligation <= 0 AND v_summary.pending_direct_customs_payments <= 0 AND (v_summary.assessed_customs_obligation > 0 OR v_summary.is_financial_settlement_complete) THEN 'completed' ELSE 'pending' END,
      'completedAt', CASE WHEN v_summary.remaining_customs_obligation <= 0 AND v_summary.pending_direct_customs_payments <= 0 AND (v_summary.assessed_customs_obligation > 0 OR v_summary.is_financial_settlement_complete) THEN v_now ELSE NULL END
    ),
    jsonb_build_object(
      'id', 'chk_payment_audit',
      'label', 'مراجعة ومطابقة إيصال السداد البنكي',
      'isRequired', true,
      'status', CASE WHEN v_summary.pending_direct_customs_payments <= 0 AND v_summary.is_financial_settlement_complete THEN 'completed' ELSE 'pending' END,
      'completedAt', CASE WHEN v_summary.pending_direct_customs_payments <= 0 AND v_summary.is_financial_settlement_complete THEN v_now ELSE NULL END
    ),
    jsonb_build_object(
      'id', 'chk_customer_settlement',
      'label', 'توثيق تسوية وتحصيل مستحقات OUT بالكامل من العميل',
      'isRequired', true,
      'status', CASE WHEN v_summary.outstanding_balance_to_out <= 0 AND v_summary.is_financial_settlement_complete THEN 'completed' ELSE 'pending' END,
      'completedAt', CASE WHEN v_summary.outstanding_balance_to_out <= 0 AND v_summary.is_financial_settlement_complete THEN v_now ELSE NULL END
    )
  );

  -- 12. Preserve typed Stage 09 settlement inputs in stage_data (ledger remains authoritative)
  v_typed_settlement := jsonb_build_object(
    'assessed_customs_amount', CASE WHEN v_assessed > 0 THEN v_assessed ELSE NULL END,
    'settlement_status', CASE
      WHEN v_mode = 'customer_paid_direct' THEN 'customer_paid_direct'
      WHEN v_summary.outstanding_balance_to_out > 0 AND v_paid_by_out > 0 THEN 'paid_by_out_awaiting_customer'
      WHEN v_summary.is_financial_settlement_complete THEN 'settled_completely'
      ELSE 'paid_by_out'
    END,
    'amount_paid_by_out', CASE WHEN v_mode = 'paid_by_out' AND v_paid_by_out > 0 THEN v_paid_by_out ELSE NULL END,
    'duties_paid_by_out', (v_mode = 'paid_by_out' AND v_paid_by_out > 0),
    'out_payment_reference', v_out_ref,
    'amount_collected_from_customer', CASE WHEN v_collected > 0 THEN v_collected ELSE NULL END,
    'customer_collection_reference', v_coll_ref,
    'customer_direct_payment_reference', v_direct_ref,
    'recorded_at', v_now
  );

  v_merged_stage_data := COALESCE(v_existing_stage.stage_data, '{}'::jsonb)
    || v_typed_settlement
    || jsonb_build_object(
      'customs_duties_settlement', v_typed_settlement,
      'checklist', v_checklist
    );

  v_stage_ref := COALESCE(
    CASE WHEN v_mode = 'customer_paid_direct' THEN v_direct_ref ELSE COALESCE(v_coll_ref, v_out_ref) END,
    v_existing_stage.reference_number
  );

  v_stage_outcome := CASE
    WHEN p_target_status = 'completed'
      THEN 'تمت التسوية المالية الكاملة وتغطية الالتزامات الجمركية ومستحقات OUT عبر دفتر الأستاذ المالي'
    WHEN v_summary.outstanding_balance_to_out > 0
      THEN 'بانتظار تحصيل الرصيد المتبقي لشركة OUT (' || v_summary.outstanding_balance_to_out::text || ' ج.م)'
    WHEN v_summary.remaining_customs_obligation > 0
      THEN 'بانتظار استكمال سداد الرسوم الجمركية (' || v_summary.remaining_customs_obligation::text || ' ج.م)'
    ELSE COALESCE(v_existing_stage.outcome, 'تم تحديث بيانات التسوية في دفتر الأستاذ المالي')
  END;

  v_from_status := COALESCE(v_existing_stage.status, 'pending');

  -- 13. Upsert Stage 9 row (triggers enforce_customs_stage_guards() — any financial gate failure rolls back EVERYTHING!)
  INSERT INTO public.shipment_customs_stages (
    shipment_id,
    stage_key,
    stage_order,
    status,
    is_applicable,
    expected_role,
    role_confirmed,
    outcome,
    reference_number,
    notes,
    rejection_or_delay_reason,
    stage_data,
    completed_at,
    completed_by,
    updated_at,
    updated_by
  )
  VALUES (
    p_shipment_id,
    'stage_9_fees_payments',
    10,
    p_target_status,
    true,
    'admin',
    true,
    v_stage_outcome,
    v_stage_ref,
    NULLIF(btrim(COALESCE(p_notes, '')), ''),
    NULLIF(btrim(COALESCE(p_rejection_or_delay_reason, '')), ''),
    v_merged_stage_data,
    CASE WHEN p_target_status = 'completed' THEN v_now ELSE NULL END,
    CASE WHEN p_target_status = 'completed' THEN v_actor_id ELSE NULL END,
    v_now,
    v_actor_id
  )
  ON CONFLICT (shipment_id, stage_key) DO UPDATE SET
    status = EXCLUDED.status,
    is_applicable = true,
    outcome = EXCLUDED.outcome,
    reference_number = EXCLUDED.reference_number,
    notes = COALESCE(EXCLUDED.notes, public.shipment_customs_stages.notes),
    rejection_or_delay_reason = EXCLUDED.rejection_or_delay_reason,
    stage_data = EXCLUDED.stage_data,
    completed_at = CASE
      WHEN EXCLUDED.status = 'completed' THEN COALESCE(public.shipment_customs_stages.completed_at, v_now)
      WHEN EXCLUDED.status IN ('pending', 'in_progress', 'awaiting_external_response') THEN NULL
      ELSE public.shipment_customs_stages.completed_at
    END,
    completed_by = CASE
      WHEN EXCLUDED.status = 'completed' THEN COALESCE(public.shipment_customs_stages.completed_by, v_actor_id)
      WHEN EXCLUDED.status IN ('pending', 'in_progress', 'awaiting_external_response') THEN NULL
      ELSE public.shipment_customs_stages.completed_by
    END,
    updated_at = v_now,
    updated_by = v_actor_id
  RETURNING updated_at INTO v_saved_stage_updated_at;

  -- 14. Record audit trail entry
  INSERT INTO public.shipment_customs_stage_history (
    shipment_id,
    stage_key,
    action,
    from_status,
    to_status,
    outcome,
    reference_number,
    notes,
    metadata,
    performed_by
  )
  VALUES (
    p_shipment_id,
    'stage_9_fees_payments',
    CASE WHEN p_target_status = 'completed' THEN 'completed' ELSE 'status_updated' END,
    v_from_status,
    p_target_status,
    v_stage_outcome,
    v_stage_ref,
    COALESCE(NULLIF(btrim(COALESCE(p_notes, '')), ''), NULLIF(btrim(COALESCE(p_rejection_or_delay_reason, '')), '')),
    jsonb_build_object(
      'settlement_mode', v_mode,
      'assessed_customs_obligation', v_summary.assessed_customs_obligation,
      'total_customs_covered', v_summary.total_customs_covered,
      'confirmed_out_service_fee', v_summary.confirmed_out_service_fee,
      'total_customer_receivable_to_out', v_summary.total_customer_receivable_to_out,
      'total_received_by_out', v_summary.total_received_by_out,
      'outstanding_balance_to_out', v_summary.outstanding_balance_to_out
    ),
    v_actor_id
  );

  -- 15. Auto-activate Stage 10 when Stage 9 completes
  IF p_target_status = 'completed' THEN
    SELECT * INTO v_next_stage
    FROM public.shipment_customs_stages
    WHERE shipment_id = p_shipment_id
      AND stage_key = 'stage_10_clearance_release';
    v_has_next_stage := FOUND;

    IF NOT v_has_next_stage OR v_next_stage.status = 'pending' THEN
      INSERT INTO public.shipment_customs_stages (
        shipment_id,
        stage_key,
        stage_order,
        status,
        is_applicable,
        expected_role,
        role_confirmed,
        stage_data,
        updated_at,
        updated_by
      )
      VALUES (
        p_shipment_id,
        'stage_10_clearance_release',
        11,
        'in_progress',
        true,
        'admin',
        true,
        COALESCE(v_next_stage.stage_data, '{}'::jsonb) || jsonb_build_object(
          'activated_at', v_now,
          'target_completion_at', v_now + interval '24 hours',
          'target_duration_hours', 24,
          'waiting_reason', 'بانتظار استصدار إذن الإفراج الجمركي وخروج الشحنة'
        ),
        v_now,
        v_actor_id
      )
      ON CONFLICT (shipment_id, stage_key) DO UPDATE SET
        status = 'in_progress',
        stage_data = EXCLUDED.stage_data,
        updated_at = v_now,
        updated_by = v_actor_id;

      INSERT INTO public.shipment_customs_stage_history (
        shipment_id,
        stage_key,
        action,
        from_status,
        to_status,
        notes,
        performed_by
      )
      VALUES (
        p_shipment_id,
        'stage_10_clearance_release',
        'stage_activated',
        COALESCE(v_next_stage.status, 'pending'),
        'in_progress',
        'تم تفعيل المرحلة تلقائياً إثر اكتمال «الرسوم الجمركية والمدفوعات».',
        v_actor_id
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'summary', to_jsonb(v_summary),
    'stage_status', p_target_status,
    'stage_updated_at', v_saved_stage_updated_at
  );
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.save_stage9_settlement_atomic(
  uuid, text, text, numeric, numeric, text, numeric, text, text, text, text, text, timestamptz
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.save_stage9_settlement_atomic(
  uuid, text, text, numeric, numeric, text, numeric, text, text, text, text, text, timestamptz
) TO authenticated;

COMMIT;
