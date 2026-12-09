/**
 * Centralized Real-State Stage Checklist Derivation & Gate Validation
 *
 * Single source of truth used by:
 * 1. `journey-actions.ts` (`updateCustomsStageAction`) — completion gate & DB persistence
 * 2. `journey-queries.ts` (`getShipmentCustomsJourneyInternal`) — live stage reads
 * 3. `canonical-journey-adapter.ts` (`buildAuthoritativeTenStageJourney`) — admin sheet display
 *
 * Design invariants:
 * - Hard verifiable requirements (final 4 documents approved, valid Form 46 recorded &
 *   confirmed, 19-digit ACID, customer pricing approval, regulatory approvals, financial
 *   ledger settlement, release permit number) are ALWAYS derived from real workflow state,
 *   never from stale stored `stage_data.checklist` `"pending"` flags.
 * - Operational attestation items on field/processing stages (Stages 05, 06, 07, 08, and
 *   Stage 06 regulatory procedures without individual rows) auto-tick from real form fields
 *   or when the authorized operator completes the stage, while honoring explicit `"blocked"`
 *   or `"needs_correction"` flags.
 * - What the admin sheet shows IS literally the exact checklist evaluated by the gate.
 */

import {
  CUSTOMS_STAGE_DEFINITIONS,
  computeCustomsOutstandingBalance,
  type CustomsDutiesSettlementData,
  type CustomsStageKey,
  type ShipmentRegulatoryProcedure,
  type StageChecklistItemState,
  type UnifiedJourneyStageChecklistItem,
} from "@/types/journey";
import {
  FINAL_SHIPMENT_DOCUMENT_TYPES,
  matchFinalDocumentType,
  type FinalShipmentDocumentType,
} from "@/types";
import type { ShipmentFinancialSummary } from "@/types/financial";
import type { EffectiveForm46Result } from "./workflow-rules";
import { isValidAcidNumber } from "./acid-validation";
import { validateForm46Number } from "./form46-validation";

const PRELIMINARY_INVOICE_TYPES = new Set([
  "commercial_invoice",
  "proforma_invoice",
  "invoice",
  "فاتورة مبدئية",
  "الفاتورة التجارية",
]);

const FINAL_DOC_LABELS_AR: Record<FinalShipmentDocumentType, string> = {
  commercial_invoice: "الفاتورة التجارية",
  packing_list: "بيان العبوة",
  bill_of_lading: "بوليصة الشحن",
  certificate_of_origin: "شهادة المنشأ",
};

export interface DerivedChecklistItem extends StageChecklistItemState {
  detail?: string | null;
}

export interface StageChecklistDerivationContext {
  shipment?: {
    status?: string | null;
    goods_description?: string | null;
    country_of_origin?: string | null;
    port_of_arrival?: string | null;
    goods_category?: string | null;
    classification_reviewed_at?: string | null;
  } | null;
  pricing?: {
    status?: string | null;
    estimated_min_price?: number | null;
    estimated_max_price?: number | null;
    final_price?: number | null;
    customer_approved_at?: string | null;
  } | null;
  /** True when a price was already approved earlier (so a later price revision never reopens Stage 02) */
  hasPriorPriceApproval?: boolean;
  acid?: {
    status?: string | null;
    acid_number?: string | null;
  } | null;
  documents?: Array<{
    document_type?: string | null;
    status?: string | null;
  }>;
  /** Optional pre-computed map of canonical FinalShipmentDocumentType -> status */
  documentStatuses?: Map<string, string>;
  /** Optional pre-computed preliminary invoice flags */
  isPreliminaryInvoiceUploaded?: boolean;
  isPreliminaryInvoiceApproved?: boolean;
  /** Current or target stage status */
  stageStatus?: string | null;
  /** Current or candidate stage reference_number */
  referenceNumber?: string | null;
  /** Current or candidate stage outcome */
  outcome?: string | null;
  /** Current or candidate stage notes */
  notes?: string | null;
  /** Current or candidate stage_data */
  stageData?: Record<string, unknown> | null;
  /** Effective Form 46 status (including legacy/historical satisfaction) */
  effectiveForm46?: EffectiveForm46Result | null;
  /** Registered regulatory procedures (stage_4_type_procedures) */
  regulatoryProcedures?: ShipmentRegulatoryProcedure[];
  /** Authoritative Migration 0019 financial summary (stage_9_fees_payments) */
  financialSummary?: ShipmentFinancialSummary | null;
  /** True when the authoritative Stage 9 financial gate has already passed */
  isFinancialGateSatisfied?: boolean;
  /** True for legacy terminal shipments exempt from Migration 0019 financial gate */
  isLegacyTerminalExempt?: boolean;
  /** Existing persisted checklist entries (used only for metadata & explicit manual blocks) */
  existingChecklist?: Array<Record<string, unknown>> | null;
  /** True when validating/persisting a stage completion transition (`targetStatus === 'completed'`) */
  isCompleting?: boolean;
  /** Optional actor metadata for stamping newly completed items */
  actor?: { id?: string | null; fullName?: string | null } | null;
  /** Optional timestamp override */
  nowIso?: string;
}

export interface ChecklistGateValidationResult {
  valid: boolean;
  blockingItem?: DerivedChecklistItem;
  error?: string;
}

function getFinalDocStatuses(
  ctx: StageChecklistDerivationContext,
): Map<FinalShipmentDocumentType, string> {
  const result = new Map<FinalShipmentDocumentType, string>();

  if (ctx.documentStatuses) {
    for (const docType of FINAL_SHIPMENT_DOCUMENT_TYPES) {
      const st = ctx.documentStatuses.get(docType);
      if (st) result.set(docType, st);
    }
  }

  if (Array.isArray(ctx.documents)) {
    for (const d of ctx.documents) {
      const matched = matchFinalDocumentType(d.document_type);
      if (matched && d.status && !result.has(matched)) {
        result.set(matched, d.status);
      }
    }
  }

  return result;
}

function evaluateFinalDocumentsReadiness(ctx: StageChecklistDerivationContext): {
  approvedCount: number;
  allApproved: boolean;
  missingOrUnapprovedLabels: string[];
  detail: string;
} {
  const statusMap = getFinalDocStatuses(ctx);
  let approvedCount = 0;
  const missingOrUnapprovedLabels: string[] = [];

  for (const docType of FINAL_SHIPMENT_DOCUMENT_TYPES) {
    const st = statusMap.get(docType);
    if (st === "approved") {
      approvedCount++;
    } else {
      missingOrUnapprovedLabels.push(FINAL_DOC_LABELS_AR[docType]);
    }
  }

  const allApproved = approvedCount === FINAL_SHIPMENT_DOCUMENT_TYPES.length;
  const detail = allApproved
    ? "معتمد (4/4)"
    : `معتمد (${approvedCount}/4) — غير معتمد: ${missingOrUnapprovedLabels.join("، ")}`;

  return { approvedCount, allApproved, missingOrUnapprovedLabels, detail };
}

function extractCandidateForm46Number(ctx: StageChecklistDerivationContext): string | null {
  const directRef = typeof ctx.referenceNumber === "string" ? ctx.referenceNumber.trim() : "";
  if (directRef) return directRef;

  const dataNum =
    typeof ctx.stageData?.declaration_46_number === "string"
      ? ctx.stageData.declaration_46_number.trim()
      : "";
  if (dataNum) return dataNum;

  const effectiveNum =
    typeof ctx.effectiveForm46?.number === "string" ? ctx.effectiveForm46.number.trim() : "";
  if (effectiveNum) return effectiveNum;

  return null;
}

function hasText(val: unknown): boolean {
  return typeof val === "string" && val.trim().length > 0;
}

function hasPositiveNumber(val: unknown): boolean {
  if (typeof val === "number") return !isNaN(val) && val > 0;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    return !isNaN(n) && n > 0;
  }
  return false;
}

function hasNumber(val: unknown): boolean {
  if (typeof val === "number") return !isNaN(val);
  if (typeof val === "string" && val.trim() !== "") {
    return !isNaN(Number(val));
  }
  return false;
}

/**
 * Derives the live checklist state for a DB customs stage from real workflow state.
 * Never allows a stale stored `"pending"` flag to override a satisfied real-state condition,
 * and never allows an unsatisfied hard requirement to pass completion.
 */
export function deriveStageChecklist(
  stageKey: CustomsStageKey,
  ctx: StageChecklistDerivationContext,
): DerivedChecklistItem[] {
  const def = CUSTOMS_STAGE_DEFINITIONS[stageKey];
  if (!def) return [];

  const savedMap = new Map<string, Record<string, unknown>>();
  const savedList = Array.isArray(ctx.existingChecklist)
    ? ctx.existingChecklist
    : Array.isArray(ctx.stageData?.checklist)
    ? (ctx.stageData?.checklist as Array<Record<string, unknown>>)
    : [];

  for (const item of savedList) {
    if (item && typeof item.id === "string") {
      savedMap.set(item.id, item);
    }
  }

  const shipment = ctx.shipment || {};
  const shipmentStatus = shipment.status || "";
  const stageStatus = ctx.stageStatus || "pending";
  const stageData = (ctx.stageData || {}) as Record<string, unknown>;
  const isStageCompletedOrSkipped =
    stageStatus === "completed" || stageStatus === "skipped";
  const isTerminalCleared =
    shipmentStatus === "customs_cleared" || shipmentStatus === "delivered";
  const isOperationalDone = isStageCompletedOrSkipped || Boolean(ctx.isCompleting);

  const preliminaryInvoiceDoc = Array.isArray(ctx.documents)
    ? ctx.documents.find((d) => PRELIMINARY_INVOICE_TYPES.has(d.document_type || ""))
    : undefined;

  const hasPreliminaryInvoice =
    ctx.isPreliminaryInvoiceUploaded ?? Boolean(preliminaryInvoiceDoc);

  const isPreliminaryInvoiceApproved =
    ctx.isPreliminaryInvoiceApproved ??
    (preliminaryInvoiceDoc?.status === "approved" ||
      [
        "invoice_approved",
        "acid_processing",
        "acid_issued",
        "awaiting_shipment_documents",
        "documents_completed",
        "ready_for_external_stage",
        "customs_in_progress",
        "customs_cleared",
        "delivered",
      ].includes(shipmentStatus));

  const finalDocs = evaluateFinalDocumentsReadiness(ctx);
  const candidateForm46 = extractCandidateForm46Number(ctx);
  const form46Validation = candidateForm46 ? validateForm46Number(candidateForm46) : null;
  const hasValidForm46 = Boolean(form46Validation?.valid);

  const regProcs = Array.isArray(ctx.regulatoryProcedures) ? ctx.regulatoryProcedures : [];
  const financialSummary = ctx.financialSummary || null;
  const legacySettlement = (stageData.customs_duties_settlement || stageData) as
    | CustomsDutiesSettlementData
    | undefined;
  const legacyOutstanding = computeCustomsOutstandingBalance(legacySettlement);

  const nowIso = ctx.nowIso || new Date().toISOString();

  /**
   * Helper for operational attestation items (Stages 05–08, Stage 06 reg procs without rows,
   * and Stage 10 port fees):
   * - Respects explicit manual `"blocked"` / `"needs_correction"` flags.
   * - Otherwise ticks automatically when `derivedSatisfied` is true, or when previously
   *   marked `"completed"`, or when the operator completes the stage (`isOperationalDone`).
   */
  const resolveOperationalItem = (
    itemId: string,
    derivedSatisfied: boolean,
  ): StageChecklistItemState["status"] => {
    const savedStatus = savedMap.get(itemId)?.status;
    if (savedStatus === "blocked" || savedStatus === "needs_correction") {
      return savedStatus;
    }
    if (derivedSatisfied || isOperationalDone || savedStatus === "completed") {
      return "completed";
    }
    return "pending";
  };

  return def.defaultChecklist.map((itemDef) => {
    const saved = savedMap.get(itemDef.id);
    let derivedStatus: StageChecklistItemState["status"] = "pending";
    let detail: string | null = null;

    switch (stageKey) {
      case "stage_1_intake": {
        if (itemDef.id === "chk_data_complete") {
          const ok = Boolean(shipment.goods_description && shipment.country_of_origin);
          derivedStatus = ok ? "completed" : "pending";
        } else if (itemDef.id === "chk_initial_invoice") {
          derivedStatus = hasPreliminaryInvoice ? "completed" : "pending";
        } else if (itemDef.id === "chk_classification_saved") {
          const ok = Boolean(shipment.goods_category);
          derivedStatus = ok ? "completed" : "pending";
        }
        break;
      }

      case "stage_2_pricing": {
        const hasProposal = Boolean(
          ctx.pricing &&
            (ctx.pricing.estimated_min_price != null || ctx.pricing.final_price != null),
        );
        const isApproved =
          Boolean(ctx.hasPriorPriceApproval) ||
          stageStatus === "completed" ||
          ctx.pricing?.status === "customer_approved" ||
          Boolean(ctx.pricing?.customer_approved_at);

        if (itemDef.id === "chk_price_proposal") {
          derivedStatus = hasProposal || isApproved ? "completed" : "pending";
        } else if (itemDef.id === "chk_customer_approval") {
          derivedStatus = isApproved ? "completed" : "pending";
          if (isApproved && ctx.pricing?.status === "final_proposed") {
            detail = "تم الاعتماد السابق — السعر النهائي المعدَّل بانتظار موافقة العميل قبل إغلاق المرحلة 09";
          }
        } else if (itemDef.id === "chk_invoice_review") {
          derivedStatus = isPreliminaryInvoiceApproved ? "completed" : "pending";
        }
        break;
      }

      case "stage_3_nafeza_acid": {
        const hasValidAcid =
          (ctx.acid?.status === "issued" &&
            Boolean(ctx.acid?.acid_number) &&
            isValidAcidNumber(ctx.acid.acid_number)) ||
          (!ctx.acid &&
            [
              "acid_issued",
              "awaiting_shipment_documents",
              "documents_completed",
              "ready_for_external_stage",
              "customs_in_progress",
              "customs_cleared",
              "delivered",
            ].includes(shipmentStatus));

        if (itemDef.id === "chk_preliminary_invoice_uploaded") {
          derivedStatus = hasPreliminaryInvoice ? "completed" : "pending";
        } else if (itemDef.id === "chk_preliminary_invoice_approved") {
          derivedStatus = isPreliminaryInvoiceApproved ? "completed" : "pending";
        } else if (itemDef.id === "chk_acid_issued") {
          derivedStatus = hasValidAcid ? "completed" : "pending";
          if (ctx.acid?.acid_number && !isValidAcidNumber(ctx.acid.acid_number)) {
            detail = `رقم ACID الحالي غير صالح (${ctx.acid.acid_number}) — يجب أن يكون 19 رقمًا`;
          }
        }
        break;
      }

      case "stage_4_form_46": {
        if (itemDef.id === "chk_form46_docs_ready") {
          const ok = finalDocs.allApproved || Boolean(ctx.effectiveForm46?.isExemptTerminal);
          derivedStatus = ok ? "completed" : "pending";
          detail = finalDocs.detail;
        } else if (itemDef.id === "chk_form46_issued") {
          const isConfirmed =
            Boolean(ctx.effectiveForm46?.isSatisfied) ||
            (hasValidForm46 && (Boolean(ctx.isCompleting) || stageStatus === "completed"));
          derivedStatus = isConfirmed ? "completed" : "pending";

          if (isConfirmed && candidateForm46) {
            detail = ctx.effectiveForm46?.isHistorical
              ? `مستوفى تاريخياً: ${candidateForm46}`
              : `رقم 46 مؤكد: ${candidateForm46}`;
          } else if (hasValidForm46 && candidateForm46) {
            detail = `محفوظ (${candidateForm46}) — يُؤكَّد عند إتمام المرحلة 04`;
          } else {
            detail = "لم يُسجَّل رقم 46 الجمركي بعد";
          }
        }
        break;
      }

      case "stage_5_scouting": {
        if (itemDef.id === "chk_cargo_arrival") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.outcome));
        } else if (itemDef.id === "chk_delivery_order") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.referenceNumber));
        } else if (itemDef.id === "chk_seals_intact") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.outcome));
        }
        break;
      }

      case "stage_6_inspection": {
        if (itemDef.id === "chk_package_opening") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.outcome));
        } else if (itemDef.id === "chk_item_match") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.outcome));
        } else if (itemDef.id === "chk_inspection_report") {
          derivedStatus = resolveOperationalItem(itemDef.id, hasText(ctx.referenceNumber));
        }
        break;
      }

      case "stage_4_type_procedures": {
        if (regProcs.length > 0) {
          const allApproved = regProcs.every((p) => p.status === "approved");
          const allSubmitted = regProcs.every((p) => p.status !== "pending");
          const allSampledOrApproved = regProcs.every(
            (p) =>
              p.status === "approved" ||
              p.status === "sample_taken" ||
              Boolean(p.sample_taken),
          );
          const approvedProcsCount = regProcs.filter((p) => p.status === "approved").length;

          if (itemDef.id === "chk_committee_submission") {
            derivedStatus = allSubmitted || allApproved ? "completed" : "pending";
          } else if (itemDef.id === "chk_sampling_done") {
            derivedStatus = allApproved || allSampledOrApproved ? "completed" : "pending";
          } else if (itemDef.id === "chk_committee_approval") {
            derivedStatus = allApproved ? "completed" : "pending";
            detail = `معتمد (${approvedProcsCount}/${regProcs.length})`;
          }
        } else {
          const isNotApplicable = stageStatus === "not_applicable";
          if (itemDef.id === "chk_committee_submission") {
            derivedStatus = resolveOperationalItem(
              itemDef.id,
              isNotApplicable || hasText(ctx.referenceNumber) || hasText(ctx.outcome),
            );
          } else if (itemDef.id === "chk_sampling_done") {
            derivedStatus = resolveOperationalItem(
              itemDef.id,
              isNotApplicable || hasText(ctx.outcome),
            );
          } else if (itemDef.id === "chk_committee_approval") {
            derivedStatus = resolveOperationalItem(itemDef.id, isNotApplicable);
          }
        }
        break;
      }

      case "stage_7_data_entry": {
        const hasDeclNum =
          hasText(ctx.referenceNumber) || hasText(stageData.customs_declaration_number);
        if (itemDef.id === "chk_data_transcription") {
          derivedStatus = resolveOperationalItem(
            itemDef.id,
            isTerminalCleared || hasText(ctx.outcome) || hasDeclNum,
          );
        } else if (itemDef.id === "chk_hs_code_audit") {
          derivedStatus = resolveOperationalItem(
            itemDef.id,
            isTerminalCleared || hasText(ctx.outcome),
          );
        } else if (itemDef.id === "chk_declaration_num") {
          derivedStatus = resolveOperationalItem(itemDef.id, isTerminalCleared || hasDeclNum);
        }
        break;
      }

      case "stage_8_valuation": {
        const hasCustomsValue =
          hasPositiveNumber(stageData.customs_value_egp) ||
          hasPositiveNumber(stageData.assessed_customs_amount) ||
          hasPositiveNumber(stageData.duties_amount);
        const hasTariffRate = hasNumber(stageData.tariff_rate_percent);
        const hasReportRef = hasText(ctx.referenceNumber);

        if (itemDef.id === "chk_customs_value") {
          derivedStatus = resolveOperationalItem(itemDef.id, isTerminalCleared || hasCustomsValue);
        } else if (itemDef.id === "chk_tariff_rates") {
          derivedStatus = resolveOperationalItem(itemDef.id, isTerminalCleared || hasTariffRate);
        } else if (itemDef.id === "chk_valuation_report") {
          derivedStatus = resolveOperationalItem(itemDef.id, isTerminalCleared || hasReportRef);
        }
        break;
      }

      case "stage_9_fees_payments": {
        const exemptOrGateOk = Boolean(
          ctx.isLegacyTerminalExempt || ctx.isFinancialGateSatisfied,
        );

        if (exemptOrGateOk) {
          derivedStatus = "completed";
          if (financialSummary) {
            if (itemDef.id === "chk_claim_received" && (financialSummary.assessed_customs_obligation ?? 0) > 0) {
              detail = `مطالبة مسجلة: ${Number(financialSummary.assessed_customs_obligation).toLocaleString("ar-EG")} ج.م`;
            } else if (itemDef.id === "chk_bank_payment" && (financialSummary.total_customs_covered ?? 0) > 0) {
              detail = `تم تغطية الجمارك بالكامل (${Number(financialSummary.total_customs_covered).toLocaleString("ar-EG")} ج.م)`;
            } else if (itemDef.id === "chk_payment_audit") {
              detail = "تمت المطابقة والتحقق المالي بالكامل";
            } else if (itemDef.id === "chk_customer_settlement") {
              detail =
                financialSummary.total_received_by_out != null
                  ? `تم تحصيل كامل مستحقات OUT (${Number(financialSummary.total_received_by_out).toLocaleString("ar-EG")} ج.م)`
                  : "تم تحصيل كامل مستحقات OUT";
            }
          }
        } else if (financialSummary) {
          if (itemDef.id === "chk_claim_received") {
            const ok =
              (financialSummary.assessed_customs_obligation ?? 0) > 0 ||
              financialSummary.is_financial_settlement_complete;
            derivedStatus = ok ? "completed" : "pending";
            detail = ok
              ? `مطالبة مسجلة: ${Number(financialSummary.assessed_customs_obligation ?? 0).toLocaleString("ar-EG")} ج.م`
              : "أدخل إجمالي الرسوم الجمركية المقررة في نموذج التسوية أدناه";
          } else if (itemDef.id === "chk_bank_payment") {
            const ok =
              (financialSummary.remaining_customs_obligation ?? 0) <= 0 &&
              (financialSummary.pending_direct_customs_payments ?? 0) <= 0 &&
              ((financialSummary.assessed_customs_obligation ?? 0) > 0 ||
                financialSummary.is_financial_settlement_complete);
            derivedStatus = ok ? "completed" : "pending";
            detail = ok
              ? `مغطى بالكامل: ${Number(financialSummary.total_customs_covered ?? financialSummary.assessed_customs_obligation ?? 0).toLocaleString("ar-EG")} ج.م`
              : (financialSummary.remaining_customs_obligation ?? 0) > 0
              ? `المتبقي لتغطية الجمارك: ${Number(financialSummary.remaining_customs_obligation).toLocaleString("ar-EG")} ج.م`
              : "سجل سداد OUT أو إيصال السداد المباشر أدناه";
          } else if (itemDef.id === "chk_payment_audit") {
            const ok =
              (financialSummary.pending_direct_customs_payments ?? 0) <= 0 &&
              financialSummary.is_financial_settlement_complete;
            derivedStatus = ok ? "completed" : "pending";
            if (!ok) {
              if (!financialSummary.has_confirmed_final_price) {
                detail = "بانتظار اعتماد السعر النهائي لأتعاب OUT من تبويب «التسعير والفواتير»";
              } else if ((financialSummary.pending_direct_customs_payments ?? 0) > 0) {
                detail = `بانتظار التحقق من إيصال سداد مباشر (${Number(financialSummary.pending_direct_customs_payments).toLocaleString("ar-EG")} ج.م)`;
              } else if ((financialSummary.remaining_customs_obligation ?? 0) > 0) {
                detail = `متبقي لتغطية الجمارك: ${Number(financialSummary.remaining_customs_obligation).toLocaleString("ar-EG")} ج.م`;
              } else if ((financialSummary.outstanding_balance_to_out ?? 0) !== 0) {
                detail = "بانتظار إتمام مطابقة تحصيل مستحقات OUT";
              }
            }
          } else if (itemDef.id === "chk_customer_settlement") {
            const ok =
              (financialSummary.outstanding_balance_to_out ?? 0) === 0 &&
              financialSummary.is_financial_settlement_complete;
            derivedStatus = ok ? "completed" : "pending";
            if (ok) {
              detail =
                financialSummary.total_received_by_out != null
                  ? `تم تحصيل ${Number(financialSummary.total_received_by_out).toLocaleString("ar-EG")} ج.م بالكامل`
                  : "تم تحصيل مستحقات OUT بالكامل";
            } else if (!financialSummary.has_confirmed_final_price) {
              detail = "يتطلب اعتماد السعر النهائي لأتعاب OUT من تبويب «التسعير والفواتير» أولاً";
            } else if ((financialSummary.outstanding_balance_to_out ?? 0) > 0) {
              detail = `المتبقي للتحصيل لصالح OUT: ${Number(financialSummary.outstanding_balance_to_out).toLocaleString("ar-EG")} ج.م (إجمالي المستحق ${Number(financialSummary.total_customer_receivable_to_out ?? financialSummary.outstanding_balance_to_out).toLocaleString("ar-EG")} ج.م)`;
            } else if ((financialSummary.outstanding_balance_to_out ?? 0) < 0) {
              detail = `يوجد فائض تحصيل للعميل بقيمة ${Math.abs(Number(financialSummary.outstanding_balance_to_out)).toLocaleString("ar-EG")} ج.م — عدّل مبلغ التحصيل لتصفير الفارق`;
            }
          }
        } else {
          // Legacy fallback when financialSummary is unavailable
          const hasLegacyClaim =
            hasPositiveNumber(legacySettlement?.assessed_customs_amount) ||
            hasPositiveNumber(legacySettlement?.duties_amount);
          const legacySettled = isStageCompletedOrSkipped && legacyOutstanding <= 0;

          if (itemDef.id === "chk_claim_received") {
            derivedStatus = hasLegacyClaim || legacySettled ? "completed" : "pending";
          } else {
            derivedStatus = legacySettled ? "completed" : "pending";
          }
        }
        break;
      }

      case "stage_10_clearance_release": {
        const releasePermit =
          (hasText(ctx.referenceNumber) && String(ctx.referenceNumber).trim()) ||
          (hasText(stageData.release_permit_number) &&
            String(stageData.release_permit_number).trim()) ||
          null;
        const hasPortExit = Boolean(
          stageData.port_exit_at || stageData.delivered_at || shipmentStatus === "delivered",
        );
        const hasDelivery = Boolean(stageData.delivered_at || shipmentStatus === "delivered");

        if (itemDef.id === "chk_release_permit") {
          derivedStatus = releasePermit ? "completed" : "pending";
          if (releasePermit) {
            detail = `رقم إذن الإفراج: ${releasePermit}`;
          }
        } else if (itemDef.id === "chk_port_fees") {
          derivedStatus = resolveOperationalItem(
            itemDef.id,
            hasPortExit || (Boolean(releasePermit) && isOperationalDone),
          );
        } else if (itemDef.id === "chk_cargo_exit") {
          derivedStatus = hasPortExit ? "completed" : "pending";
        } else if (itemDef.id === "chk_customer_delivery") {
          derivedStatus = hasDelivery ? "completed" : "pending";
        }
        break;
      }
    }

    const savedCompletedAt =
      typeof saved?.completedAt === "string"
        ? saved.completedAt
        : typeof saved?.completed_at === "string"
        ? saved.completed_at
        : null;
    const savedCompletedBy =
      typeof saved?.completedBy === "string"
        ? saved.completedBy
        : typeof saved?.completed_by === "string"
        ? saved.completed_by
        : null;
    const savedCompletedByName =
      typeof saved?.completedByName === "string"
        ? saved.completedByName
        : typeof saved?.completed_by_name === "string"
        ? saved.completed_by_name
        : null;

    return {
      id: itemDef.id,
      label: itemDef.label,
      isRequired: itemDef.isRequired,
      status: derivedStatus,
      completedAt:
        derivedStatus === "completed" ? savedCompletedAt || (ctx.isCompleting ? nowIso : null) : null,
      completedBy:
        derivedStatus === "completed" ? savedCompletedBy || (ctx.isCompleting ? ctx.actor?.id || null : null) : null,
      completedByName:
        derivedStatus === "completed"
          ? savedCompletedByName || (ctx.isCompleting ? ctx.actor?.fullName || null : null)
          : null,
      notes: typeof saved?.notes === "string" ? saved.notes : null,
      detail,
    };
  });
}

/**
 * Validates that every required checklist item is satisfied before a stage can be marked completed.
 */
export function validateDerivedStageChecklist(
  checklist: DerivedChecklistItem[],
): ChecklistGateValidationResult {
  for (const item of checklist) {
    if (item.isRequired && item.status !== "completed") {
      return {
        valid: false,
        blockingItem: item,
        error: `لا يمكن اعتماد اكتمال المرحلة لوجود بند تدقيق إلزامي غير مكتمل: «${item.label}».`,
      };
    }
  }

  return { valid: true };
}

/**
 * Converts derived checklist items into the exact shape rendered by `AdminStageDetailModal`
 * so the UI sheet displays the exact checklist items evaluated by the completion gate.
 */
export function toUnifiedChecklistItems(
  checklist: DerivedChecklistItem[],
): UnifiedJourneyStageChecklistItem[] {
  return checklist.map((item) => ({
    id: item.id,
    label: item.label,
    isRequired: item.isRequired,
    isCompleted: item.status === "completed",
    status: item.status,
    detail: item.detail || null,
  }));
}
