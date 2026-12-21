"use client";

/**
 * Admin Shipment Details Component — Visual Redesign
 *
 * High-End Logistics & Customs Clearance SaaS Dashboard:
 * 1. Back Navigation & Breadcrumb Trail.
 * 2. Visual Header (Section 3.A): Prominent Reference Number, Copy Action,
 *    Role-Based Status Badges, Customer & Company Links, and Active Stage Quick CTA.
 * 3. Responsive 4-Card KPI Summary Grid (Section 3.B):
 *    - Current Stage & SLA Timing
 *    - Classification & Port of Arrival
 *    - Pricing & Financial Agreement
 *    - ACID Number & Documents Count
 * 4. Customs Clearance Journey (Section 3.C — The Visual Centerpiece):
 *    - 7 Canonical Stages with Connected Stepper Timeline & Progress Bar
 *    - Distinctive styling for Active/Current (OUT Black & Yellow), Completed (Emerald Check),
 *      Upcoming (Muted Neutral), and Needs Correction / Blocked (Alerts)
 *    - Click-to-open focused UnifiedStageModal (Section 3.D)
 * 5. Subordinate Information Hub (Sections 3.E, 3.F, 3.G):
 *    - Segmented Tab Navigation:
 *      * Documents Card Grid with Status & Preview/Approve Triggers
 *      * Pricing & Invoices Breakdown Cards
 *      * Technical Logistics & Cargo Specifications
 *      * Chronological Audit & Activity Timeline
 */

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { ShipmentStatusBadge } from "./shipment-status-badge";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import { TenStageTimeline } from "./ten-stage-timeline";
import { AdminStageDetailModal } from "./admin-stage-detail-modal";
import { ShipmentPrintSheet } from "./shipment-print-sheet";
import { buildAuthoritativeTenStageJourney } from "@/lib/shipments/canonical-journey-adapter";
import { isShipmentCancelled } from "@/lib/shipments/cancelled-guard";
import {
  adminDeleteShipmentAction,
  adminCancelShipmentAction,
} from "@/lib/shipments/lifecycle-actions";
import { GOODS_CATEGORY_LABELS } from "@/types/journey";
import { FINAL_SHIPMENT_DOCUMENT_TYPES, matchFinalDocumentType } from "@/types/document";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import { formatDateAr } from "@/lib/utils";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { DutyEstimateCard, DutyEstimateForm } from "@/components/tariff";
import {
  submitPriceEstimateAction,
  adminSetFinalPriceAction,
  adminCorrectServicePriceAfterSettlementAction,
} from "@/lib/shipments/pricing-actions";
import {
  PRICE_CORRECTION_MIN_REASON_LENGTH,
  computePriceCorrectionPreview,
  formatShipmentActivityActionLabel,
  formatSignedMoneyDiff,
} from "@/lib/shipments/price-correction";
import {
  assignShipmentStaffAction,
  type ShipmentAssignmentSlot,
} from "@/lib/shipments/assignment-actions";
import type { AssignableStaffMember } from "@/lib/team/types";
import type { UserRole } from "@/types";
import type { AuthoritativeJourneyStage } from "@/types/journey";
import type {
  ShipmentCustomsObligation,
  ShipmentFinancialSummary,
  ShipmentFinancialTransaction,
} from "@/types/financial";
import type {
  Shipment,
  Company,
  Customer,
  DocumentItem,
  ShipmentPricing,
  ShipmentPricingHistoryItem,
  ShipmentInvoiceReview,
  ShipmentAcid,
  ShipmentAcidHistoryItem,
  ShipmentDocumentReviewItem,
  ShipmentStageHistoryItem,
  ShipmentExternalOperation,
  ShipmentCustomsJourney,
  ShipmentDutyEstimate,
} from "@/types";

interface AdminShipmentDetailsProps {
  shipment: Shipment;
  company: Company | null;
  customer: Customer | null;
  documents: DocumentItem[];
  pricing?: ShipmentPricing | null;
  pricingHistory?: ShipmentPricingHistoryItem[];
  invoiceReviews?: ShipmentInvoiceReview[];
  acid?: ShipmentAcid | null;
  acidHistory?: ShipmentAcidHistoryItem[];
  documentReviews?: ShipmentDocumentReviewItem[];
  stageHistory?: ShipmentStageHistoryItem[];
  externalOperations?: ShipmentExternalOperation[];
  journey?: ShipmentCustomsJourney | null;
  financialSummary?: ShipmentFinancialSummary | null;
  customsObligations?: ShipmentCustomsObligation[];
  financialTransactions?: ShipmentFinancialTransaction[];
  currentUserRole?: UserRole;
  assignableStaff?: AssignableStaffMember[];
  dutyEstimate?: ShipmentDutyEstimate | null;
}

export function AdminShipmentDetails({
  shipment,
  company,
  customer,
  documents,
  pricing = null,
  pricingHistory = [],
  invoiceReviews = [],
  acid = null,
  acidHistory = [],
  documentReviews = [],
  stageHistory = [],
  journey = null,
  financialSummary = null,
  customsObligations = [],
  financialTransactions = [],
  currentUserRole = "admin",
  assignableStaff = [],
  dutyEstimate = null,
}: AdminShipmentDetailsProps) {
  const router = useRouter();
  const toast = useToast();
  const canViewPricing =
    currentUserRole === "admin" || currentUserRole === "manager";
  const canEditPricing = currentUserRole === "admin";
  const [isPending, startTransition] = useTransition();
  const [currentDutyEstimate, setCurrentDutyEstimate] = useState<ShipmentDutyEstimate | null>(dutyEstimate);
  const [showDutyEstimateForm, setShowDutyEstimateForm] = useState(false);
  const [assignmentFeedback, setAssignmentFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pricingFeedback, setPricingFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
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

  const handleAdminSubmitEstimate = (e: React.FormEvent) => {
    e.preventDefault();
    setPricingFeedback(null);
    const min = parseFloat(minPrice);
    const max = parseFloat(maxPrice);
    if (isNaN(min) || min < 0) {
      setPricingFeedback({ type: "error", text: "الحد الأدنى للتقدير يجب أن يكون رقماً موجباً أو صفراً." });
      return;
    }
    if (isNaN(max) || max < 0) {
      setPricingFeedback({ type: "error", text: "الحد الأقصى للتقدير يجب أن يكون رقماً موجباً أو صفراً." });
      return;
    }
    if (min > max) {
      const msg = "الحد الأدنى للتقدير لا يمكن أن يتجاوز الحد الأقصى.";
      setPricingFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("estimated_min_price", minPrice);
    fd.append("estimated_max_price", maxPrice);
    fd.append("currency", pricingCurrency);

    startTransition(async () => {
      try {
        const res = await submitPriceEstimateAction(fd);
        if (res.success) {
          toast.success(res.message || "تم حفظ وتقديم تقدير السعر للعميل بنجاح.");
          setIsEditingEstimate(false);
          router.refresh();
        } else {
          const msg = res.error || "فشل تقديم تقدير السعر.";
          setPricingFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "فشل تقديم تقدير السعر.");
        setPricingFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  };

  const handleAdminSetFinalPrice = (e: React.FormEvent) => {
    e.preventDefault();
    setPricingFeedback(null);
    const val = parseFloat(finalPriceInput);
    if (isNaN(val) || val <= 0) {
      const msg = "يرجى إدخال سعر نهائي صالح أكبر من صفر.";
      setPricingFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("final_price", finalPriceInput);

    startTransition(async () => {
      try {
        const res = await adminSetFinalPriceAction(fd);
        if (res.success) {
          toast.success(res.message || "تم تسجيل السعر النهائي المتفق عليه بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "فشل تسجيل السعر النهائي.";
          setPricingFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "فشل تسجيل السعر النهائي.");
        setPricingFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  };

  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [selectedStage, setSelectedStage] = useState<AuthoritativeJourneyStage | null>(null);
  const [activeTab, setActiveTab] = useState<"documents" | "pricing" | "specs" | "activity">("documents");

  // Admin Delete & Cancel modals state
  const isCancelled = isShipmentCancelled(shipment.status);
  const cancelledHistoryItem = isCancelled
    ? [...stageHistory].reverse().find((h) => h.action === "shipment_cancelled") || null
    : null;
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmRef, setDeleteConfirmRef] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const hasDeleteRefMismatch =
    deleteConfirmRef.length > 0 && deleteConfirmRef.trim() !== shipment.reference_number;
  const hasDeleteReasonTooShort =
    deleteReason.length > 0 && deleteReason.trim().length < 3;
  const [deleteModalFeedback, setDeleteModalFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [deleteBlockers, setDeleteBlockers] = useState<string[]>([]);

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const hasCancelReasonTooShort =
    cancelReason.length > 0 && cancelReason.trim().length < 3;
  const [cancelModalFeedback, setCancelModalFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState<"delete" | "cancel" | null>(null);

  // Admin post-settlement service price correction modal state
  const [isPriceCorrectionOpen, setIsPriceCorrectionOpen] = useState(false);
  const [correctionNewPrice, setCorrectionNewPrice] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionFeedback, setCorrectionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isCorrectingPrice, setIsCorrectingPrice] = useState(false);

  const correctionPreview = computePriceCorrectionPreview(
    pricing?.final_price ?? 0,
    correctionNewPrice,
  );
  const hasCorrectionReasonTooShort =
    correctionReason.length > 0 &&
    correctionReason.trim().length < PRICE_CORRECTION_MIN_REASON_LENGTH;

  const handleOpenPriceCorrectionModal = () => {
    setCorrectionNewPrice(
      pricing?.final_price != null ? String(pricing.final_price) : "",
    );
    setCorrectionReason("");
    setCorrectionFeedback(null);
    setIsPriceCorrectionOpen(true);
  };

  const handlePriceCorrectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || isCorrectingPrice) return;
    setCorrectionFeedback(null);

    if (!correctionPreview.valid) {
      setCorrectionFeedback({
        type: "error",
        text: correctionPreview.error || "يرجى إدخال سعر جديد صالح يختلف عن السعر الحالي.",
      });
      return;
    }

    if (correctionReason.trim().length < PRICE_CORRECTION_MIN_REASON_LENGTH) {
      setCorrectionFeedback({
        type: "error",
        text: `يرجى إدخال سبب التصحيح (${PRICE_CORRECTION_MIN_REASON_LENGTH} أحرف على الأقل).`,
      });
      return;
    }

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("new_price", correctionNewPrice.trim());
    fd.append("reason", correctionReason.trim());

    setIsCorrectingPrice(true);
    startTransition(async () => {
      try {
        const res = await adminCorrectServicePriceAfterSettlementAction(fd);
        if (res.success) {
          setIsPriceCorrectionOpen(false);
          toast.success(
            res.message || "تم تصحيح سعر الخدمة وتحديث دفتر الأستاذ المالي بنجاح.",
          );
          router.refresh();
        } else {
          const msg = res.error || "تعذر تصحيح سعر الخدمة.";
          setCorrectionFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        console.error("[admin-shipment-details] price correction failed:", err);
        const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تصحيح سعر الخدمة.");
        setCorrectionFeedback({ type: "error", text: msg });
        toast.error(msg);
      } finally {
        setIsCorrectingPrice(false);
      }
    });
  };

  const handleOpenDeleteModal = () => {
    setDeleteConfirmRef("");
    setDeleteReason("");
    setDeleteModalFeedback(null);
    setDeleteBlockers([]);
    setIsDeleteModalOpen(true);
  };

  const handleOpenCancelModal = () => {
    setCancelReason("");
    setCancelModalFeedback(null);
    setIsCancelModalOpen(true);
  };

  const handleAdminDeleteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || lifecycleBusy !== null) return;
    setDeleteModalFeedback(null);
    setDeleteBlockers([]);

    if (deleteConfirmRef.trim() !== shipment.reference_number) {
      setDeleteModalFeedback({
        type: "error",
        text: "يرجى كتابة الرقم المرجعي للشحنة مطابقًا تمامًا لتأكيد الحذف.",
      });
      return;
    }
    if (deleteReason.trim().length < 3) {
      setDeleteModalFeedback({
        type: "error",
        text: "يرجى إدخال سبب الحذف (3 أحرف على الأقل).",
      });
      return;
    }

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("confirm_reference", deleteConfirmRef.trim());
    fd.append("reason", deleteReason.trim());

    setLifecycleBusy("delete");
    startTransition(async () => {
      try {
        const res = await adminDeleteShipmentAction(fd);
        if (res.success) {
          setIsDeleteModalOpen(false);
          toast.success(res.message || "تم حذف الشحنة نهائيًا بنجاح.");
          router.push(
            `/shipments?deleted=${encodeURIComponent(
              res.referenceNumber || shipment.reference_number,
            )}`,
          );
          router.refresh();
        } else {
          const msg = res.error || "تعذر حذف الشحنة.";
          setDeleteBlockers(res.blockers || []);
          setDeleteModalFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        console.error("[admin-shipment-details] delete failed:", err);
        const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء محاولة حذف الشحنة.");
        setDeleteModalFeedback({ type: "error", text: msg });
        toast.error(msg);
      } finally {
        setLifecycleBusy(null);
      }
    });
  };

  const handleAdminCancelSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || lifecycleBusy !== null) return;
    setCancelModalFeedback(null);

    if (cancelReason.trim().length < 3) {
      setCancelModalFeedback({
        type: "error",
        text: "يرجى إدخال سبب الإلغاء (3 أحرف على الأقل).",
      });
      return;
    }

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("reason", cancelReason.trim());

    setLifecycleBusy("cancel");
    startTransition(async () => {
      try {
        const res = await adminCancelShipmentAction(fd);
        if (res.success) {
          setIsCancelModalOpen(false);
          const msg = res.notificationWarning
            ? `${res.message || "تم إلغاء الشحنة."} (${res.notificationWarning})`
            : res.message || "تم إلغاء الشحنة بنجاح.";
          toast.success(msg);
          router.refresh();
        } else {
          const msg = res.error || "تعذر إلغاء الشحنة.";
          setCancelModalFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        console.error("[admin-shipment-details] cancel failed:", err);
        const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء محاولة إلغاء الشحنة.");
        setCancelModalFeedback({ type: "error", text: msg });
        toast.error(msg);
      } finally {
        setLifecycleBusy(null);
      }
    });
  };

  const acidRecord = acid || shipment.acid || null;
  const hasInvalidStoredAcid = Boolean(
    acidRecord?.acid_number && !isValidAcidNumber(acidRecord.acid_number),
  );
  const searchParams = useSearchParams();

  // Build the Authoritative 10-Stage Journey (Package 6 Business Reference)
  const authoritativeJourney = buildAuthoritativeTenStageJourney({
    shipment,
    pricing,
    documents,
    acid: acidRecord,
    journey,
    financialSummary,
    invoiceReviews,
    pricingHistory,
    acidHistory,
    documentReviews,
    stageHistory,
    isCustomerView: false,
  });

  // Keep open stage modal synced with fresh server props after router.refresh()
  const activeSelectedStage = selectedStage
    ? authoritativeJourney.stages.find((st) => st.key === selectedStage.key) || selectedStage
    : null;

  // Calculate high-level summary metrics
  const completedStagesCount = authoritativeJourney.completedCount;
  const lastStageObj =
    authoritativeJourney.stages[authoritativeJourney.stages.length - 1] ||
    authoritativeJourney.stages[0];
  const currentStageObj =
    authoritativeJourney.stages.find((st) => st.isCurrent) ||
    authoritativeJourney.stages.find(
      (st) => st.number === authoritativeJourney.currentStageNumber,
    ) ||
    (authoritativeJourney.isCompleted ? lastStageObj : authoritativeJourney.stages[0]);

  // Auto-open requested stage modal (e.g. ?stage=03 from invalid ACID correction link)
  const requestedStageParam = searchParams.get("stage");
  const [prevRequestedStageParam, setPrevRequestedStageParam] = useState<string | null>(null);
  if (requestedStageParam && requestedStageParam !== prevRequestedStageParam) {
    setPrevRequestedStageParam(requestedStageParam);
    const match = authoritativeJourney.stages.find((s) => s.number === requestedStageParam);
    if (match) {
      setSelectedStage(match);
    }
  }

  const opAction = authoritativeJourney.currentOperationalAction;

  const handleOperationalAction = () => {
    if (!opAction) return;
    const st = authoritativeJourney.stages.find((s) => s.number === opAction.stageNumber);
    if (st) {
      setSelectedStage(st);
      return;
    }
    if (opAction.actionType === "open_pricing_tab") {
      setActiveTab("pricing");
      const el = document.getElementById("subordinate-info-hub");
      el?.scrollIntoView({ behavior: "smooth" });
    } else if (opAction.actionType === "open_documents_tab") {
      setActiveTab("documents");
      const el = document.getElementById("subordinate-info-hub");
      el?.scrollIntoView({ behavior: "smooth" });
    }
  };

  const finalDocsMap = new Map<string, DocumentItem>();
  for (const doc of documents) {
    const matched = matchFinalDocumentType(doc.document_type);
    if (matched) finalDocsMap.set(matched, doc);
  }
  const approvedFinalDocsCount = FINAL_SHIPMENT_DOCUMENT_TYPES.filter(
    (t) => finalDocsMap.get(t)?.status === "approved",
  ).length;
  const approvedDocsCount = documents.filter((d) => d.status === "approved").length;
  const pendingDocsCount = documents.filter((d) => d.status === "pending" || !d.status).length;
  const revisionDocsCount = documents.filter((d) => d.status === "revision_required").length;
  const currentStageDisplayTitle = authoritativeJourney.isCompleted
    ? "الرحلة مكتملة — تم التسليم"
    : currentStageObj.title.startsWith(currentStageObj.number)
      ? currentStageObj.title
      : `${currentStageObj.number} — ${currentStageObj.title}`;

  const handleCopyRef = async () => {
    const refText = shipment.reference_number || shipment.id.slice(0, 8);
    if (!refText) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(refText);
      } else {
        const el = document.createElement("textarea");
        el.value = refText;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
    } catch {
      const el = document.createElement("textarea");
      el.value = refText;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2500);
    toast.success("تم نسخ رقم الشحنة بنجاح");
  };

  const categoryLabel = journey?.goods_category
    ? GOODS_CATEGORY_LABELS[journey.goods_category]
    : shipment.goods_category
      ? GOODS_CATEGORY_LABELS[shipment.goods_category]
      : "بضائع عامة";

  // Financial status helper
  const getPricingStatusText = () => {
    if (!pricing && pricingHistory.length === 0) {
      return {
        main: "متابعة تشغيلية",
        sub: "التفاصيل المالية مقصورة على الإدارة",
        isReady: false,
      };
    }
    if (pricing?.final_price) {
      return {
        main: `${pricing.final_price.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`,
        sub: pricing.customer_approved_at ? "معتمد نهائياً من العميل ✓" : "السعر النهائي محدد",
        isReady: true,
      };
    }
    if (pricing?.estimated_min_price && pricing?.estimated_max_price) {
      return {
        main: `${pricing.estimated_min_price.toLocaleString("ar-EG")} - ${pricing.estimated_max_price.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`,
        sub: "تقدير مبدئي مقدم",
        isReady: true,
      };
    }
    return {
      main: "قيد دراسة التكاليف",
      sub: "بانتظار تقديم التسعير المبدئي",
      isReady: false,
    };
  };

  const pricingStatusInfo = getPricingStatusText();

  return (
    <div className="flex flex-col gap-8 max-w-5xl mx-auto pb-16 font-sans text-neutral-900" dir="rtl">
      <div className="ship-screen-only flex flex-col gap-8">
      {/* ── Breadcrumb & Top Bar ── */}
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <div className="flex items-center gap-2">
          <Link
            href="/shipments"
            className="flex items-center gap-1.5 text-neutral-600 hover:text-neutral-950 font-medium transition-colors"
          >
            <DynamicIcon name="ArrowRight" className="w-3.5 h-3.5" />
            <span>الشحنات</span>
          </Link>
          <span className="text-neutral-300">/</span>
          <span dir="ltr" className="ship-ltr text-neutral-900 font-bold">
            {shipment.reference_number || shipment.id.slice(0, 8)}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-medium text-neutral-400">
          <span>نظام التخليص الجمركي الموحد</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        </div>
      </div>

      {/* ── Cancelled Shipment Notice ── */}
      {isCancelled && (
        <div className="ship-alert ship-alert--danger" role="alert">
          <DynamicIcon name="XCircle" size={18} />
          <div className="ship-stack ship-stack--xs">
            <strong>هذه الشحنة ملغاة ولا يمكن تنفيذ أي إجراءات تشغيلية عليها</strong>
            {shipment.cancellation_reason && (
              <span>سبب الإلغاء: {shipment.cancellation_reason}</span>
            )}
            {(cancelledHistoryItem?.performed_by_name || cancelledHistoryItem?.performed_by_email) && (
              <span>
                بواسطة: {cancelledHistoryItem.performed_by_name || "مدير النظام"}
                {cancelledHistoryItem.performed_by_email ? (
                  <>
                    {" "}
                    (<span dir="ltr" className="ship-ltr">{cancelledHistoryItem.performed_by_email}</span>)
                  </>
                ) : null}
              </span>
            )}
            {shipment.cancelled_at && (
              <span className="ship-muted">
                تاريخ الإلغاء: {formatDateAr(shipment.cancelled_at)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── 1. Shipment Header (Section 3.A) ── */}
      <header className="bg-white border border-neutral-200/90 rounded-3xl p-6 sm:p-7 shadow-sm transition-all hover:shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Reference, Meta Chips & Customer Info */}
          <div className="space-y-3.5 min-w-0">
            {/* Top row: Title, Copy, Badges */}
            <div className="flex items-center gap-3 flex-wrap">
              <h1 dir="ltr" className="ship-ltr text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
                {shipment.reference_number || shipment.id.slice(0, 8)}
              </h1>

              <Button
                type="button"
                variant={copiedRef ? "secondary" : "ghost"}
                size="sm"
                onClick={handleCopyRef}
                title={copiedRef ? "تم نسخ رقم الشحنة" : "نسخ رقم الشحنة"}
                aria-label={copiedRef ? "تم نسخ رقم الشحنة" : "نسخ رقم الشحنة"}
              >
                <DynamicIcon name={copiedRef ? "Check" : "Copy"} size={14} />
                {copiedRef && <span role="status">تم النسخ</span>}
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => window.print()}
                title="طباعة بيان الشحنة"
                aria-label="طباعة بيان الشحنة"
              >
                <DynamicIcon name="Printer" size={14} />
                <span>طباعة</span>
              </Button>

              <span className="ship-badge">
                {categoryLabel}
              </span>

              <ShipmentStatusBadge status={shipment.status} />

              {shipment.created_at && (
                <span className="ship-row ship-row--sm ship-muted">
                  <DynamicIcon name="Calendar" size={14} />
                  <span>{formatDateAr(shipment.created_at)}</span>
                </span>
              )}
            </div>

            {/* Customer & Company Details */}
            <div className="flex items-center gap-3 text-xs sm:text-sm text-neutral-500 flex-wrap">
              {customer && (
                <div className="flex items-center gap-1.5">
                  <DynamicIcon name="User" className="w-3.5 h-3.5 text-neutral-400" />
                  <span className="text-neutral-400">العميل:</span>
                  <Link
                    href={`/customers/${customer.id}`}
                    className="font-bold text-neutral-900 hover:text-neutral-950 hover:underline"
                  >
                    {customer.full_name}
                  </Link>
                </div>
              )}

              {company && (
                <>
                  <span className="text-neutral-300">•</span>
                  <div className="flex items-center gap-1.5">
                    <DynamicIcon name="Building2" className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-neutral-400">الشركة:</span>
                    <span className="font-semibold text-neutral-800">{company.name}</span>
                  </div>
                </>
              )}

              {shipment.port_of_arrival && (
                <>
                  <span className="text-neutral-300">•</span>
                  <div className="flex items-center gap-1.5">
                    <DynamicIcon name="Ship" className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-neutral-400">الميناء:</span>
                    <span className="font-semibold text-neutral-800">{shipment.port_of_arrival}</span>
                  </div>
                </>
              )}
            </div>

            {/* Staff Assignment Summary & Admin Controls */}
            {(() => {
              const scoutStage = journey?.stages?.find((s) => s.stage_key === "stage_5_scouting");
              const inspectorStage = journey?.stages?.find((s) => s.stage_key === "stage_6_inspection");
              const foodStage = journey?.stages?.find((s) => s.stage_key === "stage_4_type_procedures");
              const isFoodShipment = shipment.goods_category === "food";
              const isAdminUser = currentUserRole === "admin";
              const scouts = assignableStaff.filter((m) => m.role === "scout");
              const inspectors = assignableStaff.filter((m) => m.role === "inspector");

              const handleAssign = (slot: ShipmentAssignmentSlot, memberId: string) => {
                setAssignmentFeedback(null);
                startTransition(async () => {
                  try {
                    const res = await assignShipmentStaffAction({
                      shipmentId: shipment.id,
                      roleSlot: slot,
                      memberId: memberId || null,
                    });
                    if (res.success) {
                      toast.success(res.message || "تم تحديث تعيين الشحنة.");
                      router.refresh();
                    } else {
                      const msg = res.error || "تعذر تحديث التعيين.";
                      setAssignmentFeedback({ type: "error", text: msg });
                      toast.error(msg);
                    }
                  } catch (err) {
                    const msg = formatActionErrorAr(err, "تعذر تحديث التعيين.");
                    setAssignmentFeedback({ type: "error", text: msg });
                    toast.error(msg);
                  }
                });
              };

              return (
                <div className="pt-2 border-t border-neutral-100 ship-stack ship-stack--xs">
                  <div className="ship-row ship-row--sm ship-row--wrap" style={{ fontSize: "var(--font-size-xs)" }}>
                    <span className="text-neutral-500 font-semibold">فريق التنفيذ الميداني:</span>

                    {isAdminUser ? (
                      <>
                        <label className="ship-row ship-row--sm">
                          <span className="text-neutral-500">الكشاف:</span>
                          <span className="min-w-[160px]">
                            <select
                              aria-label="تعيين الكشاف"
                              className="ship-select"
                              value={scoutStage?.assigned_to || ""}
                              disabled={isPending || isCancelled}
                              onChange={(e) => handleAssign("scout", e.target.value)}
                            >
                              <option value="">— غير معيّن —</option>
                              {scouts.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.full_name || s.email}
                                </option>
                              ))}
                            </select>
                          </span>
                        </label>

                        <label className="ship-row ship-row--sm">
                          <span className="text-neutral-500">المعاين:</span>
                          <span className="min-w-[160px]">
                            <select
                              aria-label="تعيين المعاين"
                              className="ship-select"
                              value={inspectorStage?.assigned_to || ""}
                              disabled={isPending || isCancelled}
                              onChange={(e) => handleAssign("inspector", e.target.value)}
                            >
                              <option value="">— غير معيّن —</option>
                              {inspectors.map((ins) => (
                                <option key={ins.id} value={ins.id}>
                                  {ins.full_name || ins.email}
                                </option>
                              ))}
                            </select>
                          </span>
                        </label>

                        {isFoodShipment && (
                          <label className="ship-row ship-row--sm">
                            <span className="text-neutral-500">معاين الغذاء:</span>
                            <span className="min-w-[160px]">
                              <select
                                aria-label="تعيين معاين سلامة الغذاء"
                                className="ship-select"
                                value={foodStage?.assigned_to || ""}
                                disabled={isPending || isCancelled}
                                onChange={(e) => handleAssign("food_inspector", e.target.value)}
                              >
                                <option value="">— غير معيّن —</option>
                                {inspectors.map((ins) => (
                                  <option key={ins.id} value={ins.id}>
                                    {ins.full_name || ins.email}
                                  </option>
                                ))}
                              </select>
                            </span>
                          </label>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="ship-badge ship-badge--outline">
                          الكشاف: {scoutStage?.assigned_to_name || "غير معيّن"}
                        </span>
                        <span className="ship-badge ship-badge--outline">
                          المعاين: {inspectorStage?.assigned_to_name || "غير معيّن"}
                        </span>
                        {isFoodShipment && (
                          <span className="ship-badge ship-badge--outline">
                            معاين الغذاء: {foodStage?.assigned_to_name || "غير معيّن"}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {assignmentFeedback && (
                    <div
                      role="alert"
                      className={`text-xs font-semibold ${
                        assignmentFeedback.type === "error"
                          ? "text-rose-600"
                          : "text-emerald-700"
                      }`}
                    >
                      {assignmentFeedback.text}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Quick Primary Action & Current Stage Callout */}
          <div className="ship-stack ship-stack--xs ship-shrink-0">
            {(() => {
              const lastStageObj =
                authoritativeJourney.stages[authoritativeJourney.stages.length - 1] ||
                currentStageObj;
              const targetStage = authoritativeJourney.isCompleted
                ? lastStageObj
                : currentStageObj;

              return (
                <>
                  {!isCancelled && (canViewPricing || targetStage.key !== "02_pricing") && (
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      onClick={() => setSelectedStage(targetStage)}
                    >
                      <span>
                        {authoritativeJourney.isCompleted
                          ? `عرض المرحلة النهائية (${lastStageObj.number})`
                          : `إجراءات المرحلة الحالية (${currentStageObj.number})`}
                      </span>
                      <DynamicIcon name="ChevronLeft" size={16} />
                    </Button>
                  )}

                  {isCancelled ? (
                    <span className="ship-badge ship-badge--danger">
                      شحنة ملغاة — السجلات محفوظة للقراءة فقط
                    </span>
                  ) : authoritativeJourney.isCompleted ? (
                    <div className="ship-row ship-row--sm ship-row--wrap">
                      <span className="ship-badge ship-badge--success">
                        <DynamicIcon name="CheckCircle2" size={13} />
                        <span>مكتملة</span>
                      </span>
                      <span className="ship-muted">
                        <strong>الرحلة مكتملة — تم التسليم للعميل</strong>
                      </span>
                    </div>
                  ) : (
                    <span className="ship-muted">
                      المرحلة النشطة: <strong>{currentStageObj.title}</strong>
                    </span>
                  )}

                  {currentUserRole === "admin" && !isCancelled && (
                    <div className="ship-row ship-row--sm ship-row--wrap" style={{ paddingTop: "var(--space-1)" }}>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleOpenCancelModal}
                        disabled={isPending || lifecycleBusy !== null}
                      >
                        <DynamicIcon name="Ban" size={14} />
                        <span>إلغاء الشحنة</span>
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={handleOpenDeleteModal}
                        disabled={isPending || lifecycleBusy !== null}
                      >
                        <DynamicIcon name="Trash2" size={14} />
                        <span>حذف الشحنة</span>
                      </Button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </header>

      {/* ── 2. Shipment Summary Cards (Section 3.B) ── */}
      <section className={canViewPricing ? "ship-grid ship-grid--4" : "ship-grid ship-grid--3"} aria-label="ملخص مؤشرات الشحنة">
        {/* Card 1: Current Stage & SLA */}
        <div className="ship-kpi-card">
          <div className="ship-stack ship-stack--sm">
            <div className="ship-row ship-row--between">
              <span className="ship-kpi-card__label">
                {authoritativeJourney.isCompleted ? "حالة الرحلة" : "المرحلة الحالية"}
              </span>
              <span className="ship-icon-box ship-icon-box--accent">
                <DynamicIcon
                  name={authoritativeJourney.isCompleted ? "CheckCircle2" : "Navigation"}
                  size={16}
                />
              </span>
            </div>
            <div className="ship-kpi-card__value" title={currentStageDisplayTitle}>
              {currentStageDisplayTitle}
            </div>
          </div>
          <p className="ship-kpi-card__sub truncate">
            {authoritativeJourney.isCompleted
              ? `اكتملت جميع المراحل (${completedStagesCount}/${authoritativeJourney.applicableCount}) ✓`
              : currentStageObj.timeStatusLabel || `متبقي ${10 - completedStagesCount} مراحل للاكتمال`}
          </p>
        </div>

        {/* Card 2: Cargo & Port */}
        <div className="ship-kpi-card">
          <div className="ship-stack ship-stack--sm">
            <div className="ship-row ship-row--between">
              <span className="ship-kpi-card__label">التصنيف والميناء</span>
              <span className="ship-icon-box">
                <DynamicIcon name="Ship" size={16} />
              </span>
            </div>
            <div className="ship-kpi-card__value">
              {shipment.port_of_arrival || "ميناء الوصول غير محدد"}
            </div>
          </div>
          <p className="ship-kpi-card__sub truncate">
            {categoryLabel} • {shipment.country_of_origin ? `المنشأ: ${shipment.country_of_origin}` : "المنشأ غير مسجل"}
          </p>
        </div>

        {/* Card 3: Pricing Status */}
        {canViewPricing && (
          <div className="ship-kpi-card">
            <div className="ship-stack ship-stack--sm">
              <div className="ship-row ship-row--between">
                <span className="ship-kpi-card__label">الاتفاق المالي</span>
                <span className="ship-icon-box">
                  <DynamicIcon name="Receipt" size={16} />
                </span>
              </div>
              <div className="ship-kpi-card__value ship-ltr" title={pricingStatusInfo.main}>
                {pricingStatusInfo.main}
              </div>
            </div>
            <p className="ship-kpi-card__sub truncate">
              {pricingStatusInfo.sub}
            </p>
          </div>
        )}

        {/* Card 4: ACID & Documents */}
        <div className={hasInvalidStoredAcid ? "ship-kpi-card ship-kpi-card--warning" : "ship-kpi-card"}>
          <div className="ship-stack ship-stack--sm">
            <div className="ship-row ship-row--between">
              <span className="ship-kpi-card__label">رقم ACID والمستندات</span>
              <span className="ship-icon-box">
                <DynamicIcon name="FileCheck" size={16} />
              </span>
            </div>
            <div className="ship-row ship-row--sm ship-row--wrap">
              <span className="ship-kpi-card__value ship-ltr">
                {acidRecord?.acid_number || "قيد الإصدار"}
              </span>
              {hasInvalidStoredAcid && (
                <span className="ship-badge ship-badge--dark">
                  رقم غير صالح
                </span>
              )}
            </div>
            {hasInvalidStoredAcid && (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const s3 = authoritativeJourney.stages.find((s) => s.number === "03");
                    if (s3) setSelectedStage(s3);
                  }}
                >
                  <DynamicIcon name="Edit" size={14} />
                  <span>تصحيح رقم ACID الآن</span>
                </Button>
              </div>
            )}
          </div>
          <p className="ship-kpi-card__sub truncate">
            مستندات معتمدة ({approvedFinalDocsCount}/4)
          </p>
        </div>
      </section>

      {/* ── 2.5 Operational Hero Card: Current Stage & Next Action (Section 5.3) ── */}
      {opAction && (
        <section
          className="bg-neutral-950 text-white border-2 border-neutral-900 rounded-3xl p-6 sm:p-7 shadow-xl relative overflow-hidden"
          aria-label="إجراءات المرحلة الحالية"
        >
          {/* Subtle OUT brand accent bar */}
          <div className="absolute top-0 right-0 left-0 h-1.5 bg-accent" />

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="w-8 h-8 rounded-xl bg-accent text-accent-ink font-black text-sm flex items-center justify-center font-mono shadow-xs shrink-0">
                  {opAction.stageNumber}
                </span>
                <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">
                  {opAction.stageTitle}
                </h2>
                <span className="text-[11px] px-2.5 py-0.5 rounded-lg bg-neutral-800 text-neutral-300 border border-neutral-700/80 font-bold shrink-0">
                  المسؤول: {opAction.assignedRoleLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 bg-neutral-900/90 rounded-2xl border border-neutral-800/80">
                  <div className="text-[10px] font-bold text-neutral-400 mb-1 flex items-center gap-1.5">
                    <DynamicIcon name="HelpCircle" size={13} className="text-accent" />
                    <span>سبب استمرار المرحلة الحالية</span>
                  </div>
                  <div className="text-neutral-200 font-medium leading-relaxed">
                    {opAction.currentReason}
                  </div>
                </div>

                <div className="p-3 bg-neutral-900/90 rounded-2xl border border-neutral-800/80">
                  <div className="text-[10px] font-bold text-neutral-400 mb-1 flex items-center gap-1.5">
                    <DynamicIcon name="ArrowRightCircle" size={13} className="text-accent" />
                    <span>الإجراء والمطلوب تالياً</span>
                  </div>
                  <div className="text-neutral-200 font-medium leading-relaxed">
                    {opAction.nextStepDescription}
                  </div>
                </div>
              </div>

              {opAction.isBlocked && opAction.blockReason && (
                <div className="p-3 bg-amber-950/40 border border-amber-800/80 rounded-2xl text-xs text-amber-200 flex items-center gap-2">
                  <DynamicIcon name="AlertTriangle" size={14} className="text-accent shrink-0" />
                  <span>تنبيه تشغيلي: {opAction.blockReason}</span>
                </div>
              )}
            </div>

            <div className="ship-shrink-0">
              {(canViewPricing || opAction.stageNumber !== "02") && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={handleOperationalAction}
                >
                  <span>{opAction.actionButtonLabel}</span>
                  <DynamicIcon name="ChevronLeft" size={16} />
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── 3. Customs Clearance Journey (Section 3.C — The Visual Centerpiece) ── */}
      <section className="ship-card ship-card--stepper-wrap">
        <TenStageTimeline
          journey={authoritativeJourney}
          onSelectStage={(st) => setSelectedStage(st)}
          selectedStageNumber={selectedStage?.number}
          canOpenStage={(stage) => canViewPricing || stage.key !== "02_pricing"}
          isAdmin={true}
        />
      </section>

      {/* ── 3.5. Customs Duty Estimate (Card & Staff Edit) ── */}
      {(currentDutyEstimate ||
        (!isShipmentCancelled(shipment.status) &&
          (currentUserRole === "admin" || currentUserRole === "data_entry"))) && (
        <div className="ship-stack ship-stack--sm">
          {currentDutyEstimate && !showDutyEstimateForm && (
            <DutyEstimateCard
              estimate={currentDutyEstimate}
              canEdit={
                !isShipmentCancelled(shipment.status) &&
                (currentUserRole === "admin" || currentUserRole === "data_entry")
              }
              onEditClick={() => setShowDutyEstimateForm(true)}
            />
          )}

          {!isShipmentCancelled(shipment.status) &&
            (currentUserRole === "admin" || currentUserRole === "data_entry") &&
            (showDutyEstimateForm ? (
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
                  setShowDutyEstimateForm(false);
                  router.refresh();
                }}
                onCancel={() => setShowDutyEstimateForm(false)}
              />
            ) : !currentDutyEstimate ? (
              <div className="ship-card ship-row ship-row--between ship-row--wrap">
                <div>
                  <strong style={{ fontSize: "var(--font-size-sm)" }}>
                    التقدير الجمركي الاسترشادي
                  </strong>
                  <p className="ship-label-muted" style={{ margin: "0.2rem 0 0" }}>
                    لم يتم تسجيل بند تعريفة أو تقدير جمركي لهذه الشحنة بعد.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowDutyEstimateForm(true)}
                >
                  <DynamicIcon name="Calculator" size={14} />
                  <span>إضافة تقدير جمركي</span>
                </Button>
              </div>
            ) : null)}
        </div>
      )}

      {/* ── 4. Subordinate Information Hub (Sections 3.E, 3.F, 3.G) ── */}
      <section id="subordinate-info-hub" className="bg-white border border-neutral-200/90 rounded-3xl p-6 sm:p-7 shadow-sm space-y-6">
        {/* Modern Tab Bar */}
        <div className="ship-tabs">
          <Button
            type="button"
            variant={activeTab === "documents" ? "primary" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("documents")}
          >
            <DynamicIcon name="FileText" size={14} />
            <span>المستندات الجمركية</span>
            <span className={activeTab === "documents" ? "ship-badge ship-badge--accent" : "ship-badge"}>
              {documents.length}
            </span>
          </Button>

          {canViewPricing && (
            <Button
              type="button"
              variant={activeTab === "pricing" ? "primary" : "ghost"}
              size="sm"
              onClick={() => setActiveTab("pricing")}
            >
              <DynamicIcon name="Receipt" size={14} />
              <span>التسعير والفواتير</span>
            </Button>
          )}

          <Button
            type="button"
            variant={activeTab === "specs" ? "primary" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("specs")}
          >
            <DynamicIcon name="Package" size={14} />
            <span>بيانات الشحنة اللوجستية</span>
          </Button>

          <Button
            type="button"
            variant={activeTab === "activity" ? "primary" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("activity")}
          >
            <DynamicIcon name="History" size={14} />
            <span>سجل النشاط والمراحل</span>
            {stageHistory.length > 0 && (
              <span className={activeTab === "activity" ? "ship-badge ship-badge--accent" : "ship-badge"}>
                {stageHistory.length}
              </span>
            )}
          </Button>
        </div>

        {/* Tab 1 Content: Documents Section (Section 3.E) */}
        {activeTab === "documents" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">ملفات ومستندات الشحنة</h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  عرض المستندات المرفوعة وحالة تدقيقها واعتمادها الجمركي
                </p>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>معتمد ({approvedDocsCount})</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    <span>قيد التدقيق ({pendingDocsCount})</span>
                  </span>
                  {revisionDocsCount > 0 && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        <span>مطلوب تعديل ({revisionDocsCount})</span>
                      </span>
                    </>
                  )}
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const s4 = authoritativeJourney.stages.find((s) => s.key === "04_documents");
                    if (s4) setSelectedStage(s4);
                  }}
                >
                  <DynamicIcon name="FileCheck" size={14} />
                  <span>إدارة المستندات في المرحلة 04</span>
                </Button>
              </div>
            </div>

            {documents.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-neutral-200 rounded-2xl bg-neutral-50/50">
                <DynamicIcon name="FileText" className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-neutral-700">لا توجد مستندات مرفوعة حتى الآن</p>
                <p className="text-xs text-neutral-400 mt-1">
                  سيتم إدراج المستندات فور قيام العميل برفعها أو استكمال متطلبات المرحلة
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {documents.map((doc) => {
                  const isApproved = doc.status === "approved";
                  const isRevisionReq = doc.status === "revision_required";

                  return (
                    <div
                      key={doc.id}
                      className="border border-neutral-200/90 rounded-2xl p-4 bg-white hover:border-neutral-300 transition-all shadow-xs flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isApproved
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : isRevisionReq
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-neutral-100 text-neutral-700"
                              }`}
                          >
                            <DynamicIcon name="FileText" className="w-5 h-5" />
                          </div>

                          <div className="min-w-0">
                            <h4 className="text-xs sm:text-sm font-bold text-neutral-900 truncate" title={doc.file_name || doc.title}>
                              <span dir="ltr" className="ship-ltr">
                                {doc.title || doc.file_name || doc.document_type || "مستند"}
                              </span>
                            </h4>
                            <p className="text-[11px] text-neutral-500 mt-0.5">
                              {doc.document_type || "مستند عام"}
                              {doc.created_at && ` • ${formatDateAr(doc.created_at)}`}
                            </p>
                          </div>
                        </div>

                        {renderDocumentStatusBadge(doc.status)}
                      </div>

                      {/* Card Footer Actions */}
                      <div className="flex items-center justify-between border-t border-neutral-100 pt-3 text-xs">
                        <span className="text-[11px] text-neutral-400 font-mono">
                          {doc.file_size ? formatFileSize(doc.file_size) : "ملف موثق"}
                        </span>

                        <div className="ship-row ship-row--sm">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewDoc(doc)}
                          >
                            <DynamicIcon name="Eye" size={14} />
                            <span>معاينة</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2 Content: Pricing and Invoices (Section 3.F) */}
        {activeTab === "pricing" && canViewPricing && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Estimated Pricing Card */}
              <div className="border border-neutral-200/90 rounded-2xl p-5 bg-neutral-50/50 space-y-2">
                <span className="text-xs font-bold text-neutral-500 block">التقدير المالي المبدئي</span>
                <div className="text-lg font-black text-neutral-950 font-mono">
                  {pricing?.estimated_min_price && pricing?.estimated_max_price
                    ? `${pricing.estimated_min_price.toLocaleString("ar-EG")} - ${pricing.estimated_max_price.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`
                    : "لم يتم التقدير بعد"}
                </div>
                <p className="text-xs text-neutral-500">
                  {pricing?.created_at
                    ? `تم التقديم في: ${formatDateAr(pricing.created_at)}`
                    : "بانتظار دراسة البنود الجمركية"}
                </p>
              </div>

              {/* Final Agreed Price Card */}
              <div className="border border-neutral-200/90 rounded-2xl p-5 bg-neutral-50/50 space-y-2">
                <span className="text-xs font-bold text-neutral-500 block">السعر النهائي المتفق عليه</span>
                <div className="text-lg font-black text-neutral-950 font-mono">
                  {pricing?.final_price
                    ? `${pricing.final_price.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`
                    : "لم يحدد السعر النهائي"}
                </div>
                <p className="text-xs text-neutral-500">
                  {pricing?.customer_approved_at
                    ? `معتمد من العميل في: ${formatDateAr(pricing.customer_approved_at)}`
                    : pricing?.final_price
                      ? "بانتظار موافقة العميل"
                      : "يتم تحديده بعد الاتفاق"}
                </p>
              </div>

              {/* Invoicing Status Card */}
              <div className="border border-neutral-200/90 rounded-2xl p-5 bg-neutral-50/50 space-y-2">
                <span className="text-xs font-bold text-neutral-500 block">الفاتورة المبدئية والتسوية</span>
                <div className="text-lg font-black text-neutral-950 font-mono">
                  {invoiceReviews.length > 0
                    ? invoiceReviews[0].action === "approved"
                      ? "معتمدة بنجاح"
                      : "طلب تعديل"
                    : "لم تصدر بعد"}
                </div>
                <p className="text-xs text-neutral-500">
                  {invoiceReviews.length > 0 && invoiceReviews[0].performed_at
                    ? `آخر تدقيق: ${formatDateAr(invoiceReviews[0].performed_at)}`
                    : "مرتبطة بمرحلة استخراج الفاتورة"}
                </p>
              </div>
            </div>

            {/* Pricing Feedback Alert */}
            {pricingFeedback && (
              <div
                className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  pricingFeedback.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                    : "bg-rose-50 text-rose-800 border-rose-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <DynamicIcon
                    name={pricingFeedback.type === "success" ? "CheckCircle" : "AlertTriangle"}
                    className="w-4 h-4 shrink-0"
                  />
                  <span>{pricingFeedback.text}</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="btn--icon"
                  onClick={() => setPricingFeedback(null)}
                  aria-label="إغلاق التنبيه"
                >
                  <DynamicIcon name="X" size={14} />
                </Button>
              </div>
            )}

            {/* Interactive Admin Pricing Controls */}
            {canEditPricing ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-neutral-50 rounded-2xl border border-neutral-200">
                <div className="text-xs text-neutral-600">
                  <span className="font-bold text-neutral-900">إجراءات التسعير الرسمية:</span> يمكنك إدارة التقدير المالي، وتفاوض الأسعار، وتأكيد الموافقة عبر نافذة المرحلة 02.
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const s2 = authoritativeJourney.stages.find((s) => s.key === "02_pricing");
                    if (s2) setSelectedStage(s2);
                  }}
                >
                  <DynamicIcon name="Receipt" size={14} />
                  <span>فتح نافذة المرحلة 02 للتسعير</span>
                </Button>
              </div>
            ) : (
              <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-200 text-xs text-neutral-600">
                وضع القراءة فقط — عرض ملخص التسعير بدون صلاحية تعديل أو إرسال عروض أسعار.
              </div>
            )}

            {canEditPricing && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Form 1: Initial Estimate Submission / Edit */}
              <div className="p-5 bg-white border border-neutral-200/90 rounded-2xl space-y-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-yellow-50 text-yellow-800 border border-yellow-200 flex items-center justify-center">
                      <DynamicIcon name="DollarSign" className="w-4 h-4 text-yellow-700" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-neutral-900">
                        {pricing?.estimated_min_price ? "تعديل التقدير المالي المبدئي" : "تقديم التقدير المالي المبدئي"}
                      </h4>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        المدى السعري المقترح للعميل لمرحلة الفحص وتخليص الشحنة
                      </p>
                    </div>
                  </div>
                  {pricing?.estimated_min_price && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending || isCancelled}
                      onClick={() => setIsEditingEstimate(!isEditingEstimate)}
                    >
                      {isEditingEstimate ? "إلغاء التعديل" : "تعديل"}
                    </Button>
                  )}
                </div>

                <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                  <form noValidate onSubmit={handleAdminSubmitEstimate} className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 gap-3">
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
                    <span>{isPending ? "جاري الإرسال..." : "حفظ وتقديم تقدير السعر للعميل"}</span>
                  </Button>
                  </form>
                </fieldset>
              </div>

              {/* Form 2: Negotiation Outcome & Final Price */}
              <div className="p-5 bg-white border border-neutral-200/90 rounded-2xl space-y-4 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center">
                      <DynamicIcon name="PhoneCall" className="w-4 h-4 text-amber-700" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-neutral-900">
                        نتيجة التفاوض والسعر النهائي
                      </h4>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        يتم التواصل هاتفياً مع العميل وتسجيل القيمة المتفق عليها
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const s9Stage = authoritativeJourney.stages.find((s) => s.key === "09_settlement");
                    const isFinalPriceLockedBySettlement =
                      !!s9Stage?.isCompleted || ["customs_cleared", "delivered"].includes(shipment.status);
                    const isApprovedFinalFixed =
                      pricing?.status === "customer_approved" && pricing?.approval_type === "final_fixed";
                    const isApprovedRangeOnly =
                      pricing?.status === "customer_approved" && pricing?.approval_type === "estimated_range";

                    return (
                      <div className="mt-4 space-y-3">
                        {isApprovedFinalFixed && (
                          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                            <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <div>
                              <strong>تم اعتماد السعر النهائي بنجاح:</strong>
                              <p className="mt-1">
                                وافق العميل رسمياً على السعر النهائي ({pricing.final_price?.toLocaleString("ar-EG")} {pricing.currency || "EGP"}){pricing.customer_approved_at && ` بتاريخ ${formatDateAr(pricing.customer_approved_at)}`}.
                              </p>
                            </div>
                          </div>
                        )}

                        {isApprovedRangeOnly && (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                            وافق العميل على النطاق التقديري المبدئي. يمكنك الآن تحديد السعر النهائي الثابت وإرساله لاعتماد العميل.
                          </div>
                        )}

                        {isFinalPriceLockedBySettlement &&
                          currentUserRole === "admin" &&
                          !isCancelled &&
                          pricing?.final_price != null &&
                          pricing.final_price > 0 && (
                            <div className="ship-box ship-box--white ship-stack ship-stack--sm">
                              <div className="ship-row ship-row--between ship-row--wrap">
                                <span className="ship-muted">
                                  اكتملت التسوية المالية (المرحلة 09). يمكنك تصحيح سعر الخدمة دون إعادة فتح أي مرحلة.
                                </span>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={handleOpenPriceCorrectionModal}
                                  disabled={isPending || isCorrectingPrice}
                                >
                                  <DynamicIcon name="Edit" size={14} />
                                  <span>تصحيح سعر الخدمة</span>
                                </Button>
                              </div>
                              {financialSummary && (
                                <div className="ship-grid ship-grid--3">
                                  <div className="ship-stack ship-stack--xs">
                                    <span className="ship-muted">إجمالي المستحق لـ OUT</span>
                                    <strong className="ship-ltr">
                                      {financialSummary.total_customer_receivable_to_out.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                                    </strong>
                                  </div>
                                  <div className="ship-stack ship-stack--xs">
                                    <span className="ship-muted">المحصل من العميل</span>
                                    <strong className="ship-ltr">
                                      {financialSummary.total_received_by_out.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                                    </strong>
                                  </div>
                                  <div className="ship-stack ship-stack--xs">
                                    <span className="ship-muted">الرصيد المتبقي</span>
                                    <strong className="ship-ltr">
                                      {financialSummary.outstanding_balance_to_out.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                                    </strong>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                        {!isFinalPriceLockedBySettlement && (
                          <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                            <form noValidate onSubmit={handleAdminSetFinalPrice} className="space-y-3 pt-1">
                            {(shipment.status === "negotiation" || pricing?.status === "negotiation_requested") && (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                                ⚠️ العميل طلب التفاوض على السعر. يرجى التواصل معه هاتفياً وتسجيل السعر المتفق عليه.
                              </div>
                            )}

                            {isApprovedFinalFixed && (
                              <div className="p-2.5 rounded-lg bg-yellow-50 border border-yellow-200 text-[11px] text-neutral-800">
                                ملاحظة: تعديل السعر النهائي هنا يلغي الاعتماد السابق ويُعيد السعر لحالة انتظار موافقة العميل قبل إغلاق التسوية المالية.
                              </div>
                            )}

                            <div>
                              <label className="block text-xs font-bold text-neutral-700 mb-1">
                                {isApprovedFinalFixed
                                  ? `تعديل السعر النهائي (${pricingCurrency}):`
                                  : `السعر النهائي المتفق عليه (${pricingCurrency}):`}
                              </label>
                              <input
                                type="number"
                                min="1"
                                step="1"
                                required
                                value={finalPriceInput}
                                onChange={(e) => setFinalPriceInput(e.target.value)}
                                placeholder="مثال: 4500"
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
                              <span>
                                {isPending
                                  ? "جاري الحفظ..."
                                  : isApprovedFinalFixed
                                  ? "تحديث السعر النهائي وإرساله للعميل"
                                  : "تسجيل السعر النهائي وإرساله للعميل"}
                              </span>
                            </Button>
                            </form>
                          </fieldset>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="text-[11px] text-neutral-400 border-t border-neutral-100 pt-3">
                  الحالة:{" "}
                  {pricing?.status === "customer_approved" && pricing?.approval_type === "final_fixed"
                    ? "سعر نهائي معتمد"
                    : pricing?.status === "customer_approved"
                    ? "نطاق تقديري معتمد (بانتظار تحديد السعر النهائي)"
                    : pricing?.status === "final_proposed" || pricing?.final_price
                    ? "بانتظار موافقة العميل على السعر النهائي"
                    : "بانتظار الاتفاق"}
                </div>
              </div>
            </div>
            )}

            {/* Pricing History Timeline */}
            {pricingHistory.length > 0 && (
              <div className="border-t border-neutral-100 pt-5 space-y-3">
                <h4 className="text-xs font-bold text-neutral-700">سجل التعديلات والاتفاق المالي:</h4>
                <div className="space-y-2">
                  {pricingHistory.map((item) => (
                    <div
                      key={item.id}
                      className="text-xs p-3 rounded-xl bg-neutral-50 border border-neutral-200/70 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <DynamicIcon name="History" className="w-3.5 h-3.5 text-neutral-400" />
                        <span className="font-bold text-neutral-900">
                          {formatShipmentActivityActionLabel(item.action)}
                        </span>
                        {item.notes && <span className="text-neutral-500">— {item.notes}</span>}
                      </div>
                      <span className="text-[11px] font-mono text-neutral-400">
                        {formatDateAr(item.performed_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3 Content: Logistics Specifications (Section 3.G) */}
        {activeTab === "specs" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">بلد المنشأ</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {shipment.country_of_origin || "غير مسجل"}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">ميناء الوصول الجمركي</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {shipment.port_of_arrival || "غير مسجل"}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">اسم المورد / الشاحن</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {shipment.supplier_name || "غير مسجل"}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">عدد الطرود ونوع التعبئة</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {shipment.packages_count ? `${shipment.packages_count} ${shipment.package_type || "طرد"}` : "غير محدد"}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">الوزن الإجمالي القائم</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {shipment.gross_weight ? `${shipment.gross_weight.toLocaleString("ar-EG")} كجم` : "غير مسجل"}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 space-y-1">
              <span className="text-neutral-400 block font-medium">تصنيف البضاعة</span>
              <strong className="text-neutral-900 text-sm font-bold block">
                {categoryLabel}
              </strong>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200/70 sm:col-span-2 lg:col-span-3 space-y-1">
              <span className="text-neutral-400 block font-medium">وصف البضائع</span>
              <p className="text-neutral-800 leading-relaxed text-sm">
                {shipment.goods_description || "لا يوجد وصف مدخل لهذه الشحنة."}
              </p>
            </div>

            {shipment.classification_notes && (
              <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 sm:col-span-2 lg:col-span-3 space-y-1">
                <span className="text-amber-900 block font-bold">ملاحظات الفحص الجمركي والتصنيف</span>
                <p className="text-neutral-800 leading-relaxed text-xs">
                  {shipment.classification_notes}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 4 Content: Activity & Audit Timeline (Section 3.G) */}
        {activeTab === "activity" && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-neutral-900">سجل الإجراءات ومسار المراحل</h3>

            {stageHistory.length === 0 && acidHistory.length === 0 ? (
              <div className="text-center py-8 border border-neutral-100 rounded-2xl bg-neutral-50 text-neutral-500 text-xs">
                لا توجد سجلات نشاط مؤرشفة بعد لهذه الشحنة.
              </div>
            ) : (
              <div className="relative space-y-3">
                {stageHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-neutral-200/80 bg-neutral-50/50 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-neutral-200/70 text-neutral-800 flex items-center justify-center font-bold shrink-0">
                        <DynamicIcon name="History" className="w-4 h-4" />
                      </div>
                      <div>
                        <strong className="text-neutral-900 block font-bold">
                          {formatShipmentActivityActionLabel(item.action)}
                        </strong>
                        {item.note && (
                          <span className="text-neutral-500 text-[11px] block">
                            {item.note}
                          </span>
                        )}
                        {(item.performed_by_name || item.performed_by_email) && (
                          <span className="text-neutral-500 text-[11px] block">
                            بواسطة: {item.performed_by_name || "الإدارة"}
                            {item.performed_by_email ? (
                              <>
                                {" "}
                                (<span dir="ltr" className="ship-ltr">{item.performed_by_email}</span>)
                              </>
                            ) : null}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="text-[11px] font-mono text-neutral-400 shrink-0">
                      {formatDateAr(item.performed_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── 5. Focused Unified Stage Popup (Section 3.D) ── */}
      {activeSelectedStage && (
        <AdminStageDetailModal
          isOpen={true}
          onClose={() => setSelectedStage(null)}
          stage={activeSelectedStage}
          shipment={shipment}
          company={company}
          customer={customer}
          documents={documents}
          pricing={pricing}
          pricingHistory={pricingHistory}
          acid={acidRecord}
          invoiceReviews={invoiceReviews}
          documentReviews={documentReviews}
          journey={journey}
          financialSummary={financialSummary}
          customsObligations={customsObligations}
          financialTransactions={financialTransactions}
          currentUserRole={currentUserRole}
          assignableStaff={assignableStaff}
          dutyEstimate={currentDutyEstimate}
          onPreviewDocument={(doc) => setPreviewDoc(doc)}
          onSelectTab={(tab) => {
            setSelectedStage(null);
            setActiveTab(tab);
          }}
        />
      )}

      {/* ── 6. Document Preview Modal ── */}
      {previewDoc && (
        <DocumentPreviewModal
          isOpen={true}
          onClose={() => setPreviewDoc(null)}
          document={previewDoc}
          showCustomerLink={currentUserRole === "admin" || currentUserRole === "data_entry"}
          customerName={customer?.full_name || customer?.email || null}
        />
      )}

      {/* ── 7. Admin Delete Shipment Modal ── */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        size="md"
        preventClose={lifecycleBusy === "delete"}
        title="حذف الشحنة نهائيًا"
        subtitle={
          <span dir="ltr" className="ship-ltr">
            {shipment.reference_number}
          </span>
        }
        feedback={deleteModalFeedback}
        footer={
          <div className="ship-row ship-row--between ship-row--wrap ship-grow">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={lifecycleBusy === "delete"}
            >
              تراجع
            </Button>
            <Button
              type="submit"
              form="admin-delete-shipment-form"
              variant="danger"
              size="md"
              isLoading={lifecycleBusy === "delete"}
              disabled={
                lifecycleBusy !== null ||
                deleteConfirmRef.trim() !== shipment.reference_number ||
                deleteReason.trim().length < 3
              }
            >
              <DynamicIcon name="Trash2" size={15} />
              <span>تأكيد الحذف النهائي</span>
            </Button>
          </div>
        }
      >
        <div className="ship-alert ship-alert--danger">
          <DynamicIcon name="AlertTriangle" size={16} />
          <div className="ship-stack ship-stack--xs">
            <strong>تحذير: الحذف النهائي لا يمكن التراجع عنه</strong>
            <span>
              يُسمح بالحذف فقط للشحنات التي في حالة «مسودة» ولا تحتوي على أي
              مستندات مرفقة أو مراحل مكتملة أو سجلات تسعير أو قيود مالية.
            </span>
          </div>
        </div>

        {deleteBlockers.length > 0 && (
          <div className="ship-box ship-box--warning">
            <strong className="ship-label">موانع الحذف المكتشفة:</strong>
            <ul className="ship-stack ship-stack--xs" style={{ margin: 0, paddingInlineStart: "var(--space-4)" }}>
              {deleteBlockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </div>
        )}

        <form
          id="admin-delete-shipment-form"
          noValidate
          onSubmit={handleAdminDeleteSubmit}
          className="ship-stack ship-stack--md"
        >
          <div className="ship-field">
            <label htmlFor="delete-confirm-reference" className="ship-label">
              اكتب الرقم المرجعي للشحنة للتأكيد (
              <span dir="ltr" className="ship-ltr">
                {shipment.reference_number}
              </span>
              ):
            </label>
            <input
              id="delete-confirm-reference"
              type="text"
              dir="ltr"
              className={
                hasDeleteRefMismatch
                  ? "ship-input ship-ltr ship-input--error"
                  : "ship-input ship-ltr"
              }
              placeholder={shipment.reference_number}
              value={deleteConfirmRef}
              onChange={(e) => setDeleteConfirmRef(e.target.value)}
              disabled={lifecycleBusy === "delete"}
              aria-invalid={hasDeleteRefMismatch}
              aria-describedby={
                hasDeleteRefMismatch ? "delete-confirm-reference-error" : undefined
              }
              required
            />
            {hasDeleteRefMismatch && (
              <p
                id="delete-confirm-reference-error"
                className="ship-error"
                role="alert"
              >
                الرقم المرجعي غير مطابق لرقم الشحنة
              </p>
            )}
          </div>

          <div className="ship-field">
            <label htmlFor="delete-shipment-reason" className="ship-label">
              سبب الحذف (3 أحرف على الأقل):
            </label>
            <textarea
              id="delete-shipment-reason"
              className={
                hasDeleteReasonTooShort
                  ? "ship-textarea ship-textarea--error"
                  : "ship-textarea"
              }
              rows={3}
              placeholder="مثال: تم إنشاء الشحنة بالخطأ قبل رفع أي مستندات..."
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              disabled={lifecycleBusy === "delete"}
              aria-invalid={hasDeleteReasonTooShort}
              aria-describedby={
                hasDeleteReasonTooShort ? "delete-shipment-reason-error" : undefined
              }
              required
            />
            {hasDeleteReasonTooShort && (
              <p
                id="delete-shipment-reason-error"
                className="ship-error"
                role="alert"
              >
                سبب الحذف يجب أن لا يقل عن 3 أحرف
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* ── 8. Admin Cancel Shipment Modal ── */}
      <Modal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        size="md"
        preventClose={lifecycleBusy === "cancel"}
        title="إلغاء الشحنة"
        subtitle={
          <span dir="ltr" className="ship-ltr">
            {shipment.reference_number}
          </span>
        }
        feedback={cancelModalFeedback}
        footer={
          <div className="ship-row ship-row--between ship-row--wrap ship-grow">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsCancelModalOpen(false)}
              disabled={lifecycleBusy === "cancel"}
            >
              تراجع
            </Button>
            <Button
              type="submit"
              form="admin-cancel-shipment-form"
              variant="danger"
              size="md"
              isLoading={lifecycleBusy === "cancel"}
              disabled={lifecycleBusy !== null || cancelReason.trim().length < 3}
            >
              <DynamicIcon name="Ban" size={15} />
              <span>تأكيد إلغاء الشحنة</span>
            </Button>
          </div>
        }
      >
        <div className="ship-box ship-box--warning">
          <div className="ship-stack ship-stack--xs">
            <strong>ملاحظة الإلغاء</strong>
            <span>
              سيتم تغيير حالة الشحنة إلى «ملغاة» مع الاحتفاظ بكافة المستندات
              والمراحل والسجلات المالية المرتبطة بها، وإيقاف جميع الإجراءات
              المستقبلية، وإرسال إشعار للعميل يتضمن سبب الإلغاء.
            </span>
          </div>
        </div>

        <form
          id="admin-cancel-shipment-form"
          noValidate
          onSubmit={handleAdminCancelSubmit}
          className="ship-stack ship-stack--md"
        >
          <div className="ship-field">
            <label htmlFor="cancel-shipment-reason" className="ship-label">
              سبب الإلغاء (3 أحرف على الأقل):
            </label>
            <textarea
              id="cancel-shipment-reason"
              className={
                hasCancelReasonTooShort
                  ? "ship-textarea ship-textarea--error"
                  : "ship-textarea"
              }
              rows={3}
              placeholder="اكتب سبب إلغاء الشحنة بوضوح لإبلاغ العميل وحفظه في سجل التدقيق..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={lifecycleBusy === "cancel"}
              aria-invalid={hasCancelReasonTooShort}
              aria-describedby={
                hasCancelReasonTooShort ? "cancel-shipment-reason-error" : undefined
              }
              required
            />
            {hasCancelReasonTooShort && (
              <p
                id="cancel-shipment-reason-error"
                className="ship-error"
                role="alert"
              >
                سبب الإلغاء يجب أن لا يقل عن 3 أحرف
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* ── 9. Admin Post-Settlement Service Price Correction Modal ── */}
      {currentUserRole === "admin" && isPriceCorrectionOpen && pricing?.final_price != null && (
        <Modal
          isOpen={isPriceCorrectionOpen}
          onClose={() => setIsPriceCorrectionOpen(false)}
          size="md"
          preventClose={isCorrectingPrice}
          title="تصحيح سعر الخدمة"
          subtitle={
            <span dir="ltr" className="ship-ltr">
              {shipment.reference_number}
            </span>
          }
          feedback={correctionFeedback}
          footer={
            <div className="ship-row ship-row--between ship-row--wrap ship-grow">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsPriceCorrectionOpen(false)}
                disabled={isCorrectingPrice}
              >
                إلغاء
              </Button>
              <Button
                type="submit"
                form="admin-price-correction-form"
                variant="primary"
                size="md"
                isLoading={isCorrectingPrice}
                disabled={
                  isCorrectingPrice ||
                  !correctionPreview.valid ||
                  correctionReason.trim().length < PRICE_CORRECTION_MIN_REASON_LENGTH
                }
              >
                <DynamicIcon name="Check" size={15} />
                <span>تأكيد تصحيح السعر</span>
              </Button>
            </div>
          }
        >
          <div className="ship-box ship-box--warning">
            <div className="ship-stack ship-stack--xs">
              <strong>تنبيه تدقيقي مهم</strong>
              <span>
                لن يتم إعادة فتح المراحل 02 إلى 09 أو إلغاء اعتماد العميل السابق؛ سيتم تسجيل قيد تدقيق غير قابل للتعديل وتحديث رصيد التسوية المالية تلقائيًا.
              </span>
            </div>
          </div>

          {/* Before-save preview: Current / New / Difference */}
          <div className="ship-box ship-box--white ship-grid ship-grid--3">
            <div className="ship-stack ship-stack--xs">
              <span className="ship-muted">السعر الحالي</span>
              <strong className="ship-ltr">
                {correctionPreview.oldPrice.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
              </strong>
            </div>
            <div className="ship-stack ship-stack--xs">
              <span className="ship-muted">السعر الجديد</span>
              <strong className="ship-ltr">
                {correctionPreview.newPrice !== null
                  ? `${correctionPreview.newPrice.toLocaleString("ar-EG")} ${pricing.currency || "EGP"}`
                  : "—"}
              </strong>
            </div>
            <div className="ship-stack ship-stack--xs">
              <span className="ship-muted">الفرق</span>
              <strong
                className="ship-ltr"
                style={{
                  color:
                    correctionPreview.difference === null || correctionPreview.difference === 0
                      ? "var(--color-text-muted)"
                      : correctionPreview.difference > 0
                      ? "var(--color-danger)"
                      : "var(--color-success)",
                }}
              >
                {correctionPreview.difference !== null
                  ? formatSignedMoneyDiff(
                      correctionPreview.difference,
                      pricing.currency || "EGP",
                    )
                  : "—"}
              </strong>
            </div>
          </div>

          <form
            id="admin-price-correction-form"
            noValidate
            onSubmit={handlePriceCorrectionSubmit}
            className="ship-stack ship-stack--md"
          >
            <div className="ship-stack ship-stack--xs">
              <label htmlFor="price-correction-new-price" className="ship-label">
                السعر الجديد ({pricing.currency || "EGP"}) *
              </label>
              <input
                id="price-correction-new-price"
                name="new_price"
                type="number"
                step="0.01"
                min="0.01"
                value={correctionNewPrice}
                onChange={(e) => setCorrectionNewPrice(e.target.value)}
                className={
                  correctionNewPrice.length > 0 && correctionPreview.error
                    ? "ship-input ship-input--mono ship-input--error"
                    : "ship-input ship-input--mono"
                }
                disabled={isCorrectingPrice}
                placeholder="مثال: 7000"
                required
              />
              {correctionNewPrice.length > 0 && correctionPreview.error && (
                <p className="ship-error" role="alert">
                  {correctionPreview.error}
                </p>
              )}
            </div>

            <div className="ship-stack ship-stack--xs">
              <div className="ship-row ship-row--between">
                <label htmlFor="price-correction-reason" className="ship-label">
                  سبب التصحيح ({PRICE_CORRECTION_MIN_REASON_LENGTH} أحرف على الأقل) *
                </label>
                <span className="ship-muted ship-ltr">
                  {correctionReason.trim().length}/{PRICE_CORRECTION_MIN_REASON_LENGTH}
                </span>
              </div>
              <textarea
                id="price-correction-reason"
                name="reason"
                rows={3}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className={
                  hasCorrectionReasonTooShort
                    ? "ship-textarea ship-textarea--error"
                    : "ship-textarea"
                }
                disabled={isCorrectingPrice}
                placeholder="اكتب سببًا واضحًا لتصحيح سعر الخدمة بعد التسوية..."
                aria-invalid={hasCorrectionReasonTooShort}
                required
              />
              {hasCorrectionReasonTooShort && (
                <p className="ship-error" role="alert">
                  يرجى إدخال سبب التصحيح ({PRICE_CORRECTION_MIN_REASON_LENGTH} أحرف على الأقل).
                </p>
              )}
            </div>
          </form>
        </Modal>
      )}
      </div>

      <ShipmentPrintSheet
        audience="admin"
        shipment={shipment}
        customerName={customer?.full_name ?? null}
        companyName={company?.name ?? null}
        currentStageLabel={currentStageDisplayTitle}
        categoryLabel={categoryLabel}
        acidNumber={acid?.acid_number ?? null}
        form46Number={
          (journey?.stages?.find((s) => s.stage_key === "stage_4_form_46")
            ?.reference_number as string | null | undefined) ?? null
        }
        pricing={pricing}
        financialSummary={financialSummary}
        dutyEstimate={currentDutyEstimate}
        canViewFinancials={canViewPricing}
      />
    </div>
  );
}


function renderDocumentStatusBadge(status?: string | null) {
  switch (status) {
    case "approved":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
          <DynamicIcon name="Check" size={11} className="shrink-0" />
          <span>معتمد</span>
        </span>
      );
    case "rejected":
    case "revision_required":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 shrink-0">
          <DynamicIcon name="AlertCircle" size={11} className="shrink-0" />
          <span>مطلوب تعديل</span>
        </span>
      );
    case "pending":
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
          <DynamicIcon name="Clock" size={11} className="shrink-0" />
          <span>قيد المراجعة</span>
        </span>
      );
  }
}

function formatFileSize(bytes?: number | null) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
