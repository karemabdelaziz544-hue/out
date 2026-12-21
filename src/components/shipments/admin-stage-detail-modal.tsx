"use client";

import React, { useState, useTransition, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { DutyEstimateCard, DutyEstimateForm } from "@/components/tariff";
import type {
  AuthoritativeJourneyStage,
  GoodsCategory,
  CustomsStageStatus,
  CustomsDutiesSettlementData,
} from "@/types/journey";
import {
  GOODS_CATEGORIES,
  GOODS_CATEGORY_LABELS,
  APPLICABLE_PROCEDURE_DEFINITIONS,
} from "@/types/journey";
import type {
  Shipment,
  Company,
  Customer,
  DocumentItem,
  ShipmentPricing,
  ShipmentPricingHistoryItem,
  ShipmentAcid,
  ShipmentInvoiceReview,
  ShipmentCustomsJourney,
  ShipmentDocumentReviewItem,
  FinalShipmentDocumentType,
  ShipmentDutyEstimate,
} from "@/types";
import type {
  ShipmentCustomsObligation,
  ShipmentFinancialSummary,
  ShipmentFinancialTransaction,
} from "@/types/financial";
import { matchFinalDocumentType } from "@/types";
import {
  updateCustomsStageAction,
  updateShipmentClassificationAction,
} from "@/lib/shipments/journey-actions";
import {
  adminApproveInvoiceAction,
  adminRequestInvoiceRevisionAction,
} from "@/lib/shipments/invoice-review-actions";
import { validateAcidNumber, isValidAcidNumber } from "@/lib/shipments/acid-validation";
import { validateForm46Number } from "@/lib/shipments/form46-validation";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
import {
  adminStartAcidProcessingAction,
  adminIssueAcidAction,
  adminCorrectAcidAction,
} from "@/lib/shipments/acid-actions";
import {
  adminApproveShipmentDocumentAction,
  adminRequestShipmentDocumentRevisionAction,
  adminUploadShipmentDocumentAction,
} from "@/lib/shipments/document-actions";
import {
  submitPriceEstimateAction,
  adminSetFinalPriceAction,
} from "@/lib/shipments/pricing-actions";
import {
  assignShipmentStaffAction,
  type ShipmentAssignmentSlot,
} from "@/lib/shipments/assignment-actions";
import { isShipmentCancelled } from "@/lib/shipments/cancelled-guard";
import type { AssignableStaffMember } from "@/lib/team/types";
import type { UserRole } from "@/types";

interface AdminStageDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  stage: AuthoritativeJourneyStage;
  shipment: Shipment;
  company: Company | null;
  customer: Customer | null;
  documents: DocumentItem[];
  pricing?: ShipmentPricing | null;
  pricingHistory?: ShipmentPricingHistoryItem[];
  acid?: ShipmentAcid | null;
  invoiceReviews?: ShipmentInvoiceReview[];
  documentReviews?: ShipmentDocumentReviewItem[];
  journey?: ShipmentCustomsJourney | null;
  financialSummary?: ShipmentFinancialSummary | null;
  customsObligations?: ShipmentCustomsObligation[];
  financialTransactions?: ShipmentFinancialTransaction[];
  currentUserRole?: UserRole;
  assignableStaff?: AssignableStaffMember[];
  dutyEstimate?: ShipmentDutyEstimate | null;
  isLoading?: boolean;
  onPreviewDocument?: (doc: DocumentItem) => void;
  onSelectTab?: (tab: "documents" | "pricing" | "specs" | "activity") => void;
}

export function AdminStageDetailModal(props: AdminStageDetailModalProps) {
  const toast = useToast();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [feedbackStageKey, setFeedbackStageKey] = useState<string>(props.stage.key);

  if (!props.isOpen) return null;

  const activeFeedback = feedbackStageKey === props.stage.key ? feedback : null;
  const handleSetFeedback = (next: { type: "success" | "error"; text: string } | null) => {
    setFeedbackStageKey(props.stage.key);
    if (next?.type === "success") {
      toast.success(next.text);
      setFeedback(null);
      return;
    }
    if (next?.type === "error") {
      toast.error(next.text);
    }
    setFeedback(next);
  };

  const syncKey = `${props.stage.key}_${props.shipment.id}`;
  return (
    <AdminStageDetailModalContent
      key={syncKey}
      {...props}
      feedback={activeFeedback}
      setFeedback={handleSetFeedback}
    />
  );
}

interface AdminStageDetailModalContentProps extends AdminStageDetailModalProps {
  feedback: { type: "success" | "error"; text: string } | null;
  setFeedback: (next: { type: "success" | "error"; text: string } | null) => void;
}

function AdminStageDetailModalContent({
  isOpen,
  onClose,
  stage,
  shipment,
  company,
  customer,
  documents,
  pricing = null,
  pricingHistory = [],
  acid = null,
  documentReviews = [],
  journey = null,
  financialSummary = null,
  customsObligations = [],
  financialTransactions = [],
  currentUserRole = "admin",
  assignableStaff = [],
  dutyEstimate = null,
  isLoading = false,
  onPreviewDocument,
  onSelectTab,
  feedback,
  setFeedback,
}: AdminStageDetailModalContentProps) {
  const router = useRouter();
  const canViewPricing =
    currentUserRole === "admin" || currentUserRole === "manager";
  const canEditPricing = currentUserRole === "admin";
  const [isPending, startTransition] = useTransition();
  const [approvingDocId, setApprovingDocId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const slotFileInputRefs = useRef<Partial<Record<FinalShipmentDocumentType, HTMLInputElement | null>>>({});
  const isCancelled = isShipmentCancelled(shipment.status);
  const isActionBusy =
    isCancelled || isPending || busyAction !== null || approvingDocId !== null;

  // Stage 01: Classification state
  const [selectedCategory, setSelectedCategory] = useState<GoodsCategory>(
    shipment.goods_category || "other",
  );
  const [selectedProcedures, setSelectedProcedures] = useState<string[]>(
    Array.isArray(shipment.applicable_procedures) && shipment.applicable_procedures.length > 0
      ? shipment.applicable_procedures
      : ["general_customs_procedure"],
  );
  const [classificationNotes, setClassificationNotes] = useState<string>(
    shipment.classification_notes || "",
  );

  // Stage 03: ACID state
  const [acidInputNumber, setAcidInputNumber] = useState(acid?.acid_number || "");
  const [acidCorrectionReason, setAcidCorrectionReason] = useState("");
  const [acidFieldError, setAcidFieldError] = useState<string | null>(null);
  const isAlreadyIssuedAcid = acid?.status === "issued";
  const hasInvalidStoredAcid = Boolean(acid?.acid_number && !isValidAcidNumber(acid.acid_number));
  const [invoiceRevisionNote, setInvoiceRevisionNote] = useState("");
  const [showInvoiceRevisionForm, setShowInvoiceRevisionForm] = useState(false);

  // Duty estimate state (Stage 02)
  const [currentDutyEstimate, setCurrentDutyEstimate] = useState<ShipmentDutyEstimate | null>(dutyEstimate);
  const [isEditingDutyEstimate, setIsEditingDutyEstimate] = useState(false);
  const canEditDutyEstimate =
    !isCancelled && (currentUserRole === "admin" || currentUserRole === "data_entry");

  // Stage 04: Document revision prompt & per-slot visible upload / approved replacement state
  const [revisionDocId, setRevisionDocId] = useState<string | null>(null);
  const [docRevisionReason, setDocRevisionReason] = useState("");
  const [slotFiles, setSlotFiles] = useState<Partial<Record<FinalShipmentDocumentType, File | null>>>({});
  const [slotReasons, setSlotReasons] = useState<Partial<Record<FinalShipmentDocumentType, string>>>({});
  const [uploadingSlot, setUploadingSlot] = useState<FinalShipmentDocumentType | null>(null);

  const latestUploadReviewByDocId = new Map<string, ShipmentDocumentReviewItem>();
  for (const rev of documentReviews) {
    if (rev.action === "uploaded" || rev.action === "resubmitted") {
      const prev = latestUploadReviewByDocId.get(rev.document_id);
      if (
        !prev ||
        new Date(rev.performed_at).getTime() >=
          new Date(prev.performed_at).getTime()
      ) {
        latestUploadReviewByDocId.set(rev.document_id, rev);
      }
    }
  }

  // Stage 04: Form 46 Gate state (Admin Only)
  const form46DbRecord = journey?.stages?.find((s) => s.stage_key === "stage_4_form_46");
  const initialForm46Number =
    stage.form46SubProcess?.referenceNumber ||
    form46DbRecord?.reference_number ||
    (typeof form46DbRecord?.stage_data?.declaration_46_number === "string"
      ? form46DbRecord.stage_data.declaration_46_number
      : "");
  const [form46Number, setForm46Number] = useState<string>(initialForm46Number);
  const [form46Notes, setForm46Notes] = useState<string>(
    stage.form46SubProcess?.notes || form46DbRecord?.notes || "",
  );
  const [form46FieldError, setForm46FieldError] = useState<string | null>(null);
  const approvedFinalDocsCountForStage4 = documents.filter(
    (d) =>
      ["commercial_invoice", "packing_list", "bill_of_lading", "certificate_of_origin"].includes(
        matchFinalDocumentType(d.document_type) || "",
      ) && d.status === "approved",
  ).length;
  const isForm46AlreadyConfirmed =
    stage.form46SubProcess?.status === "completed" ||
    form46DbRecord?.status === "completed";

  // Generic Operational Stage Update Form State (Stages 05, 06, 07, 08, 09, 10)
  const dbRecord = stage.dbStageRecord;
  const dbStatus = dbRecord?.status;
  const [stageStatus, setStageStatus] = useState<CustomsStageStatus>(
    !dbStatus || dbStatus === "pending" || dbStatus === "not_applicable"
      ? "in_progress"
      : dbStatus,
  );
  const [stageOutcome, setStageOutcome] = useState(dbRecord?.outcome || "");
  const [stageRefNumber, setStageRefNumber] = useState(dbRecord?.reference_number || "");
  const [stageNotes, setStageNotes] = useState(dbRecord?.notes || "");
  const [stageDelayReason, setStageDelayReason] = useState(dbRecord?.rejection_or_delay_reason || "");

  // Stage 04: Type-Specific Procedures sub-process state
  const typeProcRecord = stage.typeProceduresSubProcess;
  const [typeProcStatus, setTypeProcStatus] = useState<CustomsStageStatus>(
    typeProcRecord?.status || "in_progress",
  );
  const [typeProcOutcome, setTypeProcOutcome] = useState(typeProcRecord?.outcome || "");
  const [typeProcRef, setTypeProcRef] = useState(typeProcRecord?.referenceNumber || "");
  const [typeProcNotes, setTypeProcNotes] = useState(typeProcRecord?.notes || "");
  const [typeProcDelayReason, setTypeProcDelayReason] = useState(typeProcRecord?.rejectionOrDelayReason || "");

  // Stage 07: Data & Number 46 state
  const s7Data = (dbRecord?.stage_data || {}) as Record<string, unknown>;
  const [declaration46Advisory, setDeclaration46Advisory] = useState<string>(
    typeof s7Data.declaration_46_advisory === "string" ? s7Data.declaration_46_advisory : "",
  );

  // Stage 08: Valuation state
  const [customsValueAmount, setCustomsValueAmount] = useState<string>(
    typeof s7Data.customs_value_egp === "number" ? s7Data.customs_value_egp.toString() : "",
  );
  const [tariffRatePercent, setTariffRatePercent] = useState<string>(
    typeof s7Data.tariff_rate_percent === "number" ? s7Data.tariff_rate_percent.toString() : "",
  );

  // Stage 09: Financial Settlement State (Authoritative Financial Ledger first, typed stage_data fallback)
  const settlement = (dbRecord?.stage_data?.customs_duties_settlement || dbRecord?.stage_data) as
    | CustomsDutiesSettlementData
    | undefined;
  const activePrimaryObligation =
    customsObligations.find(
      (o) => o.claim_type === "primary_assessment" && o.status !== "cancelled",
    ) || null;
  const activeOutCustomsTx =
    financialTransactions.find(
      (t) =>
        t.entry_status === "posted" &&
        t.direction === 1 &&
        !t.is_reversed &&
        t.entry_category === "out_disbursement" &&
        t.entry_type === "customs_duties",
    ) || null;
  const activeDirectCustomsTx =
    financialTransactions.find(
      (t) =>
        t.entry_status === "posted" &&
        t.direction === 1 &&
        !t.is_reversed &&
        t.entry_category === "customer_direct_customs_payment",
    ) || null;
  const activeCollectionTxs = financialTransactions.filter(
    (t) =>
      t.entry_status === "posted" &&
      t.direction === 1 &&
      !t.is_reversed &&
      t.entry_category === "customer_payment_to_out",
  );
  const latestActiveCollectionTx = activeCollectionTxs[0] || null;

  const ledgerAssessedAmount =
    activePrimaryObligation?.assessed_amount ??
    (financialSummary && financialSummary.assessed_customs_obligation > 0
      ? financialSummary.assessed_customs_obligation
      : null);
  const ledgerPaidByOutAmount =
    activeOutCustomsTx?.amount ??
    (financialSummary && financialSummary.out_customs_disbursements > 0
      ? financialSummary.out_customs_disbursements
      : null);
  const ledgerCollectedAmount =
    financialSummary && financialSummary.total_received_by_out > 0
      ? financialSummary.total_received_by_out
      : null;

  const initialSettlementMode: "paid_by_out" | "customer_paid_direct" = activeDirectCustomsTx
    ? "customer_paid_direct"
    : activeOutCustomsTx
    ? "paid_by_out"
    : settlement?.settlement_status === "customer_paid_direct"
    ? "customer_paid_direct"
    : "paid_by_out";

  const [assessedAmount, setAssessedAmount] = useState<string>(
    ledgerAssessedAmount != null
      ? String(ledgerAssessedAmount)
      : settlement?.assessed_customs_amount != null
      ? String(settlement.assessed_customs_amount)
      : "",
  );
  const [settlementMode, setSettlementMode] = useState<"paid_by_out" | "customer_paid_direct">(
    initialSettlementMode,
  );
  const [directPaymentReceipt, setDirectPaymentReceipt] = useState<string>(
    activeDirectCustomsTx?.reference_number ||
      settlement?.customer_direct_payment_reference ||
      (initialSettlementMode === "customer_paid_direct" ? stageRefNumber : "") ||
      "",
  );
  const [paidByOutAmount, setPaidByOutAmount] = useState<string>(
    ledgerPaidByOutAmount != null
      ? String(ledgerPaidByOutAmount)
      : settlement?.amount_paid_by_out != null
      ? String(settlement.amount_paid_by_out)
      : "",
  );
  const [outPaymentReference, setOutPaymentReference] = useState<string>(
    activeOutCustomsTx?.reference_number || settlement?.out_payment_reference || "",
  );
  const [collectedFromCustomer, setCollectedFromCustomer] = useState<string>(
    ledgerCollectedAmount != null
      ? String(ledgerCollectedAmount)
      : settlement?.amount_collected_from_customer != null
      ? String(settlement.amount_collected_from_customer)
      : "",
  );
  const [customerCollectionRef, setCustomerCollectionRef] = useState<string>(
    latestActiveCollectionTx?.reference_number || settlement?.customer_collection_reference || "",
  );

  // Detect whether typed stage_data differs from authoritative ledger values
  const hasLedgerVsTypedDrift = Boolean(
    financialSummary &&
      settlement &&
      ((settlement.assessed_customs_amount != null &&
        Number(settlement.assessed_customs_amount) !== financialSummary.assessed_customs_obligation) ||
        (settlement.amount_paid_by_out != null &&
          Number(settlement.amount_paid_by_out) !== financialSummary.out_customs_disbursements) ||
        (settlement.amount_collected_from_customer != null &&
          Number(settlement.amount_collected_from_customer) !== financialSummary.total_received_by_out)),
  );

  // Stage 09: detect price re-approval requirement after an earlier approved price
  const hasPriorPriceApproval =
    journey?.stages?.some((s) => s.stage_key === "stage_2_pricing" && s.status === "completed") ||
    pricingHistory.some((h) => h.action === "customer_approved");
  const isPriceReapprovalPendingForStage9 =
    hasPriorPriceApproval && pricing?.status === "final_proposed";

  // Stage 10: Clearance & Delivery State
  const [releasePermitNumber, setReleasePermitNumber] = useState<string>(
    dbRecord?.reference_number || (s7Data.release_permit_number as string) || "",
  );
  const [portExitEvent, setPortExitEvent] = useState<boolean>(!!s7Data.port_exit_at);
  const [deliveryEvent, setDeliveryEvent] = useState<boolean>(!!s7Data.delivered_at);

  // Stage 02: Pricing Form State
  const [minPrice, setMinPrice] = useState<string>(
    pricing?.estimated_min_price != null ? String(pricing.estimated_min_price) : "",
  );
  const [maxPrice, setMaxPrice] = useState<string>(
    pricing?.estimated_max_price != null ? String(pricing.estimated_max_price) : "",
  );
  const [pricingCurrency, setPricingCurrency] = useState<string>(pricing?.currency || "EGP");
  const [finalPriceInput, setFinalPriceInput] = useState<string>(
    pricing?.final_price != null ? String(pricing.final_price) : "",
  );
  const [isEditingEstimate, setIsEditingEstimate] = useState<boolean>(false);

  if (!isOpen) return null;

  const preliminaryInvoiceDoc = documents.find((d) =>
    ["commercial_invoice", "proforma_invoice", "invoice", "فاتورة مبدئية", "الفاتورة التجارية"].includes(
      d.document_type || "",
    ),
  );

  // Form submit handlers
  const handleSubmitEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    setFeedback(null);
    const min = parseFloat(minPrice);
    const max = parseFloat(maxPrice);
    if (isNaN(min) || min < 0) {
      setFeedback({ type: "error", text: "الحد الأدنى للتقدير يجب أن يكون رقماً موجباً أو صفراً." });
      return;
    }
    if (isNaN(max) || max < 0) {
      setFeedback({ type: "error", text: "الحد الأقصى للتقدير يجب أن يكون رقماً موجباً أو صفراً." });
      return;
    }
    if (min > max) {
      setFeedback({ type: "error", text: "الحد الأدنى للتقدير لا يمكن أن يتجاوز الحد الأقصى." });
      return;
    }
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("estimated_min_price", minPrice);
    fd.append("estimated_max_price", maxPrice);
    fd.append("currency", pricingCurrency);

    setBusyAction("submit_estimate");
    startTransition(async () => {
      try {
        const res = await submitPriceEstimateAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم حفظ وتقديم تقدير السعر للعميل بنجاح." });
          setIsEditingEstimate(false);
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل تقديم تقدير السعر." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] submitEstimate failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تقديم تقدير السعر.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleSetFinalPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    setFeedback(null);
    const val = parseFloat(finalPriceInput);
    if (isNaN(val) || val <= 0) {
      setFeedback({ type: "error", text: "يرجى إدخال سعر نهائي صالح أكبر من صفر." });
      return;
    }
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("final_price", finalPriceInput);

    setBusyAction("set_final_price");
    startTransition(async () => {
      try {
        const res = await adminSetFinalPriceAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم تسجيل السعر النهائي المتفق عليه بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل تسجيل السعر النهائي." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] setFinalPrice failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تسجيل السعر النهائي.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleUpdateClassification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("goods_category", selectedCategory);
    selectedProcedures.forEach((p) => fd.append("applicable_procedures", p));
    fd.append("classification_notes", classificationNotes);

    setBusyAction("update_classification");
    startTransition(async () => {
      try {
        const res = await updateShipmentClassificationAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم تحديث تصنيف الشحنة ومساراتها بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل تحديث تصنيف الشحنة." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] updateClassification failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تحديث التصنيف.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleApproveInvoice = async () => {
    if (isActionBusy || !preliminaryInvoiceDoc) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", preliminaryInvoiceDoc.id);
    setBusyAction("approve_invoice");
    startTransition(async () => {
      try {
        const res = await adminApproveInvoiceAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم اعتماد الفاتورة المبدئية بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل اعتماد الفاتورة." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] approveInvoice failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء اعتماد الفاتورة.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleRequestInvoiceRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy || !preliminaryInvoiceDoc || !invoiceRevisionNote.trim()) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", preliminaryInvoiceDoc.id);
    fd.append("note", invoiceRevisionNote.trim());
    fd.append("revision_reason", invoiceRevisionNote.trim());
    setBusyAction("request_invoice_revision");
    startTransition(async () => {
      try {
        const res = await adminRequestInvoiceRevisionAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم إرسال طلب تعديل الفاتورة المبدئية للعميل." });
          setShowInvoiceRevisionForm(false);
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل إرسال طلب التعديل." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] requestInvoiceRevision failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء إرسال طلب التعديل.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleIssueAcid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    const validation = validateAcidNumber(acidInputNumber);
    if (!validation.valid) {
      setAcidFieldError(validation.error);
      setFeedback({ type: "error", text: validation.error });
      return;
    }
    setAcidFieldError(null);
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("acid_number", validation.value);
    if (isAlreadyIssuedAcid && acidCorrectionReason.trim()) {
      fd.append("reason", acidCorrectionReason.trim());
    }
    setBusyAction("issue_acid");
    startTransition(async () => {
      try {
        const res = isAlreadyIssuedAcid
          ? await adminCorrectAcidAction(fd)
          : await adminIssueAcidAction(fd);
        if (res.success) {
          setFeedback({
            type: "success",
            text:
              res.message ||
              (isAlreadyIssuedAcid
                ? "تم تصحيح رقم ACID وتوثيقه في سجل التدقيق بنجاح."
                : "تم توثيق إصدار رقم ACID بنجاح."),
          });
          setAcidCorrectionReason("");
          router.refresh();
        } else {
          setAcidFieldError(res.error || "فشل توثيق رقم ACID.");
          setFeedback({ type: "error", text: res.error || "فشل توثيق رقم ACID." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] issueAcid failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء حفظ رقم ACID.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleStartAcidProcessing = async () => {
    if (isActionBusy) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    setBusyAction("start_acid");
    startTransition(async () => {
      try {
        const res = await adminStartAcidProcessingAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم تحديث حالة نافذة إلى قيد الإصدار." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل بدء إجراءات نافذة." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] startAcid failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تحديث حالة نافذة.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleApproveDocument = async (docId: string) => {
    if (isActionBusy) return;
    setFeedback(null);
    setApprovingDocId(docId);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", docId);
    startTransition(async () => {
      try {
        const res = await adminApproveShipmentDocumentAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم اعتماد المستند بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل اعتماد المستند." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] approveDoc failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء اعتماد المستند.") });
      } finally {
        setApprovingDocId(null);
      }
    });
  };

  const handleRequestDocRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy || !revisionDocId || !docRevisionReason.trim()) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", revisionDocId);
    fd.append("note", docRevisionReason.trim());
    fd.append("revision_reason", docRevisionReason.trim());
    setBusyAction("request_doc_revision");
    startTransition(async () => {
      try {
        const res = await adminRequestShipmentDocumentRevisionAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم إرسال طلب تعديل المستند للعميل." });
          setRevisionDocId(null);
          setDocRevisionReason("");
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل إرسال طلب التعديل." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] requestDocRevision failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء إرسال طلب التعديل.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleAdminUploadDocument = async (
    slotType: FinalShipmentDocumentType,
    isApprovedSlot: boolean,
    e: React.FormEvent,
  ) => {
    e.preventDefault();
    if (isActionBusy) return;
    const slotFile = slotFiles[slotType] ?? null;
    if (!slotFile) {
      setFeedback({ type: "error", text: "يرجى اختيار ملف المستند لهذا البند أولاً." });
      return;
    }
    const validation = validateShipmentDocumentFile(slotFile);
    if (!validation.valid) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }
    const reason = (slotReasons[slotType] || "").trim();
    if (isApprovedSlot && reason.length < 3) {
      setFeedback({
        type: "error",
        text: "هذا المستند معتمد بالفعل؛ يرجى كتابة سبب الاستبدال (3 أحرف على الأقل) قبل الرفع.",
      });
      return;
    }

    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_type", slotType);
    fd.append("file", slotFile);
    if (reason) {
      fd.append("replacement_reason", reason);
    }

    setUploadingSlot(slotType);
    setBusyAction("upload_doc");
    startTransition(async () => {
      try {
        const res = await adminUploadShipmentDocumentAction(fd);
        if (res.success) {
          setFeedback({
            type: "success",
            text: res.message || "تم رفع المستند نيابة عن العميل بنجاح.",
          });
          setSlotFiles((prev) => ({ ...prev, [slotType]: null }));
          setSlotReasons((prev) => ({ ...prev, [slotType]: "" }));
          const inputEl = slotFileInputRefs.current[slotType];
          if (inputEl) inputEl.value = "";
          router.refresh();
        } else {
          setFeedback({
            type: "error",
            text: res.error || "تعذر رفع المستند.",
          });
        }
      } catch (err) {
        console.error("[admin-stage-modal] adminUploadDoc failed:", err);
        setFeedback({
          type: "error",
          text: formatActionErrorAr(
            err,
            "حدث خطأ غير متوقع أثناء رفع المستند. يرجى التحقق من حجم الملف والمحاولة مرة أخرى.",
          ),
        });
      } finally {
        setUploadingSlot(null);
        setBusyAction(null);
      }
    });
  };

  const handleStageAssignmentChange = (
    slot: ShipmentAssignmentSlot,
    memberId: string,
  ) => {
    if (isActionBusy) return;
    setFeedback(null);
    setBusyAction("assign");
    startTransition(async () => {
      try {
        const res = await assignShipmentStaffAction({
          shipmentId: shipment.id,
          roleSlot: slot,
          memberId: memberId || null,
        });
        if (res.success) {
          setFeedback({
            type: "success",
            text: res.message || "تم تحديث تعيين المرحلة بنجاح.",
          });
          router.refresh();
        } else {
          setFeedback({
            type: "error",
            text: res.error || "تعذر تحديث تعيين المرحلة.",
          });
        }
      } catch (err) {
        console.error("[admin-stage-modal] assignStaff failed:", err);
        setFeedback({
          type: "error",
          text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تحديث تعيين المرحلة."),
        });
      } finally {
        setBusyAction(null);
      }
    });
  };

  // Stage 04: Form 46 Gate Handler (Admin Only — Save or Confirm & Complete Stage 04)
  const handleSaveOrCompleteForm46 = async (targetStatus: "in_progress" | "completed") => {
    if (isActionBusy) return;
    const validation = validateForm46Number(form46Number);
    if (!validation.valid) {
      setForm46FieldError(validation.error);
      setFeedback({ type: "error", text: validation.error });
      return;
    }

    if (targetStatus === "completed" && approvedFinalDocsCountForStage4 < 4) {
      const msg = "يجب اعتماد المستندات النهائية الأربعة (4/4) أولاً قبل تأكيد رقم 46 وإتمام المرحلة 04.";
      setForm46FieldError(msg);
      setFeedback({ type: "error", text: msg });
      return;
    }

    setForm46FieldError(null);
    setFeedback(null);

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("stage_key", "stage_4_form_46");
    fd.append("status", targetStatus);
    fd.append("declaration_46_number", validation.value);
    fd.append("reference_number", validation.value);
    fd.append(
      "outcome",
      targetStatus === "completed"
        ? `تم استخراج وتأكيد رقم 46 الجمركي (${validation.value})`
        : `تم حفظ رقم 46 الجمركي (${validation.value}) بانتظار الإتمام`,
    );
    if (form46Notes.trim()) {
      fd.append("notes", form46Notes.trim());
    }
    if (form46DbRecord?.updated_at) {
      fd.append("expected_updated_at", form46DbRecord.updated_at);
    }

    setBusyAction("form46");
    startTransition(async () => {
      try {
        const res = await updateCustomsStageAction(fd);
        if (res.success) {
          setFeedback({
            type: "success",
            text:
              res.message ||
              (targetStatus === "completed"
                ? `تم تأكيد رقم 46 الجمركي (${validation.value}) وإتمام المرحلة 04 وفتح المرحلة 05 بنجاح.`
                : `تم حفظ رقم 46 الجمركي (${validation.value}) بنجاح. يمكنك الآن تأكيد إتمام المرحلة 04.`),
          });
          router.refresh();
        } else {
          setForm46FieldError(res.error || "تعذر حفظ رقم 46 الجمركي.");
          setFeedback({ type: "error", text: res.error || "تعذر حفظ رقم 46 الجمركي." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] form46 failed:", err);
        const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء حفظ رقم 46 الجمركي.");
        setForm46FieldError(msg);
        setFeedback({ type: "error", text: msg });
      } finally {
        setBusyAction(null);
      }
    });
  };

  // Stage 04: Type-Specific Procedures Sub-Process Handler
  const handleUpdateTypeProcedures = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("stage_key", "stage_4_type_procedures");
    fd.append("status", typeProcStatus);
    fd.append("outcome", typeProcOutcome);
    fd.append("reference_number", typeProcRef);
    fd.append("notes", typeProcNotes);
    fd.append("rejection_or_delay_reason", typeProcDelayReason);

    const targetRecord = journey?.stages?.find((s) => s.stage_key === "stage_4_type_procedures");
    if (targetRecord?.updated_at) {
      fd.append("expected_updated_at", targetRecord.updated_at);
    }

    setBusyAction("type_procedures");
    startTransition(async () => {
      try {
        const res = await updateCustomsStageAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم حفظ وتحديث إجراءات نوع البضاعة بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل تحديث إجراءات نوع البضاعة." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] typeProcedures failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تحديث إجراءات نوع البضاعة.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  // Generic DB Stage Update Handler (Stages 05, 06, 07, 08, 09, 10)
  const handleUpdateOperationalStage = async (targetDbKey: string, e: React.FormEvent) => {
    e.preventDefault();
    if (isActionBusy) return;
    setFeedback(null);

    if (targetDbKey === "stage_5_scouting" && stageStatus === "completed") {
      const scoutRow = journey?.stages?.find((s) => s.stage_key === "stage_5_scouting");
      if (!scoutRow?.assigned_to) {
        setFeedback({
          type: "error",
          text: "يجب تعيين كشاف للمرحلة قبل اعتماد اكتمال الكشف الميداني (أضف كشافًا من صفحة الفريق /team إذا لم يكن هناك عضو مسجل).",
        });
        return;
      }
    }

    if (targetDbKey === "stage_6_inspection" && stageStatus === "completed") {
      const inspectorRow = journey?.stages?.find((s) => s.stage_key === "stage_6_inspection");
      const foodRow = journey?.stages?.find((s) => s.stage_key === "stage_4_type_procedures");
      if (!inspectorRow?.assigned_to) {
        setFeedback({
          type: "error",
          text: "يجب تعيين معاين جمركي قبل اعتماد اكتمال المعاينة الجمركية (أضف معاينًا من صفحة الفريق /team إذا لم يكن هناك عضو مسجل).",
        });
        return;
      }
      if (shipment.goods_category === "food" && !foodRow?.assigned_to) {
        setFeedback({
          type: "error",
          text: "يجب تعيين معاين سلامة الغذاء قبل اعتماد اكتمال معاينة الشحنات الغذائية (أضف معاينًا من صفحة الفريق /team).",
        });
        return;
      }
    }

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("stage_key", targetDbKey);
    fd.append("status", stageStatus);
    fd.append("outcome", stageOutcome);
    fd.append("reference_number", stageRefNumber);
    fd.append("notes", stageNotes);
    fd.append("rejection_or_delay_reason", stageDelayReason);

    // Concurrency Token: send the exact record's updated_at
    const targetStageRecord =
      journey?.stages?.find((s) => s.stage_key === targetDbKey) ||
      (stage.dbStageRecord?.stage_key === targetDbKey ? stage.dbStageRecord : null);
    if (targetStageRecord?.updated_at) {
      fd.append("expected_updated_at", targetStageRecord.updated_at);
    }

    // Extra stage data payloads
    const extraData: Record<string, unknown> = {};

    if (stage.key === "07_data_entry") {
      extraData.customs_declaration_number = stageRefNumber;
      extraData.declaration_46_advisory = declaration46Advisory;
      // Preserve historical cargox data backward-compatibly without requiring active verification
      if (s7Data.cargox) {
        extraData.cargox = s7Data.cargox;
      }
    } else if (stage.key === "08_valuation") {
      extraData.customs_value_egp = customsValueAmount ? Number(customsValueAmount) : null;
      extraData.tariff_rate_percent = tariffRatePercent ? Number(tariffRatePercent) : null;
    } else if (stage.key === "09_settlement") {
      // Client-side Arabic validation before hitting server action
      const assessedNum = assessedAmount.trim() ? Number(assessedAmount) : 0;
      const paidOutNum = paidByOutAmount.trim() ? Number(paidByOutAmount) : 0;
      const collectedNum = collectedFromCustomer.trim() ? Number(collectedFromCustomer) : 0;

      if (assessedAmount.trim() && (isNaN(assessedNum) || assessedNum < 0)) {
        setFeedback({ type: "error", text: "قيمة إجمالي الرسوم الجمركية المقررة يجب أن تكون رقماً موجباً." });
        return;
      }
      if (settlementMode === "paid_by_out" && paidOutNum > 0) {
        if (assessedNum <= 0) {
          setFeedback({ type: "error", text: "يرجى إدخال إجمالي الرسوم الجمركية المقررة قبل تسجيل سداد OUT." });
          return;
        }
        if (paidOutNum > assessedNum) {
          setFeedback({ type: "error", text: "المبلغ المسدد من OUT للجمارك لا يمكن أن يتجاوز إجمالي الرسوم الجمركية المقررة." });
          return;
        }
        if (outPaymentReference.trim().length < 2) {
          setFeedback({ type: "error", text: "يرجى إدخال مرجع سداد OUT للجمارك (حرفان على الأقل)." });
          return;
        }
      }
      if (settlementMode === "customer_paid_direct" && directPaymentReceipt.trim()) {
        if (assessedNum <= 0) {
          setFeedback({ type: "error", text: "يرجى إدخال إجمالي الرسوم الجمركية المقررة مع إيصال السداد المباشر." });
          return;
        }
        if (directPaymentReceipt.trim().length < 2) {
          setFeedback({ type: "error", text: "رقم إيصال السداد المباشر الرسمي يجب أن يكون حرفين على الأقل." });
          return;
        }
      }
      if (collectedNum > 0 && customerCollectionRef.trim().length < 2) {
        setFeedback({ type: "error", text: "يرجى إدخال مرجع تحصيل العميل (حرفان على الأقل) عند تسجيل مبلغ محصل." });
        return;
      }

      fd.append("assessed_customs_amount", assessedAmount.trim());
      extraData.assessed_customs_amount = assessedAmount.trim() ? assessedNum : null;
      if (settlementMode === "customer_paid_direct") {
        fd.append("settlement_status", "customer_paid_direct");
        fd.append("customer_direct_payment_reference", directPaymentReceipt.trim());
        fd.append("amount_collected_from_customer", collectedFromCustomer.trim());
        fd.append("customer_collection_reference", customerCollectionRef.trim());
        fd.set("reference_number", directPaymentReceipt.trim() || customerCollectionRef.trim());
        extraData.settlement_status = "customer_paid_direct";
        extraData.customer_direct_payment_reference = directPaymentReceipt.trim() || null;
        extraData.amount_collected_from_customer = collectedFromCustomer.trim() ? collectedNum : null;
        extraData.customer_collection_reference = customerCollectionRef.trim() || null;
      } else {
        fd.append("settlement_status", "paid_by_out");
        fd.append("amount_paid_by_out", paidByOutAmount.trim());
        fd.append("duties_paid_by_out", paidOutNum > 0 ? "true" : "false");
        fd.append("out_payment_reference", outPaymentReference.trim());
        fd.append("amount_collected_from_customer", collectedFromCustomer.trim());
        fd.append("customer_collection_reference", customerCollectionRef.trim());
        fd.set("reference_number", customerCollectionRef.trim() || outPaymentReference.trim());
        extraData.settlement_status = "paid_by_out";
        extraData.amount_paid_by_out = paidByOutAmount.trim() ? paidOutNum : null;
        extraData.duties_paid_by_out = paidOutNum > 0;
        extraData.out_payment_reference = outPaymentReference.trim() || null;
        extraData.amount_collected_from_customer = collectedFromCustomer.trim() ? collectedNum : null;
        extraData.customer_collection_reference = customerCollectionRef.trim() || null;
      }
    } else if (stage.key === "10_clearance_release") {
      const trimmedPermit = releasePermitNumber.trim();
      if (!trimmedPermit) {
        setFeedback({
          type: "error",
          text: "يرجى إدخال رقم إذن الإفراج الجمركي النهائي قبل الحفظ.",
        });
        return;
      }
      extraData.release_permit_number = trimmedPermit;
      fd.set("reference_number", trimmedPermit);

      const targetData = (targetStageRecord?.stage_data || dbRecord?.stage_data || {}) as Record<string, unknown>;
      const existingPortExitAt = targetData.port_exit_at ? String(targetData.port_exit_at) : null;
      const existingDeliveredAt = targetData.delivered_at ? String(targetData.delivered_at) : null;

      // Port exit event
      if (portExitEvent) {
        extraData.port_exit_at = existingPortExitAt || new Date().toISOString();
      } else if (existingPortExitAt) {
        extraData.clear_port_exit = true;
        extraData.port_exit_at = null;
        fd.append("clear_port_exit", "true");
      }

      // Delivery event
      if (deliveryEvent) {
        extraData.delivered_at = existingDeliveredAt || new Date().toISOString();
      } else if (existingDeliveredAt) {
        extraData.clear_delivery = true;
        extraData.delivered_at = null;
        fd.append("clear_delivery", "true");
      }
    }

    fd.append("stage_data", JSON.stringify(extraData));

    setBusyAction("stage_save");
    startTransition(async () => {
      try {
        const res = await updateCustomsStageAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم حفظ وتحديث حالة المرحلة بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل تحديث المرحلة." });
        }
      } catch (err) {
        console.error("[admin-stage-modal] updateOperationalStage failed:", err);
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء حفظ المرحلة.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      isLoading={isLoading}
      preventClose={isPending}
      badge={stage.number}
      title={stage.title}
      subtitle={
        <>
          <span>{stage.assignedRoleLabel || "إدارة العمليات"}</span>
          <span>•</span>
          <span
            className={
              stage.isCompleted
                ? "ship-badge ship-badge--dark"
                : stage.isCurrent
                ? "ship-badge ship-badge--accent"
                : "ship-badge"
            }
          >
            {stage.statusLabel}
          </span>
        </>
      }
      feedback={feedback}
      footer={
        <div className="ship-row ship-row--between ship-row--wrap ship-grow">
          <span className="ship-muted">
            {stage.completedAt ? `اكتملت في: ${formatDateAr(stage.completedAt)}` : ""}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isPending}>
            إغلاق
          </Button>
        </div>
      }
    >
      {/* Cancelled Notice */}
      {isCancelled && (
        <div className="ship-alert ship-alert--danger" role="alert">
          <DynamicIcon name="XCircle" size={16} />
          <span>
            هذه الشحنة ملغاة؛ كافة إجراءات المراحل والتعديل مغلقة للقراءة فقط.
            {shipment.cancellation_reason
              ? ` السبب: ${shipment.cancellation_reason}`
              : ""}
          </span>
        </div>
      )}

      {/* Description & Requirements Banner */}
      <div className="ship-box">
        <strong className="ship-label">وصف المرحلة ومستهدفاتها:</strong>
        <p className="ship-section-subtitle">{stage.shortDescription}</p>
        {stage.prerequisiteText && (
          <div className="ship-alert ship-alert--accent">
            <span>⚠️ متطلب مسبق: {stage.prerequisiteText}</span>
          </div>
        )}
      </div>

      {/* Checklist (Completed & Outstanding Items) */}
      {stage.checklist && stage.checklist.length > 0 && (
        <div className="ship-card ship-card--compact">
          <div className="ship-row ship-row--between ship-row--wrap">
            <div className="ship-row ship-row--sm">
              <DynamicIcon name="CheckSquare" size={16} />
              <h4 className="ship-label">
                قائمة بنود التحقق للمرحلة ({stage.checklist.filter((c) => c.isCompleted).length}/{stage.checklist.length})
              </h4>
            </div>
            <span className="ship-badge">
              {stage.checklist.filter((c) => c.isCompleted).length === stage.checklist.length
                ? "مكتملة بالكامل ✓"
                : "قيد الاستيفاء"}
            </span>
          </div>
          <div className="ship-stack ship-stack--sm">
            {stage.checklist.map((item) => (
              <div
                key={item.id}
                className={
                  item.isCompleted
                    ? "ship-checklist-item ship-checklist-item--done"
                    : "ship-checklist-item"
                }
              >
                <span className="ship-checklist-check" aria-hidden="true">
                  {item.isCompleted && <DynamicIcon name="Check" size={12} />}
                </span>
                <div className="ship-stack ship-stack--xs ship-grow">
                  <div className="ship-row ship-row--sm ship-row--wrap">
                    <span className={item.isCompleted ? "font-bold" : "font-normal"}>{item.label}</span>
                    {item.status === "blocked" ? (
                      <span className="ship-badge ship-badge--dark">متوقف</span>
                    ) : item.status === "needs_correction" ? (
                      <span className="ship-badge ship-badge--dark">مطلوب تصحيح</span>
                    ) : item.isRequired && !item.isCompleted ? (
                      <span className="ship-badge ship-badge--accent-soft">إلزامي</span>
                    ) : !item.isRequired && !item.isCompleted ? (
                      <span className="ship-badge">غير مُعطِّل</span>
                    ) : null}
                  </div>
                  {item.detail && (
                    <div className="ship-muted">{item.detail}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 01: استقبال طلب الشحنة & تصنيف البضاعة
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "01_intake" && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 text-xs">
                <div>
                  <span className="text-neutral-500">العميل:</span>{" "}
                  <span className="font-bold text-neutral-900">{customer?.full_name || "—"}</span>
                </div>
                <div>
                  <span className="text-neutral-500">الشركة:</span>{" "}
                  <span className="font-bold text-neutral-900">{company?.name || "—"}</span>
                </div>
                <div>
                  <span className="text-neutral-500">ميناء الوصول:</span>{" "}
                  <span className="font-bold text-neutral-900">{shipment.port_of_arrival || "—"}</span>
                </div>
                <div>
                  <span className="text-neutral-500">بلد المنشأ:</span>{" "}
                  <span className="font-bold text-neutral-900">{shipment.country_of_origin || "—"}</span>
                </div>
              </div>

              <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                <form noValidate onSubmit={handleUpdateClassification} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    تصنيف نوع البضاعة والمسار الرقابي:
                  </label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as GoodsCategory)}
                    className="ship-select"
                  >
                    {GOODS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {GOODS_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    المسارات الرقابية المحددة:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {APPLICABLE_PROCEDURE_DEFINITIONS.map((proc) => {
                      const isChecked = selectedProcedures.includes(proc.id);
                      return (
                        <label
                          key={proc.id}
                          className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                            isChecked
                              ? "bg-yellow-50/60 border-yellow-400 font-medium"
                              : "bg-white border-neutral-200 text-neutral-600"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedProcedures([...selectedProcedures, proc.id]);
                              } else {
                                setSelectedProcedures(selectedProcedures.filter((p) => p !== proc.id));
                              }
                            }}
                            className="mt-0.5"
                          />
                          <div>
                            <div className="text-neutral-900 font-bold">{proc.name}</div>
                            <div className="text-[10px] text-neutral-500">{proc.authorityName}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    ملاحظات التصنيف الإجرائي:
                  </label>
                  <textarea
                    value={classificationNotes}
                    onChange={(e) => setClassificationNotes(e.target.value)}
                    rows={2}
                    placeholder="ملاحظات توجيهية لفريق المعاينة والتوثيق..."
                    className="ship-textarea"
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="btn--full"
                  isLoading={isPending}
                >
                  {isPending ? "جاري الحفظ..." : "حفظ تصنيف الشحنة ومساراتها"}
                </Button>
                </form>
              </fieldset>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 02: التسعير وموافقة العميل
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "02_pricing" && (
            !canViewPricing ? (
              <div
                role="alert"
                className="ship-alert ship-alert--warning ship-row ship-row--sm"
              >
                <DynamicIcon name="Lock" size={16} />
                <span>غير مصرح لك بعرض أو تعديل بيانات التسعير.</span>
              </div>
            ) : (
            <div className="flex flex-col gap-4">
              <div className="bg-neutral-50 p-4 rounded-xl border border-neutral-200 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-500">حالة التسعير الحالية:</span>
                  <span
                    className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                      pricing?.status === "customer_approved"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                        : pricing?.status === "negotiation_requested" || shipment.status === "negotiation"
                        ? "bg-amber-50 text-amber-800 border-amber-300"
                        : pricing?.final_price || shipment.status === "price_agreed"
                        ? "bg-blue-50 text-blue-800 border-blue-300"
                        : pricing?.estimated_min_price
                        ? "bg-yellow-50 text-yellow-800 border-yellow-300"
                        : "bg-neutral-100 text-neutral-600 border-neutral-300"
                    }`}
                  >
                    {pricing?.status === "customer_approved"
                      ? "تمت الموافقة على التسعير ✓"
                      : pricing?.status === "negotiation_requested" || shipment.status === "negotiation"
                      ? "طلب التفاوض على السعر"
                      : pricing?.final_price || shipment.status === "price_agreed"
                      ? "تم تحديد السعر النهائي"
                      : pricing?.estimated_min_price
                      ? "في انتظار موافقة العميل"
                      : "قيد إعداد عرض السعر"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-2 border-t border-neutral-200">
                  <div>
                    <span className="text-xs text-neutral-500">نطاق التقدير المبدئي:</span>
                    <div className="font-bold text-neutral-900 mt-0.5 text-sm font-mono">
                      {pricing?.estimated_min_price
                        ? `${pricing.estimated_min_price.toLocaleString("ar-EG")} - ${pricing.estimated_max_price?.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`
                        : "لم يتم التقدير بعد"}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-neutral-500">السعر النهائي المتفق عليه:</span>
                    <div className="font-bold text-neutral-900 mt-0.5 text-sm font-mono">
                      {pricing?.final_price
                        ? `${pricing.final_price.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`
                        : "بانتظار الاتفاق"}
                    </div>
                  </div>
                </div>

                {pricing?.customer_approved_at && (
                  <div className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 flex items-center gap-1.5">
                    <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>تم اعتماد السعر رسمياً من العميل بتاريخ: {formatDateAr(pricing.customer_approved_at)}</span>
                  </div>
                )}
              </div>

              {/* Action 1: Customer Negotiation Ongoing -> Admin Sets Final Price */}
              {canEditPricing &&
                (shipment.status === "negotiation" ||
                  pricing?.status === "negotiation_requested" ||
                  shipment.status === "price_agreed" ||
                  pricing?.status === "final_proposed") &&
                pricing?.status !== "customer_approved" && (
                  <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                    <form noValidate onSubmit={handleSetFinalPrice} className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                    <div className="flex items-start gap-2">
                      <DynamicIcon name="PhoneCall" className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                      <div>
                        <h4 className="text-xs font-bold text-amber-900">
                          {shipment.status === "negotiation" || pricing?.status === "negotiation_requested"
                            ? "مطلوب تسجيل السعر النهائي بعد التفاوض"
                            : "تعديل السعر النهائي المتفق عليه"}
                        </h4>
                        <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                          يتم التواصل والتفاوض مع العميل هاتفياً، ثم يُسجل السعر النهائي المتفق عليه هنا لإرساله لموافقته الرسمية.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-neutral-800 mb-1">
                        السعر النهائي المتفق عليه ({pricingCurrency}):
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={finalPriceInput}
                        onChange={(e) => setFinalPriceInput(e.target.value)}
                        placeholder="مثال: 5500"
                        className="ship-input ship-input--mono"
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      className="btn--full"
                      disabled={!finalPriceInput}
                      isLoading={isPending}
                    >
                      <DynamicIcon name="Check" size={15} />
                      <span>{isPending ? "جاري الحفظ..." : "تسجيل السعر النهائي وإرساله للعميل"}</span>
                    </Button>
                    </form>
                  </fieldset>
                )}

              {/* Action 2: Initial Estimate Submission / Edit */}
              {canEditPricing &&
                (shipment.status === "awaiting_pricing" ||
                  shipment.status === "price_proposed" ||
                  isEditingEstimate ||
                  (!pricing?.estimated_min_price && pricing?.status !== "customer_approved")) && (
                <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                  <form noValidate onSubmit={handleSubmitEstimate} className="p-4 bg-white border border-neutral-200 rounded-xl space-y-3 shadow-xs">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
                        <DynamicIcon name="DollarSign" className="w-4 h-4 text-accent" />
                        <span>{pricing?.estimated_min_price ? "تعديل تقدير السعر المبدئي" : "تقديم التقدير المالي المبدئي"}</span>
                      </h4>
                      {pricing?.estimated_min_price && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isActionBusy}
                          onClick={() => setIsEditingEstimate(!isEditingEstimate)}
                        >
                          {isEditingEstimate ? "إلغاء التعديل" : "تعديل التقدير"}
                        </Button>
                      )}
                    </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">الحد الأدنى للتقدير:</label>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        required
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        placeholder="مثال: 3000"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">الحد الأقصى للتقدير:</label>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        required
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        placeholder="مثال: 5000"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">العملة:</label>
                    <select
                      value={pricingCurrency}
                      onChange={(e) => setPricingCurrency(e.target.value)}
                      className="ship-select"
                    >
                      <option value="EGP">جنيه مصري (EGP)</option>
                      <option value="USD">دولار أمريكي (USD)</option>
                      <option value="EUR">يورو (EUR)</option>
                    </select>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="btn--full"
                    disabled={!minPrice || !maxPrice}
                    isLoading={isPending}
                  >
                    <DynamicIcon name="Send" size={15} />
                    <span>{isPending ? "جاري الإرسال..." : "حفظ وإرسال عرض السعر للعميل"}</span>
                  </Button>
                  </form>
                </fieldset>
              )}

              {!canEditPricing && (
                <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-600">
                  وضع القراءة فقط — إدارة التسعير مقصورة على مدير النظام.
                </div>
              )}

              {onSelectTab && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="btn--full"
                  onClick={() => {
                    onClose();
                    onSelectTab("pricing");
                  }}
                >
                  <span>عرض التبويب الكامل لإدارة التسعير والمستندات</span>
                  <DynamicIcon name="ChevronLeft" size={15} />
                </Button>
              )}

              {/* Duty Estimate Card & Staff Edit Form */}
              <div className="ship-stack ship-stack--sm">
                {currentDutyEstimate && !isEditingDutyEstimate && (
                  <DutyEstimateCard
                    estimate={currentDutyEstimate}
                    canEdit={canEditDutyEstimate}
                    onEditClick={() => setIsEditingDutyEstimate(true)}
                  />
                )}

                {canEditDutyEstimate && (isEditingDutyEstimate || !currentDutyEstimate) && (
                  isEditingDutyEstimate ? (
                    <DutyEstimateForm
                      mode={currentDutyEstimate ? "override" : "shipment"}
                      shipmentId={shipment.id}
                      initialEstimate={currentDutyEstimate}
                      defaultFxDate={getCairoTodayIso()}
                      defaultOrigin={shipment.country_of_origin || ""}
                      defaultNetWeight={
                        shipment.gross_weight != null ? String(shipment.gross_weight) : ""
                      }
                      onSaved={(saved) => {
                        setCurrentDutyEstimate(saved);
                        setIsEditingDutyEstimate(false);
                        router.refresh();
                      }}
                      onCancel={() => setIsEditingDutyEstimate(false)}
                    />
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setIsEditingDutyEstimate(true)}
                    >
                      <DynamicIcon name="Calculator" size={14} />
                      <span>إضافة / تعديل التقدير الجمركي</span>
                    </Button>
                  )
                )}
              </div>
            </div>
            )
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 03: مراجعة الفاتورة وإجراءات نافذة
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "03_invoice_nafeza" && (
            <div className="flex flex-col gap-5">
              {/* Part 1: Preliminary Invoice Review */}
              <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
                    <DynamicIcon name="FileText" size={14} />
                    <span>مراجعة وتدقيق الفاتورة المبدئية للشحنة</span>
                  </h4>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded border font-medium ${
                      preliminaryInvoiceDoc?.status === "approved"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : preliminaryInvoiceDoc?.status === "revision_required"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : "bg-neutral-100 text-neutral-600 border-neutral-300"
                    }`}
                  >
                    {preliminaryInvoiceDoc?.status === "approved"
                      ? "معتمدة ✓"
                      : preliminaryInvoiceDoc?.status === "revision_required"
                      ? "مطلوب تعديل"
                      : preliminaryInvoiceDoc
                      ? "بانتظار المراجعة"
                      : "لم تُرفع بعد"}
                  </span>
                </div>

                {preliminaryInvoiceDoc ? (
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-200">
                    <span dir="ltr" className="ship-ltr text-xs text-neutral-600 truncate max-w-xs">
                      {preliminaryInvoiceDoc.file_name}
                    </span>
                    <div className="ship-row ship-row--sm">
                      {onPreviewDocument && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onPreviewDocument(preliminaryInvoiceDoc)}
                        >
                          <DynamicIcon name="Eye" size={14} />
                          <span>معاينة</span>
                        </Button>
                      )}
                      {preliminaryInvoiceDoc.status !== "approved" && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isActionBusy}
                          isLoading={isPending}
                          onClick={handleApproveInvoice}
                        >
                          اعتماد الفاتورة
                        </Button>
                      )}
                      {preliminaryInvoiceDoc.status !== "revision_required" && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isActionBusy}
                          onClick={() => setShowInvoiceRevisionForm(!showInvoiceRevisionForm)}
                        >
                          طلب تعديل
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-neutral-500 py-1">
                    لم يقم العميل برفع الفاتورة المبدئية بعد.
                  </div>
                )}

                {showInvoiceRevisionForm && (
                  <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                    <form noValidate onSubmit={handleRequestInvoiceRevision} className="flex flex-col gap-2 pt-2 border-t">
                    <label className="text-xs font-bold text-neutral-800">سبب طلب التعديل:</label>
                    <textarea
                      value={invoiceRevisionNote}
                      onChange={(e) => setInvoiceRevisionNote(e.target.value)}
                      rows={2}
                      placeholder="اذكر البنود أو الأخطاء المطلوب تصحيحها في الفاتورة المبدئية..."
                      className="ship-textarea"
                    />
                    <div className="ship-row ship-row--end">
                      <Button
                        type="submit"
                        variant="danger"
                        size="sm"
                        disabled={!invoiceRevisionNote.trim()}
                        isLoading={isPending}
                      >
                        إرسال ملاحظات التعديل للعميل
                      </Button>
                    </div>
                    </form>
                  </fieldset>
                )}
              </div>

              {/* Part 2: Nafeza Procedures & ACID */}
              <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
                    <DynamicIcon name="Shield" size={14} />
                    <span>تتبع إجراءات نافذة ورقم ACID</span>
                  </h4>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded border font-medium ${
                      hasInvalidStoredAcid
                        ? "bg-rose-600 text-white border-rose-700"
                        : acid?.status === "issued"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : acid?.status === "processing"
                        ? "bg-yellow-50 text-yellow-800 border-yellow-300"
                        : "bg-neutral-100 text-neutral-600 border-neutral-300"
                    }`}
                  >
                    {hasInvalidStoredAcid
                      ? "رقم غير صالح"
                      : acid?.status === "issued"
                      ? "تم الإصدار والتوثيق ✓"
                      : acid?.status === "processing"
                      ? "قيد الإصدار لدى نافذة"
                      : "بانتظار التقديم"}
                  </span>
                </div>

                {hasInvalidStoredAcid && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed"
                  >
                    <strong>تنبيه — رقم غير صالح:</strong> الرقم المسجل حاليًا (
                    <span dir="ltr" className="font-mono font-bold">{acid?.acid_number}</span>
                    ) لا يتكون من 19 رقمًا. يرجى إدخال الرقم الرسمي الصحيح (19 رقمًا) لتصحيحه وتوثيق التعديل في سجل التدقيق.
                  </div>
                )}

                <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                  <form noValidate onSubmit={handleIssueAcid} className="flex flex-col gap-3 pt-2 border-t border-neutral-200">
                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">
                      {isAlreadyIssuedAcid
                        ? "تصحيح رقم ACID الصادر (19 رقمًا — للمشرف فقط):"
                        : "رقم ACID الصادر (19 رقمًا):"}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={19}
                      value={acidInputNumber}
                      onChange={(e) => {
                        setAcidInputNumber(e.target.value);
                        if (acidFieldError) setAcidFieldError(null);
                      }}
                      placeholder="مثال: 1234567890123456789"
                      aria-invalid={Boolean(acidFieldError)}
                      className={acidFieldError ? "ship-input ship-input--mono ship-input--error" : "ship-input ship-input--mono"}
                    />
                    {acidFieldError && (
                      <p role="alert" className="mt-1.5 text-xs font-bold text-rose-600">
                        {acidFieldError}
                      </p>
                    )}
                  </div>

                  {isAlreadyIssuedAcid && (
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">
                        سبب التصحيح (يُوثّق في سجل التدقيق):
                      </label>
                      <input
                        type="text"
                        value={acidCorrectionReason}
                        onChange={(e) => setAcidCorrectionReason(e.target.value)}
                        placeholder="مثال: تصحيح رقم ناقص إلى الرقم الرسمي المكون من 19 رقمًا"
                        className="ship-input"
                      />
                    </div>
                  )}

                  <div className="ship-row ship-row--sm ship-row--wrap">
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      className="ship-grow"
                      disabled={!acidInputNumber.trim()}
                      isLoading={isPending}
                    >
                      {isAlreadyIssuedAcid ? "تصحيح وتحديث رقم ACID" : "توثيق واعتماد رقم ACID"}
                    </Button>
                    {acid?.status !== "processing" && acid?.status !== "issued" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        disabled={isPending}
                        onClick={handleStartAcidProcessing}
                      >
                        بدء إجراءات نافذة
                      </Button>
                    )}
                  </div>
                  </form>
                </fieldset>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 04: مراجعة مستندات الشحنة واستكمالها + إجراءات نوع البضاعة
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "04_documents" && (
            <div className="flex flex-col gap-6">
              {/* ── Section A: Final Shipment Documents (4 Required) ── */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-neutral-900 text-white text-[11px] font-black flex items-center justify-center">أ</span>
                    <h3 className="text-xs sm:text-sm font-black text-neutral-950">
                      مستندات الشحن النهائية الأربعة الإلزامية:
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-neutral-500 font-bold">
                    معتمد ({documents.filter((d) => ["commercial_invoice", "packing_list", "bill_of_lading", "certificate_of_origin"].includes(matchFinalDocumentType(d.document_type) || "") && d.status === "approved").length}/4)
                  </span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {(
                    [
                      { type: "commercial_invoice", label: "الفاتورة التجارية النهائية (Commercial Invoice)" },
                      { type: "packing_list", label: "بيان العبوة النهائي (Packing List)" },
                      { type: "bill_of_lading", label: "بوليصة الشحن (Bill of Lading)" },
                      { type: "certificate_of_origin", label: "شهادة المنشأ الرسمية (Certificate of Origin)" },
                    ] as const
                  ).map((item) => {
                    const doc = documents.find((d) => matchFinalDocumentType(d.document_type) === item.type);
                    const isApproved = doc?.status === "approved";
                    const isRevision = doc?.status === "revision_required";
                    const uploadRev = doc ? latestUploadReviewByDocId.get(doc.id) : undefined;
                    const isUploadedByAdmin = Boolean(
                      uploadRev &&
                        ((uploadRev.performed_by &&
                          uploadRev.performed_by !== shipment.customer_id) ||
                          uploadRev.note?.includes("نيابة عن العميل")),
                    );

                    const selectedSlotFile = slotFiles[item.type] ?? null;
                    const slotReason = slotReasons[item.type] || "";
                    const isSlotUploading = uploadingSlot === item.type;

                    return (
                      <div
                        key={item.type}
                        className="p-3 bg-neutral-50 rounded-xl border border-neutral-200/90 flex flex-col gap-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-neutral-900 truncate">{item.label}</div>
                            <div className="text-[11px] text-neutral-500 mt-0.5 truncate">
                              {doc ? (
                                <span dir="ltr" className="ship-ltr">
                                  {doc.file_name}
                                </span>
                              ) : (
                                "لم يتم رفع المستند بعد من العميل"
                              )}
                            </div>
                            {isUploadedByAdmin && (
                              <div className="text-[11px] text-blue-700 font-semibold mt-0.5">
                                رفعها فريق OUT نيابة عن العميل
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0 self-end sm:self-center">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md border font-bold shrink-0 ${
                                isApproved
                                  ? "bg-neutral-950 text-accent border-neutral-800"
                                  : isRevision
                                  ? "bg-neutral-100 text-neutral-900 border-neutral-300"
                                  : doc
                                  ? "bg-yellow-50 text-yellow-900 border-yellow-300"
                                  : "bg-neutral-100 text-neutral-400 border-neutral-200"
                              }`}
                            >
                              {isApproved
                                ? "معتمد ✓"
                                : isRevision
                                ? "مطلوب تعديل"
                                : doc
                                ? "بانتظار المراجعة"
                                : "مفقود"}
                            </span>

                            {doc && onPreviewDocument && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => onPreviewDocument(doc)}
                              >
                                معاينة
                              </Button>
                            )}

                            {doc && !isApproved && (
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                disabled={isActionBusy}
                                isLoading={approvingDocId === doc.id}
                                onClick={() => handleApproveDocument(doc.id)}
                              >
                                {approvingDocId === doc.id ? "جاري الاعتماد..." : "اعتماد"}
                              </Button>
                            )}

                            {doc && !isRevision && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isActionBusy}
                                onClick={() => {
                                  setRevisionDocId(doc.id);
                                  setDocRevisionReason("");
                                }}
                              >
                                طلب تعديل
                              </Button>
                            )}
                          </div>
                        </div>

                        {currentUserRole === "admin" && (
                          <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                            <form
                              noValidate
                              onSubmit={(e) => handleAdminUploadDocument(item.type, isApproved, e)}
                              className="pt-2.5 border-t border-neutral-200/80 flex flex-col gap-2"
                            >
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <input
                                ref={(el) => {
                                  slotFileInputRefs.current[item.type] = el;
                                }}
                                id={`admin-stage4-upload-${item.type}`}
                                data-slot-upload={item.type}
                                type="file"
                                accept=".pdf,image/jpeg,image/png,image/webp"
                                disabled={isActionBusy}
                                aria-label={
                                  isApproved
                                    ? `استبدال المستند المعتمد — ${item.label}`
                                    : doc
                                    ? `استبدال — ${item.label}`
                                    : `رفع — ${item.label}`
                                }
                                onChange={(e) => {
                                  const f = e.target.files?.[0] ?? null;
                                  setSlotFiles((prev) => ({ ...prev, [item.type]: f }));
                                }}
                                className="ship-input flex-1"
                              />
                              <Button
                                type="submit"
                                variant={isApproved || doc ? "secondary" : "primary"}
                                size="sm"
                                disabled={
                                  isActionBusy ||
                                  !selectedSlotFile ||
                                  (isApproved && slotReason.trim().length < 3)
                                }
                                isLoading={isSlotUploading}
                              >
                                <DynamicIcon name={doc ? "RefreshCw" : "Upload"} size={13} />
                                <span>
                                  {isSlotUploading
                                    ? "جاري الرفع..."
                                    : isApproved
                                    ? "استبدال المعتمد"
                                    : doc
                                    ? "استبدال الملف"
                                    : "رفع المستند"}
                                </span>
                              </Button>
                            </div>
                            {isApproved && (
                              <input
                                id={`admin-stage4-reason-${item.type}`}
                                data-slot-reason={item.type}
                                type="text"
                                value={slotReason}
                                disabled={isActionBusy}
                                onChange={(e) =>
                                  setSlotReasons((prev) => ({
                                    ...prev,
                                    [item.type]: e.target.value,
                                  }))
                                }
                                placeholder="سبب استبدال المستند المعتمد (إلزامي، 3 أحرف على الأقل)..."
                                aria-label={`سبب استبدال ${item.label}`}
                                className="ship-input"
                              />
                            )}
                            </form>
                          </fieldset>
                        )}
                      </div>
                    );
                  })}
                </div>

                {revisionDocId && (
                  <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                    <form noValidate onSubmit={handleRequestDocRevision} className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-300 flex flex-col gap-2.5">
                    <label className="text-xs font-bold text-neutral-900">
                      سبب طلب تعديل المستند وإعادته للعميل:
                    </label>
                    <textarea
                      value={docRevisionReason}
                      onChange={(e) => setDocRevisionReason(e.target.value)}
                      rows={2}
                      placeholder="وضح الملاحظات والأخطاء المطلوب تصحيحها..."
                      className="ship-textarea"
                    />
                    <div className="ship-row ship-row--end ship-row--sm">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => setRevisionDocId(null)}
                      >
                        إلغاء
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={!docRevisionReason.trim()}
                        isLoading={isPending}
                      >
                        إرسال طلب التعديل
                      </Button>
                    </div>
                    </form>
                  </fieldset>
                )}
              </div>

              {/* ── Section B: Form 46 Customs Declaration Gate (Admin Only) ── */}
              <div className="flex flex-col gap-3 pt-3 border-t border-neutral-200">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-accent text-accent-ink text-[11px] font-black flex items-center justify-center">ب</span>
                    <h3 className="text-xs sm:text-sm font-black text-neutral-950">
                      استخراج وتأكيد رقم 46 الجمركي (بوابة المرحلة 05):
                    </h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      isForm46AlreadyConfirmed
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : initialForm46Number
                        ? "bg-yellow-50 text-yellow-900 border-yellow-300"
                        : "bg-neutral-100 text-neutral-600 border-neutral-300"
                    }`}
                  >
                    {isForm46AlreadyConfirmed
                      ? "مؤكد ومكتمل ✓"
                      : initialForm46Number
                      ? "محفوظ — بانتظار إتمام المرحلة"
                      : "بانتظار تسجيل رقم 46"}
                  </span>
                </div>

                <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 flex flex-col gap-3">
                  <p className="text-xs text-neutral-600 leading-relaxed m-0">
                    تسجيل وتأكيد رقم 46 الجمركي إلزامي (للمشرف فقط) قبل إتمام المرحلة 04 وفتح المرحلة 05 (الكشف الميداني).
                  </p>

                  <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                    <form
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveOrCompleteForm46("in_progress");
                      }}
                      className="flex flex-col gap-3"
                    >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="stage4-form46-number"
                          className="block text-xs font-bold text-neutral-900 mb-1"
                        >
                          رقم 46 الجمركي <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="stage4-form46-number"
                          type="text"
                          dir="ltr"
                          value={form46Number}
                          onChange={(e) => {
                            setForm46Number(e.target.value);
                            if (form46FieldError) setForm46FieldError(null);
                          }}
                          placeholder="مثال: 46-2026-10293"
                          aria-invalid={Boolean(form46FieldError)}
                          className={form46FieldError ? "ship-input ship-input--mono ship-input--error" : "ship-input ship-input--mono"}
                        />
                        {form46FieldError && (
                          <p role="alert" className="mt-1 text-xs font-bold text-rose-600">
                            {form46FieldError}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="stage4-form46-notes"
                          className="block text-xs font-bold text-neutral-700 mb-1"
                        >
                          ملاحظات التوثيق (اختياري):
                        </label>
                        <input
                          id="stage4-form46-notes"
                          type="text"
                          value={form46Notes}
                          onChange={(e) => setForm46Notes(e.target.value)}
                          placeholder="مثال: رقم القيد الصادر من جمرك الإسكندرية"
                          className="ship-input"
                        />
                      </div>
                    </div>

                    {approvedFinalDocsCountForStage4 < 4 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900">
                        المستندات النهائية المعتمدة حاليًا ({approvedFinalDocsCountForStage4}/4). يمكنك حفظ رقم 46 الآن، وسيتم تفعيل إتمام المرحلة 04 فور اعتماد المستندات الأربعة.
                      </div>
                    )}

                    <div className="ship-row ship-row--sm ship-row--wrap">
                      <Button
                        type="submit"
                        variant="ghost"
                        size="md"
                        isLoading={isPending}
                      >
                        {isPending ? "جاري الحفظ..." : "حفظ رقم 46"}
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        className="ship-grow"
                        disabled={approvedFinalDocsCountForStage4 < 4}
                        isLoading={isPending}
                        onClick={() => handleSaveOrCompleteForm46("completed")}
                      >
                        {isForm46AlreadyConfirmed
                          ? "تحديث رقم 46 وتأكيد إتمام المرحلة 04"
                          : "تأكيد رقم 46 وإتمام المرحلة 04 (فتح المرحلة 05)"}
                      </Button>
                    </div>
                    </form>
                  </fieldset>
                </div>
              </div>

              {/* ── Section C: Conditional Type-Specific Procedures ── */}
              <div className="flex flex-col gap-3 pt-3 border-t border-neutral-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-neutral-200 text-neutral-900 text-[11px] font-black flex items-center justify-center">ج</span>
                    <h3 className="text-xs sm:text-sm font-black text-neutral-950">
                      إجراءات حسب نوع البضاعة وجهات العرض:
                    </h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      stage.typeProceduresSubProcess?.isApplicable
                        ? "bg-yellow-50 text-yellow-900 border-yellow-300"
                        : "bg-neutral-100 text-neutral-500 border-neutral-200"
                    }`}
                  >
                    {stage.typeProceduresSubProcess?.isApplicable
                      ? "خاضعة لجهات عرض تخصصية"
                      : "غير منطبق (بضائع عامة)"}
                  </span>
                </div>

                <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 text-xs text-neutral-600 leading-relaxed">
                  {stage.typeProceduresSubProcess?.isApplicable
                    ? "هذه الشحنة خاضعة للجهات الرقابية المختصة (سلامة الغذاء / الحجر الزراعي / الرقابة الصناعية). يرجى استيفاء وتوثيق نتائج الفحص والمطابقة أدناه."
                    : "الشحنة مصنفة بضائع عامة ولا تتطلب جهات عرض تخصصية إضافية، مع بقاء المستندات الأربعة إلزامية دائماً."}
                </div>

                {(stage.typeProceduresSubProcess?.isApplicable || (typeProcRecord && typeProcRecord.status !== "not_applicable")) && (
                  <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                    <form noValidate onSubmit={handleUpdateTypeProcedures} className="flex flex-col gap-3 p-3.5 bg-neutral-50/60 rounded-xl border border-neutral-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-neutral-800 mb-1">
                          حالة إجراءات جهة العرض:
                        </label>
                        <select
                          value={typeProcStatus}
                          onChange={(e) => setTypeProcStatus(e.target.value as CustomsStageStatus)}
                          className="ship-select"
                        >
                          <option value="in_progress">قيد التنفيذ / سحب العينات</option>
                          <option value="awaiting_external_response">بانتظار إفادات اللجان الرقابية</option>
                          <option value="completed">مكتمل ومعتمد رسمياً</option>
                          <option value="needs_correction">ملاحظات أو فروقات فحص</option>
                          <option value="blocked">متوقف / مانع تشغيلي</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-neutral-800 mb-1">
                          رقم المرجع / الإفادة الرسمية:
                        </label>
                        <input
                          type="text"
                          value={typeProcRef}
                          onChange={(e) => setTypeProcRef(e.target.value)}
                          placeholder="رقم مرجع المحضر أو الموافقة"
                          className="ship-input ship-input--mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-neutral-800 mb-1">
                        نتيجة الفحص ومحضر المطابقة:
                      </label>
                      <input
                        type="text"
                        value={typeProcOutcome}
                        onChange={(e) => setTypeProcOutcome(e.target.value)}
                        placeholder="مثال: تمت مطابقة العينات وصدور موافقة سلامة الغذاء رقم 8812"
                        className="ship-input"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-neutral-800 mb-1">
                        ملاحظات جهة العرض:
                      </label>
                      <textarea
                        value={typeProcNotes}
                        onChange={(e) => setTypeProcNotes(e.target.value)}
                        placeholder="ملاحظات لجان الفحص وسحب العينات..."
                        rows={2}
                        className="ship-textarea"
                      />
                    </div>

                    {(typeProcStatus === "blocked" || typeProcStatus === "needs_correction") && (
                      <div>
                        <label className="block text-xs font-bold text-rose-700 mb-1">
                          سبب التأخير أو التعليق:
                        </label>
                        <input
                          type="text"
                          value={typeProcDelayReason}
                          onChange={(e) => setTypeProcDelayReason(e.target.value)}
                          placeholder="اكتب سبب التعليق أو التأخير..."
                          className="ship-input"
                        />
                      </div>
                    )}

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      className="btn--full"
                      isLoading={isPending}
                    >
                      حفظ وتحديث إجراءات نوع البضاعة
                    </Button>
                    </form>
                  </fieldset>
                )}
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 05: الكشف الميداني (Field Scouting - stage_5_scouting only)
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "05_scouting" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_5_scouting", e)}
                className="flex flex-col gap-4"
              >
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200/90 text-xs flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-neutral-950">الكشف الميداني في ساحة الوصول:</span>
                  <span className="text-[11px] font-bold text-neutral-600 bg-neutral-200/70 px-2 py-0.5 rounded-md">
                    الدور المسؤول: كشاف (Scout)
                  </span>
                </div>
                <p className="text-neutral-500 text-[11px] leading-relaxed">
                  التحقق الميداني من وصول الحاوية في الساحة، مطابقة رقم الحاوية، فحص إذن التسليم، وتوثيق سلامة الأختام الجمركية.
                </p>

                {(() => {
                  const scoutRow = journey?.stages?.find((s) => s.stage_key === "stage_5_scouting");
                  const scouts = assignableStaff.filter((m) => m.role === "scout");
                  return (
                    <div className="pt-2 border-t border-neutral-200 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-neutral-700 font-semibold">
                          الكشاف المعيّن:{" "}
                          <strong>{scoutRow?.assigned_to_name || "غير معيّن"}</strong>
                        </span>
                        {currentUserRole === "admin" && (
                          <div className="min-w-[200px]">
                            <select
                              aria-label="تعيين الكشاف لهذه المرحلة"
                              className="ship-select"
                              value={scoutRow?.assigned_to || ""}
                              disabled={isActionBusy || scouts.length === 0}
                              onChange={(e) => handleStageAssignmentChange("scout", e.target.value)}
                            >
                              <option value="">
                                {scouts.length === 0
                                  ? "— لا يوجد كشاف في الفريق بعد —"
                                  : "— مسح التعيين —"}
                              </option>
                              {scouts.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.full_name || s.email}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                      {scouts.length === 0 && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2 flex-wrap">
                          <span>لا يوجد أي عضو بدور «كشاف» حالياً في الفريق، ولا يمكن إتمام المرحلة بدون تعيين كشاف.</span>
                          {currentUserRole === "admin" && (
                            <Link href="/team" className="font-bold underline shrink-0">
                              إضافة كشاف من صفحة الفريق (/team)
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  حالة الكشف الميداني:
                </label>
                <select
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد الكشف الميداني في الساحة</option>
                  <option value="completed">مكتمل والأختام سليمة تماماً</option>
                  <option value="needs_correction">ملاحظات على الأختام أو الحاوية</option>
                  <option value="blocked">متوقف / الحاوية لم تصل للساحة</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  رقم إذن التسليم الملاحي / الكشف:
                </label>
                <input
                  type="text"
                  value={stageRefNumber}
                  onChange={(e) => setStageRefNumber(e.target.value)}
                  placeholder="رقم إذن التسليم الملاحي أو قيد الكشف"
                  className="ship-input ship-input--mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  نتيجة الكشف الميداني وسلامة الأختام:
                </label>
                <input
                  type="text"
                  value={stageOutcome}
                  onChange={(e) => setStageOutcome(e.target.value)}
                  placeholder="مثال: الحاوية وصلت بالساحة والأختام الملاحية والجمركية سليمة 100%"
                  className="ship-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  ملاحظات الكشاف الميداني:
                </label>
                <textarea
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                  placeholder="ملاحظات وصول الحاوية، موضعها بالساحة، والأختام..."
                  rows={2}
                  className="ship-textarea"
                />
              </div>

              {(stageStatus === "blocked" || stageStatus === "needs_correction") && (
                <div>
                  <label className="block text-xs font-bold text-rose-700 mb-1">
                    سبب التأخير أو التعليق:
                  </label>
                  <input
                    type="text"
                    value={stageDelayReason}
                    onChange={(e) => setStageDelayReason(e.target.value)}
                    placeholder="اكتب سبب التعليق أو التأخير..."
                    className="ship-input"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="btn--full"
                isLoading={isPending}
              >
                حفظ وتحديث نتائج الكشف الميداني
              </Button>
              </form>
            </fieldset>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 06: المعاينة (Customs Inspection - stage_6_inspection only)
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "06_inspection" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_6_inspection", e)}
                className="flex flex-col gap-4"
              >
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200/90 text-xs flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-neutral-950">المعاينة الجمركية الدقيقة:</span>
                  <span className="text-[11px] font-bold text-neutral-600 bg-neutral-200/70 px-2 py-0.5 rounded-md">
                    الدور المسؤول: معاين جمركي (Inspector)
                  </span>
                </div>
                <p className="text-neutral-500 text-[11px] leading-relaxed">
                  فتح الطرود، مطابقة الأصناف والأوزان والكميات مع الفواتير والبيانات، وتحرير وتوثيق محضر المعاينة الجمركية الرسمي.
                </p>

                {(() => {
                  const inspectorRow = journey?.stages?.find((s) => s.stage_key === "stage_6_inspection");
                  const foodRow = journey?.stages?.find((s) => s.stage_key === "stage_4_type_procedures");
                  const inspectors = assignableStaff.filter((m) => m.role === "inspector");
                  return (
                    <div className="pt-2 border-t border-neutral-200 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-neutral-700 font-semibold">
                          المعاين الجمركي المعيّن:{" "}
                          <strong>{inspectorRow?.assigned_to_name || "غير معيّن"}</strong>
                        </span>
                        {currentUserRole === "admin" && (
                          <div className="min-w-[200px]">
                            <select
                              aria-label="تعيين المعاين لهذه المرحلة"
                              className="ship-select"
                              value={inspectorRow?.assigned_to || ""}
                              disabled={isActionBusy || inspectors.length === 0}
                              onChange={(e) => handleStageAssignmentChange("inspector", e.target.value)}
                            >
                              <option value="">
                                {inspectors.length === 0
                                  ? "— لا يوجد معاين في الفريق بعد —"
                                  : "— مسح التعيين —"}
                              </option>
                              {inspectors.map((ins) => (
                                <option key={ins.id} value={ins.id}>
                                  {ins.full_name || ins.email}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      {shipment.goods_category === "food" && (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-neutral-700 font-semibold">
                            معاين سلامة الغذاء المعيّن:{" "}
                            <strong>{foodRow?.assigned_to_name || "غير معيّن"}</strong>
                          </span>
                          {currentUserRole === "admin" && (
                            <div className="min-w-[200px]">
                              <select
                                aria-label="تعيين معاين سلامة الغذاء"
                                className="ship-select"
                                value={foodRow?.assigned_to || ""}
                                disabled={isActionBusy || inspectors.length === 0}
                                onChange={(e) => handleStageAssignmentChange("food_inspector", e.target.value)}
                              >
                                <option value="">
                                  {inspectors.length === 0
                                    ? "— لا يوجد معاين في الفريق بعد —"
                                    : "— مسح التعيين —"}
                                </option>
                                {inspectors.map((ins) => (
                                  <option key={ins.id} value={ins.id}>
                                    {ins.full_name || ins.email}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}

                      {inspectors.length === 0 && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2 flex-wrap">
                          <span>لا يوجد أي عضو بدور «معاين» حالياً في الفريق، ولا يمكن إتمام المعاينة بدون تعيين معاين.</span>
                          {currentUserRole === "admin" && (
                            <Link href="/team" className="font-bold underline shrink-0">
                              إضافة معاين من صفحة الفريق (/team)
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  حالة المعاينة الجمركية:
                </label>
                <select
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد المعاينة وفتح الطرود</option>
                  <option value="completed">معاينة مكتملة ومطابقة رسمياً</option>
                  <option value="needs_correction">فروقات أوزان أو أصناف تستوجب تصحيح</option>
                  <option value="blocked">معاينة متوقفة / حظر أو ضبط</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  رقم محضر المعاينة الجمركية الرسمي:
                </label>
                <input
                  type="text"
                  value={stageRefNumber}
                  onChange={(e) => setStageRefNumber(e.target.value)}
                  placeholder="رقم المحضر الجمركي الرسمي"
                  className="ship-input ship-input--mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  نتيجة المعاينة ومطابقة الطرود:
                </label>
                <input
                  type="text"
                  value={stageOutcome}
                  onChange={(e) => setStageOutcome(e.target.value)}
                  placeholder="مثال: مطابقة الأعداد والأوزان بنسبة 100% وصدور محضر المعاينة رقم 741"
                  className="ship-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  ملاحظات المعاين الجمركي:
                </label>
                <textarea
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                  placeholder="ملاحظات فحص الطرود، الأصناف، والوزن القائم والصافي..."
                  rows={2}
                  className="ship-textarea"
                />
              </div>

              {(stageStatus === "blocked" || stageStatus === "needs_correction") && (
                <div>
                  <label className="block text-xs font-bold text-rose-700 mb-1">
                    سبب التأخير أو التعليق:
                  </label>
                  <input
                    type="text"
                    value={stageDelayReason}
                    onChange={(e) => setStageDelayReason(e.target.value)}
                    placeholder="اكتب سبب التعليق أو التأخير..."
                    className="ship-input"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="btn--full"
                isLoading={isPending}
              >
                حفظ نتائج المعاينة الجمركية
              </Button>
              </form>
            </fieldset>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 07: إدراج البيانات
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "07_data_entry" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_7_data_entry", e)}
                className="flex flex-col gap-4"
              >
              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  رقم مسودة / قيد البيان الجمركي:
                </label>
                <input
                  type="text"
                  value={stageRefNumber}
                  onChange={(e) => setStageRefNumber(e.target.value)}
                  placeholder="رقم البيان الجمركي الرسمي"
                  className="ship-input ship-input--mono"
                />
              </div>

              {/* Number 46 Box */}
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 flex flex-col gap-1.5">
                <label className="block text-xs font-bold text-neutral-800">
                  رقم 46 (استرشادي غير إلزامي مسبقاً):
                </label>
                <div className="text-[11px] text-neutral-500 mb-1">
                  رقم 46 يطلب فقط عند حلول مرحلته المقررة ولا يعطل إتمام إدراج البيانات.
                </div>
                <input
                  type="text"
                  value={declaration46Advisory}
                  onChange={(e) => setDeclaration46Advisory(e.target.value)}
                  placeholder="رقم 46 (استرشادي)"
                  className="ship-input ship-input--mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  ملاحظات ومطابقة بنود التعريفة الجمركية (HS Codes):
                </label>
                <input
                  type="text"
                  value={stageOutcome}
                  onChange={(e) => setStageOutcome(e.target.value)}
                  placeholder="مثال: تم إدراج بنود التعريفة ومطابقة الفاتورة مع الشهادة بنجاح"
                  className="ship-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  ملاحظات إدراج البيانات:
                </label>
                <textarea
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                  placeholder="ملاحظات إضافية حول بنود الإدراج..."
                  rows={2}
                  className="ship-textarea"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">حالة الإدراج:</label>
                <select
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد إدراج البنود وتفريغ الفاتورة</option>
                  <option value="completed">مكتمل وموثق رسمياً</option>
                  <option value="needs_correction">مطلوب تعديل بنود</option>
                  <option value="blocked">متوقف</option>
                </select>
              </div>

              {(stageStatus === "blocked" || stageStatus === "needs_correction") && (
                <div>
                  <label className="block text-xs font-bold text-rose-700 mb-1">
                    سبب التأخير أو التعليق:
                  </label>
                  <input
                    type="text"
                    value={stageDelayReason}
                    onChange={(e) => setStageDelayReason(e.target.value)}
                    placeholder="اكتب سبب التعليق أو التأخير..."
                    className="ship-input"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="btn--full"
                isLoading={isPending}
              >
                حفظ وتحديث بيانات الإدراج الجمركي
              </Button>
              </form>
            </fieldset>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 08: التقييم الجمركي
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "08_valuation" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_8_valuation", e)}
                className="flex flex-col gap-3.5"
              >
              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  القيمة المقبولة للأغراض الجمركية (ج.م):
                </label>
                <input
                  type="number"
                  value={customsValueAmount}
                  onChange={(e) => setCustomsValueAmount(e.target.value)}
                  placeholder="القيمة المقدرة رسمياً"
                  className="ship-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  نسبة الرسوم والضرائب المقررة (%):
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={tariffRatePercent}
                  onChange={(e) => setTariffRatePercent(e.target.value)}
                  placeholder="مثال: 14"
                  className="ship-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  رقم تقرير التقييم الجمركي المعتمد:
                </label>
                <input
                  type="text"
                  value={stageRefNumber}
                  onChange={(e) => setStageRefNumber(e.target.value)}
                  placeholder="رقم التقرير"
                  className="ship-input ship-input--mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">حالة التقييم:</label>
                <select
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد دراسة القيمة والتعريفة</option>
                  <option value="completed">اعتماد التقييم الجمركي رسمياً</option>
                  <option value="needs_correction">ملاحظات على القيمة</option>
                  <option value="blocked">متوقف</option>
                </select>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="btn--full"
                isLoading={isPending}
              >
                اعتماد التقييم الجمركي
              </Button>
              </form>
            </fieldset>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 09: تسوية المستحقات (Authoritative Financial Ledger Sync)
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "09_settlement" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form
                id="stage-09-settlement-form"
                noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_9_fees_payments", e)}
                className="ship-stack"
              >
              {/* Price re-approval / unconfirmed final price gate banner */}
              {isPriceReapprovalPendingForStage9 ? (
                <div className="ship-alert ship-alert--accent" role="alert">
                  <DynamicIcon name="AlertTriangle" size={16} />
                  <div className="ship-stack ship-stack--xs ship-grow">
                    <strong>السعر النهائي المعدَّل بانتظار موافقة العميل قبل إغلاق المرحلة 09</strong>
                    <p className="ship-section-subtitle">
                      تم تعديل السعر النهائي لأتعاب OUT إلى{" "}
                      <strong className="ship-ltr">
                        {pricing?.final_price?.toLocaleString("ar-EG")} {pricing?.currency || "EGP"}
                      </strong>
                      . تبقى المرحلة 02 والمراحل 03–08 مكتملة، ولكن يجب اعتماد العميل على السعر الجديد
                      (من تبويب «التسعير والفواتير») قبل إغلاق المرحلة 09.
                    </p>
                    {onSelectTab && (
                      <div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => onSelectTab("pricing")}
                        >
                          الانتقال إلى تبويب «التسعير والفواتير»
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ) : financialSummary && !financialSummary.has_confirmed_final_price ? (
                <div className="ship-alert ship-alert--accent" role="alert">
                  <DynamicIcon name="AlertTriangle" size={16} />
                  <div className="ship-stack ship-stack--xs ship-grow">
                    <strong>السعر النهائي لأتعاب OUT غير معتمد بعد</strong>
                    <p className="ship-section-subtitle">
                      يمكنك حفظ الرسوم الجمركية والمدفوعات الآن، ولكن إغلاق المرحلة 09 يتطلب تثبيت واعتماد
                      السعر النهائي من العميل في تبويب «التسعير والفواتير».
                    </p>
                    {onSelectTab && (
                      <div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => onSelectTab("pricing")}
                        >
                          فتح تبويب «التسعير والفواتير»
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* Authoritative Financial Ledger Summary */}
              {financialSummary && (
                <div className="ship-card ship-card--subtle ship-card--compact">
                  <div className="ship-row ship-row--between ship-row--wrap">
                    <strong className="ship-label">ملخص دفتر الأستاذ المالي المعتمد (المصدر المرجعي)</strong>
                    <span
                      className={
                        financialSummary.is_financial_settlement_complete
                          ? "ship-badge ship-badge--dark"
                          : "ship-badge ship-badge--accent"
                      }
                    >
                      {financialSummary.is_financial_settlement_complete
                        ? "التسوية مكتملة (صفر مديونية)"
                        : "بانتظار استكمال التسوية"}
                    </span>
                  </div>
                  <div className="ship-grid ship-grid--2">
                    <div className="ship-box ship-box--white">
                      <span className="ship-muted">المطالبة الجمركية / المغطى للجمارك</span>
                      <strong className="ship-ltr">
                        {financialSummary.total_customs_covered.toLocaleString("ar-EG")} /{" "}
                        {financialSummary.assessed_customs_obligation.toLocaleString("ar-EG")} ج.م
                      </strong>
                    </div>
                    <div className="ship-box ship-box--white">
                      <span className="ship-muted">أتعاب OUT المعتمدة</span>
                      <strong className="ship-ltr">
                        {financialSummary.has_confirmed_final_price
                          ? `${financialSummary.confirmed_out_service_fee.toLocaleString("ar-EG")} ج.م`
                          : "بانتظار اعتماد السعر النهائي"}
                      </strong>
                    </div>
                    <div className="ship-box ship-box--white">
                      <span className="ship-muted">إجمالي المستحق لـ OUT / المحصل</span>
                      <strong className="ship-ltr">
                        {financialSummary.total_received_by_out.toLocaleString("ar-EG")} /{" "}
                        {financialSummary.total_customer_receivable_to_out.toLocaleString("ar-EG")} ج.م
                      </strong>
                    </div>
                    <div className="ship-box ship-box--white">
                      <span className="ship-muted">الرصيد المتبقي لصالح OUT</span>
                      <strong className="ship-ltr">
                        {financialSummary.outstanding_balance_to_out.toLocaleString("ar-EG")} ج.م
                      </strong>
                    </div>
                  </div>
                  {hasLedgerVsTypedDrift && (
                    <p className="ship-muted">
                      ملاحظة: القيم المعروضة أعلاه مأخوذة مباشرة من دفتر الأستاذ المالي المعتمد وتُعد المرجع
                      الرسمي عند اختلافها عن آخر قيم مُدخَلة في سجل المرحلة.
                    </p>
                  )}
                </div>
              )}

              <div className="ship-box ship-stack">
                <div>
                  <label htmlFor="s9-assessed-amount" className="ship-label">
                    إجمالي الرسوم الجمركية والضرائب المقررة (ج.م):
                  </label>
                  <input
                    id="s9-assessed-amount"
                    name="assessed_customs_amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={assessedAmount}
                    onChange={(e) => setAssessedAmount(e.target.value)}
                    placeholder="قيمة المطالبة الجمركية الرسمية"
                    className="ship-input ship-input--mono"
                  />
                </div>

                <div>
                  <span className="ship-label">مصدر سداد الرسوم الجمركية:</span>
                  <div className="ship-row ship-row--wrap">
                    <label className="ship-row ship-row--sm cursor-pointer">
                      <input
                        type="radio"
                        name="settlement_status"
                        value="customer_paid_direct"
                        checked={settlementMode === "customer_paid_direct"}
                        onChange={() => setSettlementMode("customer_paid_direct")}
                      />
                      <span>سداد مباشر من العميل لمصلحة الجمارك</span>
                    </label>
                    <label className="ship-row ship-row--sm cursor-pointer">
                      <input
                        type="radio"
                        name="settlement_status"
                        value="paid_by_out"
                        checked={settlementMode === "paid_by_out"}
                        onChange={() => setSettlementMode("paid_by_out")}
                      />
                      <span>سداد عبر شركة OUT بالنيابة</span>
                    </label>
                  </div>
                </div>

                {settlementMode === "customer_paid_direct" ? (
                  <div className="ship-grid ship-grid--2">
                    <div>
                      <label htmlFor="s9-direct-receipt" className="ship-label">
                        رقم إيصال السداد المباشر الرسمي:
                      </label>
                      <input
                        id="s9-direct-receipt"
                        name="customer_direct_payment_reference"
                        type="text"
                        value={directPaymentReceipt}
                        onChange={(e) => setDirectPaymentReceipt(e.target.value)}
                        placeholder="رقم الإيصال البنكي أو الجمركي"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="s9-collected-direct" className="ship-label">
                        أتعاب OUT المحصلة من العميل (ج.م):
                      </label>
                      <input
                        id="s9-collected-direct"
                        name="amount_collected_from_customer"
                        type="number"
                        min="0"
                        step="0.01"
                        value={collectedFromCustomer}
                        onChange={(e) => setCollectedFromCustomer(e.target.value)}
                        placeholder={
                          financialSummary?.confirmed_out_service_fee
                            ? `المطلوب لأتعاب OUT: ${financialSummary.confirmed_out_service_fee}`
                            : "قيمة أتعاب OUT المحصلة"
                        }
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="s9-collection-ref-direct" className="ship-label">
                        مرجع تحصيل أتعاب OUT:
                      </label>
                      <input
                        id="s9-collection-ref-direct"
                        name="customer_collection_reference"
                        type="text"
                        value={customerCollectionRef}
                        onChange={(e) => setCustomerCollectionRef(e.target.value)}
                        placeholder="رقم إيصال التحصيل الداخلي"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="ship-grid ship-grid--2">
                    <div>
                      <label htmlFor="s9-out-ref" className="ship-label">
                        مرجع سداد OUT للجمارك:
                      </label>
                      <input
                        id="s9-out-ref"
                        name="out_payment_reference"
                        type="text"
                        value={outPaymentReference}
                        onChange={(e) => setOutPaymentReference(e.target.value)}
                        placeholder="رقم التحويل البنكي"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="s9-paid-out" className="ship-label">
                        المبلغ المسدد من OUT (ج.م):
                      </label>
                      <input
                        id="s9-paid-out"
                        name="amount_paid_by_out"
                        type="number"
                        min="0"
                        step="0.01"
                        value={paidByOutAmount}
                        onChange={(e) => setPaidByOutAmount(e.target.value)}
                        placeholder="المبلغ الفعلي المسدد للجمارك"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="s9-collected" className="ship-label">
                        المبلغ المحصل من العميل (ج.م):
                      </label>
                      <input
                        id="s9-collected"
                        name="amount_collected_from_customer"
                        type="number"
                        min="0"
                        step="0.01"
                        value={collectedFromCustomer}
                        onChange={(e) => setCollectedFromCustomer(e.target.value)}
                        placeholder="يشمل الرسوم المسددة من OUT + أتعاب OUT"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="s9-collection-ref" className="ship-label">
                        مرجع تحصيل العميل:
                      </label>
                      <input
                        id="s9-collection-ref"
                        name="customer_collection_reference"
                        type="text"
                        value={customerCollectionRef}
                        onChange={(e) => setCustomerCollectionRef(e.target.value)}
                        placeholder="رقم إيصال التحصيل الداخلي"
                        className="ship-input ship-input--mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="s9-stage-status" className="ship-label">
                  حالة التسوية:
                </label>
                <select
                  id="s9-stage-status"
                  name="status"
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد السداد ومطابقة الإشعارات</option>
                  <option value="completed">تسوية مكتملة وسداد مؤكد (صفر مديونية)</option>
                  <option value="awaiting_external_response">بانتظار تحصيل المستحقات من العميل</option>
                  <option value="needs_correction">ملاحظات على السداد</option>
                </select>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                isLoading={isPending}
              >
                حفظ واعتماد تسوية المستحقات
              </Button>
              </form>
            </fieldset>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              STAGE 10: الإفراج والخروج والتسليم
             ══════════════════════════════════════════════════════════════════ */}
          {stage.key === "10_clearance_release" && (
            <fieldset disabled={isCancelled} className="ship-fieldset-reset">
              <form noValidate
                onSubmit={(e) => handleUpdateOperationalStage("stage_10_clearance_release", e)}
                className="flex flex-col gap-4"
              >
              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  رقم إذن الإفراج الجمركي النهائي (إلزامي للاكتمال):
                </label>
                <input
                  type="text"
                  value={releasePermitNumber}
                  onChange={(e) => setReleasePermitNumber(e.target.value)}
                  placeholder="رقم إذن الإفراج الصادر رسمياً"
                  required
                  className="ship-input ship-input--mono"
                />
              </div>

              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex flex-col gap-2.5 text-xs">
                <span className="font-bold text-neutral-900">تتبع الأحداث التشغيلية المنفصلة:</span>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portExitEvent}
                    onChange={(e) => setPortExitEvent(e.target.checked)}
                  />
                  <span>تم خروج الشحنة الفعلي من الدائرة الجمركية والميناء</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deliveryEvent}
                    onChange={(e) => setDeliveryEvent(e.target.checked)}
                  />
                  <span>تم تسليم الشحنة للعميل وتوثيق الاستلام</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  حالة المرحلة النهائية:
                </label>
                <select
                  value={stageStatus}
                  onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                  className="ship-select"
                >
                  <option value="in_progress">قيد استصدار إذن الإفراج</option>
                  <option value="completed">إفراج وتسليم نهائي مكتمل ✓</option>
                  <option value="needs_correction">ملاحظات إفراج</option>
                  <option value="blocked">حظر خروج</option>
                </select>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="btn--full"
                disabled={isActionBusy || !releasePermitNumber.trim()}
                isLoading={busyAction === "stage_save"}
              >
                {busyAction === "stage_save" ? "جاري الحفظ..." : "توثيق الإفراج والتسليم النهائي"}
              </Button>
              </form>
            </fieldset>
          )}
    </Modal>
  );
}
