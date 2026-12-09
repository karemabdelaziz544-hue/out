/**
 * Stage 09 Financial Settlement Orchestrator
 *
 * Bridges Stage 09 (`stage_9_fees_payments`) UI saves directly to the
 * authoritative Migration 0019 Financial Ledger (`shipment_customs_obligations`
 * and `shipment_financial_transactions`) while preserving what was typed in
 * `stage_data`.
 *
 * Guarantees:
 * - Single-transaction execution via `public.save_stage9_settlement_atomic`
 *   when Migration `0024_stage9_atomic_settlement_rpc.sql` is installed.
 * - Automatic idempotent fallback using the existing financial ledger actions
 *   (with compensating reversal on mid-flight error) when the RPC is not yet
 *   present in the database schema cache (`PGRST202` / `42883`).
 * - Idempotency: saving identical values twice makes zero duplicate ledger writes.
 * - Editable amounts/references: editing a previously recorded amount reverses
 *   the stale posted entry and posts the corrected amount cleanly.
 * - Never reports success when any ledger write fails.
 */

import { randomUUID } from "node:crypto";
import type { CustomsStageStatus } from "@/types/journey";
import type {
  FinancialPaymentMethod,
  ShipmentCustomsObligationRow,
  ShipmentFinancialSummary,
  ShipmentFinancialSummaryRaw,
  ShipmentFinancialTransactionRow,
} from "@/types/financial";
import {
  fromPiastres,
  normalizeFinancialSummaryRaw,
  toPiastres,
} from "./financial-calculations";
import {
  getShipmentFinancialSummaryQuery,
  type SupabaseServerClientLike,
  type VerifiedFinancialActor,
} from "./financial-queries";
import {
  createCustomsObligationAction,
  recordCustomerPaymentToOutAction,
  recordOutDisbursementAction,
  reverseFinancialTransactionAction,
  updateCustomsObligationAction,
} from "./financial-actions";

export type Stage9SettlementMode = "paid_by_out" | "customer_paid_direct";

export interface Stage9SettlementInput {
  settlementMode: Stage9SettlementMode;
  assessedAmount: number | null;
  paidByOutAmount: number | null;
  outPaymentReference: string | null;
  collectedFromCustomer: number | null;
  customerCollectionReference: string | null;
  directPaymentReference: string | null;
  paymentMethod: FinancialPaymentMethod;
  hasAnySubmittedField: boolean;
}

export interface ParsedStage9SettlementResult {
  valid: boolean;
  input?: Stage9SettlementInput;
  error?: string;
}

function parseOptionalNonNegativeAmount(
  raw: unknown,
  fieldLabelAr: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  const str = String(raw).trim();
  if (str === "") {
    return { ok: true, value: null };
  }
  try {
    const piastres = toPiastres(str, {
      fieldName: fieldLabelAr,
      allowNegative: false,
      allowZero: true,
    });
    return { ok: true, value: fromPiastres(piastres) };
  } catch {
    return {
      ok: false,
      error: `قيمة «${fieldLabelAr}» غير صالحة؛ يجب أن تكون رقماً موجباً أو صفراً.`,
    };
  }
}

function readCleanString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const VALID_PAYMENT_METHODS = new Set<FinancialPaymentMethod>([
  "bank_transfer",
  "nafeza_epay",
  "instapay",
  "cash",
  "cheque",
  "pos_card",
  "other",
]);

/**
 * Extracts and validates Stage 09 settlement fields from FormData and/or stage_data JSON.
 */
export function parseStage9SettlementInput(
  formData: FormData,
  stageData: Record<string, unknown>,
): ParsedStage9SettlementResult {
  const nested =
    stageData.customs_duties_settlement &&
    typeof stageData.customs_duties_settlement === "object"
      ? (stageData.customs_duties_settlement as Record<string, unknown>)
      : {};

  const pick = (keys: string[]): unknown => {
    for (const k of keys) {
      const fromFd = formData.get(k);
      if (fromFd !== null && String(fromFd).trim() !== "") return String(fromFd);
    }
    for (const k of keys) {
      if (nested[k] !== undefined && nested[k] !== null && String(nested[k]).trim() !== "") {
        return nested[k];
      }
      if (
        stageData[k] !== undefined &&
        stageData[k] !== null &&
        String(stageData[k]).trim() !== ""
      ) {
        return stageData[k];
      }
    }
    return null;
  };

  const hasAnyKey = [
    "assessed_customs_amount",
    "duties_amount",
    "settlement_status",
    "amount_paid_by_out",
    "out_payment_reference",
    "amount_collected_from_customer",
    "collected_from_customer",
    "customer_collection_reference",
    "customer_direct_payment_reference",
  ].some(
    (k) =>
      formData.has(k) ||
      Object.prototype.hasOwnProperty.call(nested, k) ||
      Object.prototype.hasOwnProperty.call(stageData, k),
  );

  const rawMode = readCleanString(pick(["settlement_status"]));
  const settlementMode: Stage9SettlementMode =
    rawMode === "customer_paid_direct" ? "customer_paid_direct" : "paid_by_out";

  const assessedParsed = parseOptionalNonNegativeAmount(
    pick(["assessed_customs_amount", "duties_amount"]),
    "إجمالي الرسوم الجمركية المقررة",
  );
  if (!assessedParsed.ok) return { valid: false, error: assessedParsed.error };

  const paidByOutParsed = parseOptionalNonNegativeAmount(
    pick(["amount_paid_by_out"]),
    "المبلغ المسدد من OUT",
  );
  if (!paidByOutParsed.ok) return { valid: false, error: paidByOutParsed.error };

  const collectedParsed = parseOptionalNonNegativeAmount(
    pick(["amount_collected_from_customer", "collected_from_customer"]),
    "المبلغ المحصل من العميل",
  );
  if (!collectedParsed.ok) return { valid: false, error: collectedParsed.error };

  const outPaymentReference = readCleanString(pick(["out_payment_reference"]));
  const customerCollectionReference = readCleanString(
    pick(["customer_collection_reference"]),
  );
  const directPaymentReference = readCleanString(
    pick(["customer_direct_payment_reference"]),
  );

  const rawPaymentMethod = readCleanString(pick(["payment_method"]));
  const paymentMethod: FinancialPaymentMethod =
    rawPaymentMethod && VALID_PAYMENT_METHODS.has(rawPaymentMethod as FinancialPaymentMethod)
      ? (rawPaymentMethod as FinancialPaymentMethod)
      : "bank_transfer";

  const assessedAmount = assessedParsed.value;
  const paidByOutAmount = settlementMode === "paid_by_out" ? paidByOutParsed.value : null;
  const collectedFromCustomer = collectedParsed.value;

  // Cross-field validation
  if (settlementMode === "paid_by_out" && paidByOutAmount !== null && paidByOutAmount > 0) {
    if (assessedAmount === null || assessedAmount <= 0) {
      return {
        valid: false,
        error: "يرجى إدخال إجمالي الرسوم الجمركية المقررة قبل تسجيل المبلغ المسدد من OUT.",
      };
    }
    if (toPiastres(paidByOutAmount) > toPiastres(assessedAmount)) {
      return {
        valid: false,
        error: `المبلغ المسدد من OUT للجمارك (${paidByOutAmount.toLocaleString("ar-EG")} ج.م) لا يمكن أن يتجاوز قيمة المطالبة الجمركية المقررة (${assessedAmount.toLocaleString("ar-EG")} ج.م).`,
      };
    }
    if (!outPaymentReference || outPaymentReference.length < 2) {
      return {
        valid: false,
        error: "يرجى إدخال مرجع سداد OUT للجمارك (حرفان على الأقل) لتوثيق السداد في دفتر الأستاذ.",
      };
    }
  }

  if (settlementMode === "customer_paid_direct" && directPaymentReference !== null) {
    if (assessedAmount === null || assessedAmount <= 0) {
      return {
        valid: false,
        error: "يرجى إدخال إجمالي الرسوم الجمركية المقررة عند تسجيل إيصال السداد المباشر.",
      };
    }
    if (directPaymentReference.length < 2) {
      return {
        valid: false,
        error: "رقم إيصال السداد المباشر الرسمي يجب أن يكون حرفين على الأقل.",
      };
    }
  }

  if (collectedFromCustomer !== null && collectedFromCustomer > 0) {
    if (!customerCollectionReference || customerCollectionReference.length < 2) {
      return {
        valid: false,
        error: "يرجى إدخال مرجع تحصيل العميل (حرفان على الأقل) لتوثيق دفعة التحصيل في دفتر الأستاذ.",
      };
    }
  }

  return {
    valid: true,
    input: {
      settlementMode,
      assessedAmount,
      paidByOutAmount,
      outPaymentReference,
      collectedFromCustomer,
      customerCollectionReference,
      directPaymentReference,
      paymentMethod,
      hasAnySubmittedField: hasAnyKey,
    },
  };
}

/**
 * Builds the preserved typed-input snapshot for `stage_9_fees_payments.stage_data`.
 * Kept strictly as a record of what was typed; the Financial Ledger remains authoritative.
 */
export function buildPreservedStage9TypedData(
  input: Stage9SettlementInput,
  summary: ShipmentFinancialSummary | null,
  nowIso: string,
): Record<string, unknown> {
  const derivedSettlementStatus =
    input.settlementMode === "customer_paid_direct"
      ? "customer_paid_direct"
      : summary?.is_financial_settlement_complete
      ? "settled_completely"
      : summary && summary.outstanding_balance_to_out > 0 && (input.paidByOutAmount ?? 0) > 0
      ? "paid_by_out_awaiting_customer"
      : "paid_by_out";

  const snapshot: Record<string, unknown> = {
    assessed_customs_amount:
      input.assessedAmount !== null && input.assessedAmount > 0 ? input.assessedAmount : null,
    settlement_status: derivedSettlementStatus,
    amount_paid_by_out:
      input.settlementMode === "paid_by_out" &&
      input.paidByOutAmount !== null &&
      input.paidByOutAmount > 0
        ? input.paidByOutAmount
        : null,
    duties_paid_by_out:
      input.settlementMode === "paid_by_out" && (input.paidByOutAmount ?? 0) > 0,
    out_payment_reference: input.outPaymentReference,
    amount_collected_from_customer:
      input.collectedFromCustomer !== null && input.collectedFromCustomer > 0
        ? input.collectedFromCustomer
        : null,
    customer_collection_reference: input.customerCollectionReference,
    customer_direct_payment_reference: input.directPaymentReference,
    recorded_at: nowIso,
  };

  return {
    ...snapshot,
    customs_duties_settlement: snapshot,
  };
}

export interface SyncStage9SettlementParams {
  supabase: SupabaseServerClientLike;
  actor: VerifiedFinancialActor;
  shipmentId: string;
  targetStatus: CustomsStageStatus;
  input: Stage9SettlementInput;
  notes: string | null;
  rejectionOrDelayReason: string | null;
  expectedUpdatedAt: string | null;
  /** Skip RPC attempt in unit tests that mock direct table operations only */
  skipAtomicRpc?: boolean;
}

export interface SyncStage9SettlementResult {
  success: boolean;
  /** True when the atomic PostgreSQL RPC completed BOTH the ledger writes AND stage row upsert in one DB transaction */
  handledStageUpdateAtomically?: boolean;
  summary?: ShipmentFinancialSummary | null;
  error?: string;
}

function isRpcNotInstalledError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "");
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("save_stage9_settlement_atomic") && msg.includes("Could not find the function")
  );
}

function mapAtomicRpcError(err: { code?: string; message?: string } | null | undefined): string {
  const msg = String(err?.message || "");
  const knownPrefixes = [
    "UNAUTHORIZED_FINANCIAL_ACCESS:",
    "VALIDATION_ERROR:",
    "CONCURRENCY_CONFLICT:",
    "CUSTOMS_OBLIGATION_OVERALLOCATION:",
    "CUSTOMS_OBLIGATION_BELOW_COVERED:",
    "OBLIGATION_NOT_FOUND:",
    "FINANCIAL_GATE_UNCONFIRMED_FINAL_PRICE:",
    "FINANCIAL_GATE_MISSING_CUSTOMS_ASSESSMENT:",
    "FINANCIAL_GATE_UNVERIFIED_CUSTOMS_PAYMENT:",
    "FINANCIAL_GATE_INCOMPLETE_CUSTOMS_COVERAGE:",
    "FINANCIAL_GATE_OUTSTANDING_BALANCE:",
    "FINANCIAL_GATE_OVERPAYMENT_UNSETTLED:",
    "FINANCIAL_GATE_NOT_SETTLED:",
  ];

  for (const prefix of knownPrefixes) {
    const idx = msg.indexOf(prefix);
    if (idx !== -1) {
      return msg.slice(idx + prefix.length).trim();
    }
  }

  if (msg.includes("idx_uq_financial_tx_active_reference")) {
    return "رقم المرجع / الإيصال المالي مسجل مسبقاً لحركة نشطة من نفس الفئة على هذه الشحنة.";
  }

  return "تعذر حفظ بيانات التسوية في دفتر الأستاذ المالي. يرجى التحقق من المبالغ والمراجع والمحاولة مجدداً.";
}

function sameRef(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
}

/**
 * Synchronizes Stage 09 settlement inputs into the authoritative Financial Ledger.
 *
 * 1. First attempts `public.save_stage9_settlement_atomic` (single PostgreSQL transaction).
 * 2. If Migration 0024 is not yet applied (`PGRST202`/`42883`), runs the exact same
 *    idempotent reconciliation via the existing financial ledger actions with
 *    compensating rollback on mid-flight errors so partial failures never succeed silently.
 */
export async function syncStage9SettlementToLedger(
  params: SyncStage9SettlementParams,
): Promise<SyncStage9SettlementResult> {
  const {
    supabase,
    actor,
    shipmentId,
    targetStatus,
    input,
    notes,
    rejectionOrDelayReason,
    expectedUpdatedAt,
    skipAtomicRpc = false,
  } = params;

  if (actor.role !== "admin") {
    return {
      success: false,
      error: "حفظ وتسوية المرحلة التاسعة مقصور على مدير النظام (Admin) فقط.",
    };
  }

  // ── Path 1: Single-Transaction PostgreSQL RPC (Migration 0024) ──
  if (!skipAtomicRpc && typeof supabase.rpc === "function") {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "save_stage9_settlement_atomic",
      {
        p_shipment_id: shipmentId,
        p_target_status: targetStatus,
        p_settlement_mode: input.settlementMode,
        p_assessed_amount: input.assessedAmount,
        p_paid_by_out_amount: input.paidByOutAmount,
        p_out_payment_reference: input.outPaymentReference,
        p_collected_from_customer: input.collectedFromCustomer,
        p_customer_collection_reference: input.customerCollectionReference,
        p_direct_payment_reference: input.directPaymentReference,
        p_payment_method: input.paymentMethod,
        p_notes: notes,
        p_rejection_or_delay_reason: rejectionOrDelayReason,
        p_expected_updated_at: expectedUpdatedAt,
      },
    );

    if (!rpcErr && rpcData) {
      const rawSummary = (rpcData as { summary?: ShipmentFinancialSummaryRaw })?.summary;
      const summary = rawSummary ? normalizeFinancialSummaryRaw(rawSummary) : null;
      return {
        success: true,
        handledStageUpdateAtomically: true,
        summary,
      };
    }

    if (rpcErr && !isRpcNotInstalledError(rpcErr)) {
      return {
        success: false,
        error: mapAtomicRpcError(rpcErr),
      };
    }
  }

  // ── Path 2: Idempotent Ledger Reconciliation Fallback (pre-Migration 0024) ──
  const ctx = { supabase, actor };
  const newlyPostedTxIds: string[] = [];

  const rollbackNewlyPostedTxs = async () => {
    for (let i = newlyPostedTxIds.length - 1; i >= 0; i--) {
      const txId = newlyPostedTxIds[i];
      await reverseFinancialTransactionAction(
        {
          shipment_id: shipmentId,
          transaction_id: txId,
          reversal_reason: "تراجع تلقائي بسبب فشل خطوة لاحقة في حفظ تسوية المرحلة التاسعة",
          idempotency_key: `stage9_rollback_${txId}_${randomUUID()}`,
        },
        ctx,
      );
    }
  };

  // Load existing active primary obligation & active posted transactions
  const [obligationsRes, txsRes] = await Promise.all([
    supabase
      .from("shipment_customs_obligations")
      .select("*")
      .eq("shipment_id", shipmentId),
    supabase
      .from("shipment_financial_transactions")
      .select("*")
      .eq("shipment_id", shipmentId),
  ]);

  if (obligationsRes.error || txsRes.error) {
    return {
      success: false,
      error: "تعذر قراءة بيانات دفتر الأستاذ المالي الحالية للشحنة قبل الحفظ.",
    };
  }

  const activePrimaryObligation =
    ((obligationsRes.data || []) as ShipmentCustomsObligationRow[]).find(
      (o) => o.claim_type === "primary_assessment" && o.status !== "cancelled",
    ) || null;

  const allTxs = (txsRes.data || []) as ShipmentFinancialTransactionRow[];
  const activeCustomsTxs = allTxs.filter(
    (t) =>
      t.entry_status === "posted" &&
      t.direction === 1 &&
      !t.is_reversed &&
      t.entry_type === "customs_duties" &&
      (t.entry_category === "out_disbursement" ||
        t.entry_category === "customer_direct_customs_payment"),
  );
  const activeCollectionTxs = allTxs.filter(
    (t) =>
      t.entry_status === "posted" &&
      t.direction === 1 &&
      !t.is_reversed &&
      t.entry_category === "customer_payment_to_out",
  );

  // Desired customs-covering payment target
  const assessedPiastres = input.assessedAmount ? toPiastres(input.assessedAmount, { allowZero: true }) : 0;
  const paidByOutPiastres =
    input.settlementMode === "paid_by_out" && input.paidByOutAmount
      ? toPiastres(input.paidByOutAmount, { allowZero: true })
      : 0;
  const collectedPiastres = input.collectedFromCustomer
    ? toPiastres(input.collectedFromCustomer, { allowZero: true })
    : 0;

  const desiredCustomsTarget =
    input.settlementMode === "paid_by_out" && paidByOutPiastres > 0 && input.outPaymentReference
      ? {
          category: "out_disbursement" as const,
          piastres: paidByOutPiastres,
          amount: fromPiastres(paidByOutPiastres),
          ref: input.outPaymentReference,
        }
      : input.settlementMode === "customer_paid_direct" &&
        assessedPiastres > 0 &&
        input.directPaymentReference
      ? {
          category: "customer_direct_customs_payment" as const,
          piastres: assessedPiastres,
          amount: fromPiastres(assessedPiastres),
          ref: input.directPaymentReference,
        }
      : null;

  // Step A: Check idempotency of customs-covering transaction
  const customsTxMatches = desiredCustomsTarget
    ? activeCustomsTxs.length === 1 &&
      activeCustomsTxs[0].entry_category === desiredCustomsTarget.category &&
      toPiastres(activeCustomsTxs[0].amount) === desiredCustomsTarget.piastres &&
      sameRef(activeCustomsTxs[0].reference_number, desiredCustomsTarget.ref)
    : activeCustomsTxs.length === 0;

  // Reverse outdated customs-covering transactions FIRST (allows lowering assessed_amount & reusing ref)
  if (!customsTxMatches) {
    for (const oldTx of activeCustomsTxs) {
      const revRes = await reverseFinancialTransactionAction(
        {
          shipment_id: shipmentId,
          transaction_id: oldTx.id,
          reversal_reason: "تعديل بيانات سداد الرسوم الجمركية في تسوية المرحلة التاسعة",
          idempotency_key: `stage9_rev_customs_${oldTx.id}_${randomUUID()}`,
        },
        ctx,
      );
      if (!revRes.success) {
        return {
          success: false,
          error: revRes.error || "تعذر عكس قيد السداد الجمركي السابق لتحديث المبلغ.",
        };
      }
    }
  }

  // Step B: Create or update primary customs obligation
  let obligationId: string | null = activePrimaryObligation?.id || null;
  if (assessedPiastres > 0) {
    const assessedFormatted = fromPiastres(assessedPiastres);
    if (activePrimaryObligation) {
      if (toPiastres(activePrimaryObligation.assessed_amount) !== assessedPiastres) {
        const updRes = await updateCustomsObligationAction(
          {
            obligation_id: activePrimaryObligation.id,
            shipment_id: shipmentId,
            assessed_amount: assessedFormatted,
          },
          ctx,
        );
        if (!updRes.success || !updRes.data) {
          return {
            success: false,
            error: updRes.error || "تعذر تحديث قيمة المطالبة الجمركية في دفتر الأستاذ.",
          };
        }
        obligationId = updRes.data.id;
      }
    } else {
      const createRes = await createCustomsObligationAction(
        {
          shipment_id: shipmentId,
          claim_type: "primary_assessment",
          assessed_amount: assessedFormatted,
          notes: "مطالبة جمركية مسجلة من شاشة تسوية المرحلة التاسعة",
        },
        ctx,
      );
      if (!createRes.success || !createRes.data) {
        return {
          success: false,
          error: createRes.error || "تعذر إنشاء سجل المطالبة الجمركية في دفتر الأستاذ.",
        };
      }
      obligationId = createRes.data.id;
    }
  }

  // Step C: Post new customs-covering transaction if changed
  if (!customsTxMatches && desiredCustomsTarget) {
    if (!obligationId) {
      return {
        success: false,
        error: "تعذر ربط السداد الجمركي بسجل المطالبة الجمركية.",
      };
    }

    if (desiredCustomsTarget.category === "out_disbursement") {
      const disbRes = await recordOutDisbursementAction(
        {
          shipment_id: shipmentId,
          entry_type: "customs_duties",
          customs_obligation_id: obligationId,
          amount: desiredCustomsTarget.amount,
          is_billable_to_customer: true,
          customer_visible: true,
          payment_method: input.paymentMethod,
          reference_number: desiredCustomsTarget.ref,
          recipient_or_counterparty: "مصلحة الجمارك المصرية",
          description: "سداد رسوم جمركية بواسطة OUT بالنيابة (المرحلة التاسعة)",
          idempotency_key: `stage9_out_customs_${shipmentId}_${randomUUID()}`,
        },
        ctx,
      );
      if (!disbRes.success || !disbRes.data) {
        return {
          success: false,
          error: disbRes.error || "تعذر تسجيل سداد OUT للرسوم الجمركية في دفتر الأستاذ.",
        };
      }
      newlyPostedTxIds.push(disbRes.data.id);
    } else {
      // Admin-verified direct customer customs payment (immediately posted & customer-visible per 0019 constraints)
      const nowIso = new Date().toISOString();
      const { data: insertedDirect, error: directErr } = await supabase
        .from("shipment_financial_transactions")
        .insert({
          shipment_id: shipmentId,
          customs_obligation_id: obligationId,
          entry_category: "customer_direct_customs_payment",
          entry_type: "customs_duties",
          entry_status: "posted",
          direction: 1,
          amount: desiredCustomsTarget.amount,
          allocated_customs_amount: desiredCustomsTarget.amount,
          currency: "EGP",
          is_billable_to_customer: false,
          customer_visible: true,
          payment_method: input.paymentMethod,
          reference_number: desiredCustomsTarget.ref,
          recipient_or_counterparty: "مصلحة الجمارك المصرية",
          transaction_date: nowIso,
          description: "سداد جمركي مباشر من العميل لمصلحة الجمارك (معتمد في المرحلة التاسعة)",
          idempotency_key: `stage9_direct_customs_${shipmentId}_${randomUUID()}`,
          created_by: actor.id,
          verified_by: actor.id,
          verified_at: nowIso,
        })
        .select("*")
        .single();

      if (directErr || !insertedDirect) {
        return {
          success: false,
          error: mapAtomicRpcError(directErr),
        };
      }
      newlyPostedTxIds.push((insertedDirect as ShipmentFinancialTransactionRow).id);
    }
  }

  // Step D: Reconcile customer collection (`customer_payment_to_out`) idempotently
  const collectionMatches =
    collectedPiastres > 0
      ? activeCollectionTxs.length === 1 &&
        toPiastres(activeCollectionTxs[0].amount) === collectedPiastres &&
        sameRef(activeCollectionTxs[0].reference_number, input.customerCollectionReference)
      : activeCollectionTxs.length === 0;

  if (!collectionMatches) {
    for (const oldColl of activeCollectionTxs) {
      const revRes = await reverseFinancialTransactionAction(
        {
          shipment_id: shipmentId,
          transaction_id: oldColl.id,
          reversal_reason: "تعديل مبلغ أو مرجع التحصيل من العميل في تسوية المرحلة التاسعة",
          idempotency_key: `stage9_rev_coll_${oldColl.id}_${randomUUID()}`,
        },
        ctx,
      );
      if (!revRes.success) {
        await rollbackNewlyPostedTxs();
        return {
          success: false,
          error: revRes.error || "تعذر عكس قيد التحصيل السابق من العميل لتحديث المبلغ.",
        };
      }
    }

    if (collectedPiastres > 0 && input.customerCollectionReference) {
      const collRes = await recordCustomerPaymentToOutAction(
        {
          shipment_id: shipmentId,
          entry_type: targetStatus === "completed" ? "final_settlement" : "customer_installment",
          amount: fromPiastres(collectedPiastres),
          payment_method: input.paymentMethod,
          reference_number: input.customerCollectionReference,
          description: "تحصيل مستحقات من العميل لصالح OUT (المرحلة التاسعة)",
          idempotency_key: `stage9_coll_${shipmentId}_${randomUUID()}`,
        },
        ctx,
      );
      if (!collRes.success || !collRes.data) {
        await rollbackNewlyPostedTxs();
        return {
          success: false,
          error: collRes.error || "تعذر تسجيل دفعة التحصيل من العميل في دفتر الأستاذ.",
        };
      }
      newlyPostedTxIds.push(collRes.data.id);
    }
  }

  // Step E: Fetch freshly updated authoritative financial summary
  const summaryRes = await getShipmentFinancialSummaryQuery(shipmentId, ctx);
  if (!summaryRes.success || !summaryRes.data) {
    return {
      success: false,
      error:
        summaryRes.error ||
        "تم ترحيل القيود لكن تعذر قراءة الملخص المالي المحدث للتحقق من التسوية.",
    };
  }

  return {
    success: true,
    handledStageUpdateAtomically: false,
    summary: summaryRes.data,
  };
}
