"use client";

import React, { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DutyEstimateCard } from "@/components/tariff";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import type { AuthoritativeJourneyStage, CustomerJourneyStation } from "@/types/journey";
import type { DocumentItem, ShipmentPricing, ShipmentAcid, Shipment, FinalShipmentDocumentType } from "@/types";
import type {
  CustomerCustomsObligationItem,
  CustomerShipmentFinancialStatementItem,
  ShipmentFinancialSummary,
} from "@/types/financial";
import {
  FINAL_SHIPMENT_DOCUMENT_TYPES,
  FINAL_DOCUMENT_TYPE_LABELS,
  matchFinalDocumentType,
} from "@/types";
import {
  customerApproveEstimateAction,
  customerRequestNegotiationAction,
  customerApproveFinalPriceAction,
} from "@/lib/shipments/pricing-actions";
import {
  customerResubmitInvoiceAction,
} from "@/lib/shipments/invoice-review-actions";
import { customerUploadShipmentDocumentAction } from "@/lib/shipments/document-actions";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
import { isShipmentCancelled } from "@/lib/shipments/cancelled-guard";

interface CustomerStageDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment?: Shipment | null;
  station?: CustomerJourneyStation | null;
  stage?: AuthoritativeJourneyStage | null;
  documents: DocumentItem[];
  pricing?: ShipmentPricing | null;
  acid?: ShipmentAcid | null;
  dutyEstimate?: import("@/types").ShipmentDutyEstimate | null;
  financialSummary?: ShipmentFinancialSummary | null;
  financialStatement?: CustomerShipmentFinancialStatementItem[];
  customsObligations?: CustomerCustomsObligationItem[];
  isLoading?: boolean;
  onPreviewDocument?: (doc: DocumentItem) => void;
  onActionClick?: (tab: "documents" | "pricing" | "specs") => void;
  onFeedback?: (feedback: { type: "success" | "error"; text: string }) => void;
}

type CustomerModalBusyAction =
  | "approve_estimate"
  | "request_negotiation"
  | "approve_final_price"
  | "resubmit_invoice"
  | FinalShipmentDocumentType
  | null;

interface CustomerStageDetailModalContentProps extends CustomerStageDetailModalProps {
  feedback: { type: "success" | "error"; text: string } | null;
  setFeedback: (next: { type: "success" | "error"; text: string } | null) => void;
}

export function CustomerStageDetailModal(props: CustomerStageDetailModalProps) {
  const toast = useToast();
  const [feedbackState, setFeedbackState] = useState<{
    scopeKey: string;
    feedback: { type: "success" | "error"; text: string } | null;
  }>({ scopeKey: "", feedback: null });

  if (!props.isOpen || (!props.station && !props.stage && !props.isLoading)) return null;
  const scopeKey = `${props.station?.key || props.stage?.key || ""}_${props.shipment?.id || ""}`;
  const activeFeedback = feedbackState.scopeKey === scopeKey ? feedbackState.feedback : null;
  const setFeedback = (next: { type: "success" | "error"; text: string } | null) => {
    if (next?.type === "success") {
      setFeedbackState({ scopeKey, feedback: null });
      toast.success(next.text);
      props.onFeedback?.(next);
      return;
    }
    setFeedbackState({ scopeKey, feedback: next });
    if (next?.type === "error") {
      toast.error(next.text);
    }
    if (next) {
      props.onFeedback?.(next);
    }
  };

  return (
    <CustomerStageDetailModalContent
      key={scopeKey}
      {...props}
      feedback={activeFeedback}
      setFeedback={setFeedback}
    />
  );
}

function CustomerStageDetailModalContent({
  isOpen,
  onClose,
  shipment = null,
  station = null,
  stage = null,
  documents,
  pricing = null,
  acid = null,
  dutyEstimate = null,
  financialSummary = null,
  financialStatement = [],
  customsObligations = [],
  isLoading = false,
  onPreviewDocument,
  onActionClick,
  feedback,
  setFeedback,
}: CustomerStageDetailModalContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyAction, setBusyAction] = useState<CustomerModalBusyAction>(null);

  // Preliminary Invoice Resubmit state
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const invoiceFileInputRef = useRef<HTMLInputElement>(null);

  // Dedicated per-slot refs (eliminates cross-slot contamination)
  const docFileInputRefs = useRef<Partial<Record<FinalShipmentDocumentType, HTMLInputElement | null>>>({});

  const isCancelled = isShipmentCancelled(shipment?.status);
  const isBusy = isPending || busyAction !== null;
  const isWorking = isCancelled || isBusy;

  const handleApproveEstimate = () => {
    if (!shipment?.id || !pricing || isWorking) return;
    setFeedback(null);
    setBusyAction("approve_estimate");
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    if (pricing.updated_at) {
      fd.append("expected_pricing_updated_at", pricing.updated_at);
    }
    startTransition(async () => {
      try {
        const res = await customerApproveEstimateAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم اعتماد تقدير السعر بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل اعتماد السعر." });
        }
      } catch (err) {
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء اعتماد تقدير السعر.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleRequestNegotiation = () => {
    if (!shipment?.id || isWorking) return;
    setFeedback(null);
    setBusyAction("request_negotiation");
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    startTransition(async () => {
      try {
        const res = await customerRequestNegotiationAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم طلب التفاوض على السعر بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل إرسال طلب التفاوض." });
        }
      } catch (err) {
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء إرسال طلب التفاوض.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleApproveFinalPrice = () => {
    if (!shipment?.id || !pricing?.final_price || isWorking) return;
    setFeedback(null);
    setBusyAction("approve_final_price");
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("expected_final_price", String(pricing.final_price));
    startTransition(async () => {
      try {
        const res = await customerApproveFinalPriceAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم اعتماد السعر النهائي بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل اعتماد السعر النهائي." });
        }
      } catch (err) {
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء اعتماد السعر النهائي.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleResubmitInvoice = (e: React.FormEvent, docId: string) => {
    e.preventDefault();
    if (!shipment?.id || !docId || isWorking) return;
    const validation = validateShipmentDocumentFile(invoiceFile);
    if (!validation.valid || !invoiceFile) {
      setFeedback({ type: "error", text: validation.valid ? "يرجى اختيار ملف الفاتورة المحدثة." : validation.error });
      return;
    }
    setFeedback(null);
    setBusyAction("resubmit_invoice");
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", docId);
    fd.append("file", invoiceFile);
    startTransition(async () => {
      try {
        const res = await customerResubmitInvoiceAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم رفع الفاتورة المحدثة بنجاح." });
          setInvoiceFile(null);
          if (invoiceFileInputRef.current) invoiceFileInputRef.current.value = "";
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل إعادة رفع الفاتورة." });
        }
      } catch (err) {
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء رفع الفاتورة المحدثة.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleUploadShipmentDoc = (file: File, docType: FinalShipmentDocumentType) => {
    if (!shipment?.id || isWorking) return;
    const validation = validateShipmentDocumentFile(file);
    if (!validation.valid) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }
    setFeedback(null);
    setBusyAction(docType);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_type", docType);
    fd.append("file", file);
    startTransition(async () => {
      try {
        const res = await customerUploadShipmentDocumentAction(fd);
        if (res.success) {
          setFeedback({ type: "success", text: res.message || "تم رفع المستند بنجاح." });
          router.refresh();
        } else {
          setFeedback({ type: "error", text: res.error || "فشل رفع المستند." });
        }
      } catch (err) {
        setFeedback({ type: "error", text: formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء رفع المستند. يرجى المحاولة مرة أخرى.") });
      } finally {
        setBusyAction(null);
      }
    });
  };

  if (!isOpen || (!station && !stage && !isLoading)) return null;

  const itemNumber = station?.number || stage?.number || "01";
  const itemTitle = station?.title || stage?.title || "";
  const itemStatusLabel = station?.statusLabel || stage?.statusLabel || "";
  const itemIsCompleted = station?.isCompleted ?? stage?.isCompleted ?? false;
  const itemIsCurrent = station?.isCurrent ?? stage?.isCurrent ?? false;
  const itemCompletedAt = station?.completedAt || stage?.completedAt || null;
  const itemDescription = station?.customerDescription || stage?.customerDescription || "";
  const itemMetaInfo = station?.metaInfo || stage?.metaInfo || null;

  // Station Key or Stage Key identifier
  const isPricingStation =
    station?.key === "02_pricing_approval" || stage?.key === "02_pricing";
  const isInvoiceNafezaStation =
    station?.key === "03_invoice_nafeza_acid" || stage?.key === "03_invoice_nafeza";
  const isDocumentsStation =
    station?.key === "04_documents_procedures" ||
    stage?.key === "04_documents" ||
    (stage?.key as string) === "05_type_procedures";
  const isInspectionDataStation =
    station?.key === "05_inspection_data_entry" ||
    stage?.key === "05_scouting" ||
    stage?.key === "06_inspection" ||
    stage?.key === "07_data_entry";
  const isValuationSettlementStation =
    station?.key === "06_valuation_settlement" ||
    stage?.key === "08_valuation" ||
    stage?.key === "09_settlement";
  const isReleaseDeliveryStation =
    station?.key === "07_release_delivery" || stage?.key === "10_clearance_release";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      isLoading={isLoading}
      preventClose={isBusy}
      badge={itemNumber}
      title={itemTitle}
      subtitle={
        <>
          <span
            className={
              itemIsCompleted
                ? "ship-badge ship-badge--dark"
                : itemIsCurrent
                ? "ship-badge ship-badge--accent"
                : "ship-badge"
            }
          >
            {itemStatusLabel}
          </span>
          {itemCompletedAt && (
            <span>• اكتملت في {formatDateAr(itemCompletedAt)}</span>
          )}
        </>
      }
      feedback={feedback}
      footer={
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isBusy}>
          إغلاق
        </Button>
      }
    >
      {isCancelled && (
        <div className="ship-alert ship-alert--danger" role="alert">
          <DynamicIcon name="XCircle" size={16} />
          <span>
            هذه الشحنة ملغاة؛ كافة الإجراءات مغلقة للقراءة فقط.
            {shipment?.cancellation_reason
              ? ` السبب: ${shipment.cancellation_reason}`
              : ""}
          </span>
        </div>
      )}

      {/* Explanation Banner */}
      <div className="ship-box">
        <div className="ship-row ship-row--sm">
          <DynamicIcon name="FileText" size={14} />
          <strong className="ship-label">تفاصيل ومحددات هذه المحطة:</strong>
        </div>
        <p className="ship-section-subtitle">{itemDescription}</p>
      </div>

      {/* Underlying Stages Grouping Breakdown */}
      {station?.underlyingStages && station.underlyingStages.length > 1 && (
        <div className="ship-box">
          <strong className="ship-label">المسارات التشغيلية المتضمنة:</strong>
          <div className="ship-stack ship-stack--sm">
            {station.underlyingStages.map((sub) => (
              <div key={sub.number} className="ship-box ship-box--white">
                <div className="ship-row ship-row--between ship-row--sm">
                  <div className="ship-row ship-row--sm ship-grow">
                    <span className="ship-badge ship-ltr">{sub.number}</span>
                    <span className="truncate">{sub.title}</span>
                  </div>
                  <span
                    className={
                      sub.isCompleted
                        ? "ship-badge ship-badge--dark"
                        : sub.isCurrent
                        ? "ship-badge ship-badge--accent"
                        : "ship-badge"
                    }
                  >
                    {sub.statusLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Public Milestone Reference */}
      {itemMetaInfo && (
        <div className="ship-alert ship-alert--accent">
          <div className="ship-row ship-row--between ship-row--wrap ship-grow">
            <strong>المرجع الموثق:</strong>
            <span className="ship-badge ship-badge--outline">{itemMetaInfo}</span>
          </div>
        </div>
      )}

      {/* Station 02: Pricing Actions for Customer */}
      {isPricingStation && (
        <div className="ship-card ship-card--subtle ship-card--compact">
          <div className="ship-row ship-row--between ship-row--wrap">
            <div className="ship-row ship-row--sm">
              <DynamicIcon name="Receipt" size={16} />
              <strong className="ship-label">بيانات تسعير الخدمة:</strong>
            </div>
            <span
              className={
                pricing?.status === "customer_approved"
                  ? "ship-badge ship-badge--dark"
                  : pricing?.status === "negotiation_requested" || shipment?.status === "negotiation"
                  ? "ship-badge ship-badge--accent-soft"
                  : pricing?.status === "final_proposed" || pricing?.final_price || shipment?.status === "price_agreed"
                  ? "ship-badge ship-badge--accent"
                  : "ship-badge"
              }
            >
              {pricing?.status === "customer_approved" && pricing?.approval_type === "final_fixed"
                ? "تمت الموافقة على السعر النهائي ✓"
                : pricing?.status === "negotiation_requested" || shipment?.status === "negotiation"
                ? "طلب التفاوض على السعر"
                : pricing?.status === "final_proposed" || pricing?.final_price || shipment?.status === "price_agreed"
                ? "تم تحديد السعر النهائي"
                : pricing?.status === "customer_approved" && pricing?.approval_type === "estimated_range"
                ? "تم اعتماد النطاق التقديري ✓"
                : pricing?.estimated_min_price
                ? "في انتظار موافقة العميل"
                : "قيد إعداد عرض السعر"}
            </span>
          </div>

          {pricing?.status === "customer_approved" && pricing?.approval_type === "final_fixed" ? (
            <div className="ship-box ship-box--white">
              <div className="ship-row ship-row--sm">
                <DynamicIcon name="CheckCircle" size={16} />
                <strong>تم اعتماد السعر النهائي بنجاح</strong>
              </div>
              <p className="ship-section-subtitle">
                السعر المعتمد:{" "}
                <strong className="ship-ltr">
                  {pricing.final_price?.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                </strong>
                {pricing.customer_approved_at && ` • بتاريخ ${formatDateAr(pricing.customer_approved_at)}`}
              </p>
            </div>
          ) : pricing?.status === "final_proposed" || pricing?.final_price || shipment?.status === "price_agreed" ? (
            <div className="ship-stack ship-stack--sm">
              <div className="ship-box ship-box--accent">
                <span className="ship-label">السعر النهائي المتفق عليه:</span>
                <strong className="ship-kpi-card__value ship-ltr">
                  {pricing?.final_price?.toLocaleString("ar-EG")} {pricing?.currency || "EGP"}
                </strong>
                <p className="ship-section-subtitle">
                  تم تحديد هذا السعر النهائي بعد الاتفاق. يرجى الضغط على زر الاعتماد للمتابعة لمراجعة الفاتورة.
                </p>
              </div>

              <Button
                type="button"
                variant="primary"
                size="md"
                className="btn--full"
                isLoading={busyAction === "approve_final_price"}
                disabled={isWorking}
                onClick={handleApproveFinalPrice}
              >
                <DynamicIcon name="Check" size={15} />
                <span>{busyAction === "approve_final_price" ? "جاري الاعتماد..." : "اعتماد وموافقة على السعر النهائي"}</span>
              </Button>
            </div>
          ) : pricing?.status === "customer_approved" && pricing?.approval_type === "estimated_range" ? (
            <div className="ship-box ship-box--white">
              <div className="ship-row ship-row--sm">
                <DynamicIcon name="CheckCircle" size={16} />
                <strong>تم اعتماد النطاق التقديري المبدئي</strong>
              </div>
              <p className="ship-section-subtitle">
                النطاق المعتمد:{" "}
                <strong className="ship-ltr">
                  {pricing.estimated_min_price.toLocaleString("ar-EG")} - {pricing.estimated_max_price.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                </strong>
              </p>
            </div>
          ) : pricing?.status === "negotiation_requested" || shipment?.status === "negotiation" ? (
            <div className="ship-alert ship-alert--accent">
              <DynamicIcon name="Clock" size={16} />
              <div className="ship-stack ship-stack--xs">
                <strong>طلب التفاوض قيد المتابعة</strong>
                <p className="ship-section-subtitle">
                  تم استلام طلبكم للتفاوض على السعر. سيقوم فريق العمليات بالتواصل معكم هاتفياً للاتفاق على السعر النهائي وتثبيته.
                </p>
              </div>
            </div>
          ) : pricing?.estimated_min_price ? (
            <div className="ship-stack ship-stack--sm">
              <div className="ship-box ship-box--accent">
                <span className="ship-label">نطاق السعر التقديري:</span>
                <strong className="ship-kpi-card__value ship-ltr">
                  {pricing.estimated_min_price.toLocaleString("ar-EG")} - {pricing.estimated_max_price?.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                </strong>
                <p className="ship-section-subtitle">
                  تقدير مبدئي لتكلفة التخليص الجمركي بناءً على بنود البضاعة.
                </p>
              </div>

              <div className="ship-grid ship-grid--2">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  className="btn--full"
                  isLoading={busyAction === "approve_estimate"}
                  disabled={isWorking}
                  onClick={handleApproveEstimate}
                >
                  <DynamicIcon name="Check" size={15} />
                  <span>{busyAction === "approve_estimate" ? "جاري الاعتماد..." : "الموافقة على التقدير المبدئي"}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="btn--full"
                  isLoading={busyAction === "request_negotiation"}
                  disabled={isWorking}
                  onClick={handleRequestNegotiation}
                >
                  <DynamicIcon name="MessageSquare" size={15} />
                  <span>{busyAction === "request_negotiation" ? "جاري الإرسال..." : "طلب التفاوض على السعر"}</span>
                </Button>
              </div>
            </div>
          ) : (
            <p className="ship-section-subtitle text-center">
              فريق العمل يقوم بدراسة بنود الشحنة لتقديم عرض السعر المبدئي.
            </p>
          )}

          {dutyEstimate && (
            <DutyEstimateCard estimate={dutyEstimate} />
          )}
        </div>
      )}

      {/* Station 03: Preliminary Invoice & ACID info */}
      {isInvoiceNafezaStation && (
        <div className="ship-stack ship-stack--sm">
          {acid?.acid_number && (
            <div
              className={
                isValidAcidNumber(acid.acid_number)
                  ? "ship-box"
                  : "ship-box ship-box--accent"
              }
            >
              <div className="ship-row ship-row--between ship-row--wrap">
                <span className="ship-muted">رقم القيد الجمركي المبدئي (ACID):</span>
                <div className="ship-row ship-row--sm">
                  <strong className="ship-ltr">{acid.acid_number}</strong>
                  {!isValidAcidNumber(acid.acid_number) && (
                    <span className="ship-badge ship-badge--dark">رقم غير صالح</span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="ship-row ship-row--sm">
            <DynamicIcon name="FileCheck" size={15} />
            <strong className="ship-label">الفاتورة المبدئية للشحنة:</strong>
          </div>

          {documents
            .filter((d) =>
              [
                "commercial_invoice",
                "proforma_invoice",
                "invoice",
                "فاتورة مبدئية",
                "الفاتورة التجارية",
              ].includes(d.document_type || ""),
            )
            .map((doc) => {
              const isApproved = doc.status === "approved";
              const isRevision = doc.status === "revision_required";

              return (
                <div key={doc.id} className="ship-stack ship-stack--sm">
                  <div className="ship-box">
                    <div className="ship-row ship-row--between ship-row--wrap">
                      <div className="ship-stack ship-stack--xs ship-grow">
                        <strong dir="ltr" className="ship-ltr truncate">{doc.file_name}</strong>
                        <span className="ship-muted">
                          {isApproved
                            ? "فاتورة معتمدة رسمياً (غير قابلة للتعديل)"
                            : isRevision
                            ? "مطلوب تعديل الفاتورة وإعادة رفعها"
                            : "قيد التدقيق من العمليات"}
                        </span>
                      </div>

                      <div className="ship-row ship-row--sm ship-shrink-0">
                        <span
                          className={
                            isApproved
                              ? "ship-badge ship-badge--dark"
                              : isRevision
                              ? "ship-badge ship-badge--accent"
                              : "ship-badge"
                          }
                        >
                          {isApproved ? "معتمدة ✓" : isRevision ? "تعديل مطلوب" : "بانتظار الاعتماد"}
                        </span>

                        {onPreviewDocument && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onPreviewDocument(doc)}
                          >
                            <DynamicIcon name="Eye" size={14} />
                            <span>معاينة</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {isRevision && (
                    <div className="ship-card ship-card--accent ship-card--compact">
                      <div className="ship-row ship-row--start ship-row--sm">
                        <DynamicIcon name="AlertCircle" size={16} />
                        <div className="ship-stack ship-stack--xs">
                          <strong className="ship-label">سبب طلب التعديل من الإدارة:</strong>
                          <p className="ship-section-subtitle">
                            {doc.review_note || "يرجى مراجعة الفاتورة وإعادة رفع نسخة مصححة."}
                          </p>
                        </div>
                      </div>

                      <fieldset disabled={isCancelled} className="ship-fieldset-reset">
                        <form noValidate onSubmit={(e) => handleResubmitInvoice(e, doc.id)} className="ship-stack ship-stack--sm">
                          <label className="ship-label">
                            اختيار ملف الفاتورة المحدثة (PDF أو صور، بحد أقصى 20 ميجابايت):
                          </label>
                          <input
                            type="file"
                            ref={invoiceFileInputRef}
                            accept=".pdf,image/jpeg,image/png,image/webp"
                            required
                            onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                            className="ship-input"
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            size="md"
                            className="btn--full"
                            disabled={!invoiceFile || isWorking}
                            isLoading={busyAction === "resubmit_invoice"}
                          >
                            <DynamicIcon name="Upload" size={15} />
                            <span>{busyAction === "resubmit_invoice" ? "جاري الرفع..." : "إعادة رفع الفاتورة المصححة"}</span>
                          </Button>
                        </form>
                      </fieldset>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Station 04: Documents List for Customer */}
      {isDocumentsStation && (
        <div className="ship-stack ship-stack--sm">
          <div className="ship-row ship-row--between ship-row--wrap">
            <div className="ship-row ship-row--sm">
              <DynamicIcon name="FileCheck" size={15} />
              <strong className="ship-label">مستندات الشحن النهائية الأربعة:</strong>
            </div>
            <span className="ship-muted">الحد الأقصى للملف: 20 ميجابايت (PDF أو صور)</span>
          </div>

          <div className="ship-stack ship-stack--sm">
            {FINAL_SHIPMENT_DOCUMENT_TYPES.map((docType) => {
              const docLabel = FINAL_DOCUMENT_TYPE_LABELS[docType];
              const doc = documents.find((d) => matchFinalDocumentType(d.document_type) === docType);
              const isApproved = doc?.status === "approved";
              const isRevision = doc?.status === "revision_required";
              const isPendingDoc = doc?.status === "pending";

              return (
                <div key={docType} className="ship-stack ship-stack--xs">
                  <div className="ship-box">
                    <div className="ship-row ship-row--between ship-row--wrap">
                      <div className="ship-stack ship-stack--xs ship-grow">
                        <strong className="truncate">{docLabel}</strong>
                        <span className="ship-muted truncate">
                          {doc ? (
                            <span dir="ltr" className="ship-ltr">
                              {doc.file_name}
                            </span>
                          ) : (
                            "لم يتم رفع المستند بعد"
                          )}
                        </span>
                      </div>

                      <div className="ship-row ship-row--sm ship-shrink-0">
                        <span
                          className={
                            isApproved
                              ? "ship-badge ship-badge--dark"
                              : isRevision
                              ? "ship-badge ship-badge--accent"
                              : isPendingDoc
                              ? "ship-badge ship-badge--accent-soft"
                              : "ship-badge"
                          }
                        >
                          {isApproved
                            ? "معتمد ✓"
                            : isRevision
                            ? "تعديل مطلوب"
                            : isPendingDoc
                            ? "قيد المراجعة"
                            : "مفقود"}
                        </span>

                        {doc && onPreviewDocument && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onPreviewDocument(doc)}
                          >
                            <DynamicIcon name="Eye" size={14} />
                            <span>معاينة</span>
                          </Button>
                        )}

                        {!isApproved && (
                          <>
                            <input
                              type="file"
                              ref={(el) => {
                                docFileInputRefs.current[docType] = el;
                              }}
                              aria-label={`اختيار ملف ${docLabel}`}
                              data-slot-type={docType}
                              accept=".pdf,image/jpeg,image/png,image/webp"
                              disabled={isWorking}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.currentTarget.value = "";
                                if (file) {
                                  handleUploadShipmentDoc(file, docType);
                                }
                              }}
                            />
                            <Button
                              type="button"
                              variant={isRevision ? "primary" : doc ? "ghost" : "secondary"}
                              size="sm"
                              isLoading={busyAction === docType}
                              disabled={isWorking}
                              onClick={() => {
                                docFileInputRefs.current[docType]?.click();
                              }}
                            >
                              <DynamicIcon name="Upload" size={14} />
                              <span>{busyAction === docType ? "جاري الرفع..." : doc ? "استبدال" : "رفع"}</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isRevision && doc?.review_note && (
                    <div className="ship-alert ship-alert--accent">
                      <DynamicIcon name="AlertCircle" size={15} />
                      <div>
                        <strong>ملاحظة التعديل: </strong>
                        <span>{doc.review_note}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Read-only Form 46 status notice for customer (admin-only entry) */}
          {(() => {
            const form46Sub =
              stage?.form46SubProcess ||
              station?.underlyingStages?.find((s) => s.key === "04_documents")?.form46SubProcess;
            const form46Num = form46Sub?.referenceNumber || null;
            const form46Done = form46Sub?.status === "completed" || Boolean(form46Num);

            return (
              <div className={form46Done ? "ship-box ship-box--white" : "ship-card ship-card--accent ship-card--compact"}>
                <div className="ship-row ship-row--between ship-row--wrap">
                  <div className="ship-row ship-row--sm">
                    <DynamicIcon name="ShieldCheck" size={16} />
                    <strong>رقم 46 الجمركي</strong>
                  </div>
                  <span className={form46Done ? "ship-badge ship-badge--dark" : "ship-badge ship-badge--outline"}>
                    {form46Done ? "تم التوثيق ✓" : "بانتظار فريق OUT"}
                  </span>
                </div>
                {form46Num ? (
                  <p className="ship-section-subtitle">
                    تم استخراج وتوثيق رقم 46 الجمركي:{" "}
                    <strong className="ship-ltr">{form46Num}</strong>{" "}
                    بواسطة إدارة العمليات في OUT.
                  </p>
                ) : (
                  <p className="ship-section-subtitle">
                    بانتظار قيام إدارة العمليات في OUT باستخراج وتأكيد رقم 46 الجمركي بعد اعتماد المستندات النهائية الأربعة (لا يتطلب أي إدخال من العميل).
                  </p>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Station 05: Inspection & Data Entry */}
      {isInspectionDataStation && (
        <div className="ship-box">
          <strong className="ship-label">الكشف الميداني والمعاينة وإدراج البيانات:</strong>
          <p className="ship-section-subtitle">
            يقوم فريق العمل الميداني بالكشف في ساحة الوصول ومتابعة المعاينة الجمركية الدقيقة
            لمطابقة الطرود والأوزان، وإتمام إدراج البيانات الجمركية على المنظومة الرسمية.
          </p>
        </div>
      )}

      {/* Station 06: Duties Settlement info for Customer */}
      {isValuationSettlementStation && (
        <div className="ship-card ship-card--subtle ship-card--compact">
          <div className="ship-row ship-row--between ship-row--wrap">
            <strong className="ship-label">التقييم الجمركي وسداد الرسوم:</strong>
            {financialSummary && (
              <span
                className={
                  financialSummary.is_financial_settlement_complete
                    ? "ship-badge ship-badge--dark"
                    : "ship-badge ship-badge--accent"
                }
              >
                {financialSummary.is_financial_settlement_complete
                  ? "مكتملة التسوية"
                  : "بانتظار استكمال التسوية"}
              </span>
            )}
          </div>

          {pricing?.status === "final_proposed" && pricing.final_price != null && (
            <div className="ship-alert ship-alert--accent">
              <DynamicIcon name="AlertTriangle" size={16} />
              <div className="ship-stack ship-stack--xs ship-grow">
                <strong>السعر النهائي المعدَّل بانتظار موافقتك قبل إغلاق التسوية</strong>
                <p className="ship-section-subtitle">
                  السعر النهائي المقترح لأتعاب OUT:{" "}
                  <strong className="ship-ltr">
                    {pricing.final_price.toLocaleString("ar-EG")} {pricing.currency || "EGP"}
                  </strong>
                  . يرجى اعتماده لاستكمال مرحلة التسوية المالية.
                </p>
                <div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    isLoading={isPending}
                    onClick={handleApproveFinalPrice}
                  >
                    <DynamicIcon name="Check" size={14} />
                    <span>{isPending ? "جاري الاعتماد..." : "اعتماد وموافقة على السعر النهائي"}</span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {financialSummary ? (
            <div className="ship-stack ship-stack--xs">
              <div className="ship-row ship-row--between">
                <span className="ship-muted">إجمالي الرسوم الجمركية ({customsObligations.length} مطالبة):</span>
                <strong className="ship-ltr">
                  {financialSummary.assessed_customs_obligation.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              <div className="ship-row ship-row--between">
                <span className="ship-muted">المسدد لمصلحة الجمارك:</span>
                <strong className="ship-ltr">
                  {financialSummary.total_customs_covered.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              <div className="ship-row ship-row--between">
                <span className="ship-muted">المتبقي لمصلحة الجمارك:</span>
                <strong className="ship-ltr">
                  {financialSummary.remaining_customs_obligation.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              {financialSummary.pending_direct_customs_payments > 0 && (
                <div className="ship-row ship-row--between">
                  <span className="ship-muted">إشعارات سداد مباشر قيد التحقق:</span>
                  <strong className="ship-ltr">
                    {financialSummary.pending_direct_customs_payments.toLocaleString("ar-EG")} ج.م
                  </strong>
                </div>
              )}
              <div className="ship-row ship-row--between">
                <span className="ship-muted">أتعاب OUT المعتمدة:</span>
                <strong className="ship-ltr">
                  {financialSummary.confirmed_out_service_fee.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              <div className="ship-row ship-row--between">
                <span className="ship-muted">إجمالي المستحق لشركة OUT:</span>
                <strong className="ship-ltr">
                  {financialSummary.total_customer_receivable_to_out.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              <div className="ship-row ship-row--between">
                <span className="ship-muted">المبلغ المحصل لصالح OUT:</span>
                <strong className="ship-ltr">
                  {financialSummary.total_received_by_out.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              <div className="ship-row ship-row--between">
                <span className="ship-muted">الرصيد المتبقي لشركة OUT:</span>
                <strong className="ship-ltr">
                  {financialSummary.outstanding_balance_to_out.toLocaleString("ar-EG")} ج.م
                </strong>
              </div>
              {financialStatement.length > 0 && (
                <p className="ship-section-subtitle">
                  الحركات المالية المعتمدة المسجلة في كشف الحساب: {financialStatement.length} حركة.
                </p>
              )}
            </div>
          ) : (
            <p className="ship-section-subtitle">
              يتم احتساب الرسوم الجمركية والضرائب المقررة رسمياً، وسدادها مباشرة أو عبر حساب شركة
              OUT بالنيابة وتوثيق إيصال السداد البنكي لإنهاء متطلبات الإفراج.
            </p>
          )}

          {onActionClick && (
            <div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => onActionClick("pricing")}
              >
                عرض كشف الحساب المالي الكامل
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Station 07: Clearance and delivery milestones */}
      {isReleaseDeliveryStation && (
        <div className="ship-box">
          <strong className="ship-label">الإفراج وخروج الميناء والتسليم:</strong>
          <p className="ship-section-subtitle">
            بمجرد صدور إذن الإفراج الجمركي الرسمي، يتم إنهاء إجراءات بوابات الميناء وتنسيق خروج
            الشحنة وتسليمها الفعلي إلى مستودعك أو الناقل المعتمد.
          </p>
        </div>
      )}
    </Modal>
  );
}
