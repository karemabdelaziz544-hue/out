"use client";

import React, { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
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
import { customerResubmitInvoiceAction } from "@/lib/shipments/invoice-review-actions";
import { customerUploadShipmentDocumentAction } from "@/lib/shipments/document-actions";

interface CustomerStageDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment?: Shipment | null;
  station?: CustomerJourneyStation | null;
  stage?: AuthoritativeJourneyStage | null;
  documents: DocumentItem[];
  pricing?: ShipmentPricing | null;
  acid?: ShipmentAcid | null;
  financialSummary?: ShipmentFinancialSummary | null;
  financialStatement?: CustomerShipmentFinancialStatementItem[];
  customsObligations?: CustomerCustomsObligationItem[];
  isLoading?: boolean;
  onPreviewDocument?: (doc: DocumentItem) => void;
  onActionClick?: (tab: "documents" | "pricing" | "specs") => void;
}

export function CustomerStageDetailModal(props: CustomerStageDetailModalProps) {
  if (!props.isOpen || (!props.station && !props.stage && !props.isLoading)) return null;
  const syncKey = `${props.station?.key || props.stage?.key || ""}_${props.shipment?.updated_at || ""}_${props.pricing?.updated_at || ""}_${props.acid?.updated_at || ""}`;
  return <CustomerStageDetailModalContent key={syncKey} {...props} />;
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
  financialSummary = null,
  financialStatement = [],
  customsObligations = [],
  isLoading = false,
  onPreviewDocument,
  onActionClick,
}: CustomerStageDetailModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Preliminary Invoice Resubmit state
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const invoiceFileInputRef = useRef<HTMLInputElement>(null);

  // Final Documents Upload state
  const [uploadingDocType, setUploadingDocType] = useState<FinalShipmentDocumentType | null>(null);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB
  const ALLOWED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

  const handleApproveEstimate = () => {
    if (!shipment?.id || !pricing) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    if (pricing.updated_at) {
      fd.append("expected_pricing_updated_at", pricing.updated_at);
    }
    startTransition(async () => {
      const res = await customerApproveEstimateAction(fd);
      if (res.success) {
        setFeedback({ type: "success", text: res.message || "تم اعتماد تقدير السعر بنجاح." });
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error || "فشل اعتماد السعر." });
      }
    });
  };

  const handleRequestNegotiation = () => {
    if (!shipment?.id) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    startTransition(async () => {
      const res = await customerRequestNegotiationAction(fd);
      if (res.success) {
        setFeedback({ type: "success", text: res.message || "تم طلب التفاوض على السعر بنجاح." });
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error || "فشل إرسال طلب التفاوض." });
      }
    });
  };

  const handleApproveFinalPrice = () => {
    if (!shipment?.id || !pricing?.final_price) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("expected_final_price", String(pricing.final_price));
    startTransition(async () => {
      const res = await customerApproveFinalPriceAction(fd);
      if (res.success) {
        setFeedback({ type: "success", text: res.message || "تم اعتماد السعر النهائي بنجاح." });
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error || "فشل اعتماد السعر النهائي." });
      }
    });
  };

  const handleResubmitInvoice = (e: React.FormEvent, docId: string) => {
    e.preventDefault();
    if (!shipment?.id || !docId || !invoiceFile) return;
    if (invoiceFile.size > MAX_FILE_SIZE) {
      setFeedback({ type: "error", text: "حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت)." });
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(invoiceFile.type)) {
      setFeedback({ type: "error", text: "نوع الملف غير مدعوم. الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP)." });
      return;
    }
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_id", docId);
    fd.append("file", invoiceFile);
    startTransition(async () => {
      const res = await customerResubmitInvoiceAction(fd);
      if (res.success) {
        setFeedback({ type: "success", text: res.message || "تم رفع الفاتورة المحدثة بنجاح." });
        setInvoiceFile(null);
        if (invoiceFileInputRef.current) invoiceFileInputRef.current.value = "";
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error || "فشل إعادة رفع الفاتورة." });
      }
    });
  };

  const handleUploadShipmentDoc = (file: File, docType: FinalShipmentDocumentType) => {
    if (!shipment?.id) return;
    if (file.size > MAX_FILE_SIZE) {
      setFeedback({ type: "error", text: "حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت)." });
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFeedback({ type: "error", text: "نوع الملف غير مدعوم. الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP)." });
      return;
    }
    setFeedback(null);
    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("document_type", docType);
    fd.append("file", file);
    startTransition(async () => {
      const res = await customerUploadShipmentDocumentAction(fd);
      if (res.success) {
        setFeedback({ type: "success", text: res.message || "تم رفع المستند بنجاح." });
        setUploadingDocType(null);
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error || "فشل رفع المستند." });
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
      preventClose={isPending}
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
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isPending}>
          إغلاق
        </Button>
      }
    >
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
                isLoading={isPending}
                onClick={handleApproveFinalPrice}
              >
                <DynamicIcon name="Check" size={15} />
                <span>{isPending ? "جاري الاعتماد..." : "اعتماد وموافقة على السعر النهائي"}</span>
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
                  isLoading={isPending}
                  onClick={handleApproveEstimate}
                >
                  <DynamicIcon name="Check" size={15} />
                  <span>{isPending ? "جاري الاعتماد..." : "الموافقة على التقدير المبدئي"}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="btn--full"
                  disabled={isPending}
                  onClick={handleRequestNegotiation}
                >
                  <DynamicIcon name="MessageSquare" size={15} />
                  <span>طلب التفاوض على السعر</span>
                </Button>
              </div>
            </div>
          ) : (
            <p className="ship-section-subtitle text-center">
              فريق العمل يقوم بدراسة بنود الشحنة لتقديم عرض السعر المبدئي.
            </p>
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
                          disabled={!invoiceFile}
                          isLoading={isPending}
                        >
                          <DynamicIcon name="Upload" size={15} />
                          <span>{isPending ? "جاري الرفع..." : "إعادة رفع الفاتورة المصححة"}</span>
                        </Button>
                      </form>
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

          <input
            type="file"
            ref={docFileInputRef}
            accept=".pdf,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && uploadingDocType) {
                handleUploadShipmentDoc(file, uploadingDocType);
              }
              if (docFileInputRef.current) docFileInputRef.current.value = "";
            }}
          />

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
                          <Button
                            type="button"
                            variant={isRevision ? "primary" : doc ? "ghost" : "secondary"}
                            size="sm"
                            isLoading={isPending && uploadingDocType === docType}
                            disabled={isPending}
                            onClick={() => {
                              setUploadingDocType(docType);
                              docFileInputRef.current?.click();
                            }}
                          >
                            <DynamicIcon name="Upload" size={14} />
                            <span>{doc ? "استبدال" : "رفع"}</span>
                          </Button>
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
