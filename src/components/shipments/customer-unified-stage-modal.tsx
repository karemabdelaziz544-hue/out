"use client";

/**
 * Customer Unified Stage Modal Component
 *
 * Implements the customer-safe stage popup for the 7-stage OUT customs journey:
 * 1. Shows only customer-appropriate information (no internal staff notes, employee IDs, or checklists).
 * 2. If upcoming: Shows concise friendly preview without exposing internal operations.
 * 3. If completed: Shows concise approved results and verified references.
 * 4. If current:
 *    - If customer action required (e.g. approve price, revise invoice, upload documents),
 *      exposes the exact permitted controls.
 *    - If waiting for OUT operations, provides clear and reassuring operational status.
 */

import React, { useState, useTransition } from "react";
import { Button, Modal } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DutyEstimateCard } from "@/components/tariff";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import type {
  UnifiedJourneyStage,
  ShipmentCustomsJourney,
  CustomsDutiesSettlementData,
  ClearanceReleaseStageData,
} from "@/types/journey";
import { GOODS_CATEGORY_LABELS } from "@/types/journey";
import type {
  Shipment,
  DocumentItem,
  ShipmentPricing,
  ShipmentPricingHistoryItem,
  ShipmentInvoiceReview,
  ShipmentAcid,
  FinalShipmentDocumentType,
  ShipmentDutyEstimate,
} from "@/types";
import { FINAL_SHIPMENT_DOCUMENT_TYPES, FINAL_DOCUMENT_TYPE_LABELS, matchFinalDocumentType } from "@/types";
import type { ShipmentFinancialSummary } from "@/types/financial";

// Customer Server Actions
import {
  customerApproveEstimateAction,
  customerRequestNegotiationAction,
  customerApproveFinalPriceAction,
} from "@/lib/shipments/pricing-actions";
import { customerResubmitInvoiceAction } from "@/lib/shipments/invoice-review-actions";
import { customerUploadShipmentDocumentAction } from "@/lib/shipments/document-actions";

interface CustomerUnifiedStageModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: Shipment;
  stage: UnifiedJourneyStage;
  pricing?: ShipmentPricing | null;
  pricingHistory?: ShipmentPricingHistoryItem[];
  invoiceReviews?: ShipmentInvoiceReview[];
  acid?: ShipmentAcid | null;
  documents?: DocumentItem[];
  journey?: ShipmentCustomsJourney | null;
  financialSummary?: ShipmentFinancialSummary | null;
  dutyEstimate?: ShipmentDutyEstimate | null;
  isLoading?: boolean;
  onPreviewDocument?: (doc: DocumentItem) => void;
}

export function CustomerUnifiedStageModal({
  isOpen,
  onClose,
  shipment,
  stage,
  pricing = null,
  pricingHistory = [],
  invoiceReviews = [],
  acid = null,
  documents = [],
  journey = null,
  financialSummary = null,
  dutyEstimate = null,
  isLoading = false,
  onPreviewDocument,
}: CustomerUnifiedStageModalProps) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [copiedAcid, setCopiedAcid] = useState(false);

  // Stage 03 replacement invoice state
  const [replacementInvoiceFile, setReplacementInvoiceFile] = useState<File | null>(null);

  // Stage 05 document upload states
  const [uploadingDocType, setUploadingDocType] = useState<FinalShipmentDocumentType | null>(null);
  const [selectedDocFiles, setSelectedDocFiles] = useState<Partial<Record<FinalShipmentDocumentType, File>>>({});

  if (!isOpen) return null;

  const isCurrent = stage.isCurrent;
  const isCompleted = stage.isCompleted;
  const isUpcoming = stage.isUpcoming;

  // Find preliminary invoice document
  const invoiceDoc = documents.find(
    (d) =>
      d.document_type === "commercial_invoice" ||
      d.document_type === "الفاتورة التجارية" ||
      d.document_type === "proforma_invoice" ||
      d.document_type === "فاتورة مبدئية",
  );
  const latestInvoiceReview = invoiceReviews[0] || null;

  // Group 4 final shipment documents
  const finalDocs = FINAL_SHIPMENT_DOCUMENT_TYPES.map((type) => {
    const doc = documents.find((d) => matchFinalDocumentType(d.document_type) === type);
    return {
      type,
      label: FINAL_DOCUMENT_TYPE_LABELS[type],
      doc: doc || null,
    };
  });

  const st9 = journey?.stages?.find((s) => s.stage_key === "stage_9_fees_payments");
  const stage9Settlement = (st9?.stage_data as CustomsDutiesSettlementData | undefined) || null;

  const st10 = journey?.stages?.find((s) => s.stage_key === "stage_10_clearance_release");
  const stage10Data = (st10?.stage_data as ClearanceReleaseStageData | undefined) || null;

  const handleCopyAcid = () => {
    if (!acid?.acid_number) return;
    navigator.clipboard.writeText(acid.acid_number);
    setCopiedAcid(true);
    setTimeout(() => setCopiedAcid(false), 2000);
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
          <span
            className={
              isCurrent
                ? "ship-badge ship-badge--accent"
                : isCompleted
                ? "ship-badge ship-badge--dark"
                : "ship-badge"
            }
          >
            {stage.statusLabel}
          </span>
          <span>{stage.customerDescription}</span>
        </>
      }
      feedback={feedback ? { type: feedback.type, text: feedback.message } : null}
      footer={
        <div className="ship-row ship-row--between ship-row--wrap ship-grow">
          <span className="ship-muted ship-ltr">
            {stage.number} / 07 — OUT Clearance Journey
          </span>
          <Button type="button" variant="primary" size="sm" onClick={onClose} disabled={isPending}>
            إغلاق
          </Button>
        </div>
      }
    >
      <div className="ship-stack ship-stack--md">
          {/* ── Upcoming Stage Preview (Section 6) ── */}
          {isUpcoming && (
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-700 space-y-2">
              <div className="flex items-center gap-2 font-bold text-xs text-neutral-900">
                <DynamicIcon name="Clock" className="w-4 h-4 text-neutral-400" />
                المرحلة لم تبدأ بعد
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                {stage.customerDescription}
              </p>
              <p className="text-[11px] text-neutral-400 pt-1">
                سيتم تفعيل هذه المرحلة تلقائياً فور استكمال المرحلة السابقة.
              </p>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 01: استلام طلب الشحنة
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "01_intake" && (
            <div className="space-y-4">
              <div className="bg-neutral-50 rounded-xl p-4 border border-neutral-200/80 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  بيانات الشحنة المسجلة
                </h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-neutral-400 block text-[11px]">رقم الشحنة</span>
                    <span dir="ltr" className="ship-ltr font-bold text-neutral-900">
                      {shipment.reference_number || shipment.id.slice(0, 8)}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[11px]">ميناء الوصول</span>
                    <span className="font-semibold text-neutral-900">
                      {shipment.port_of_arrival || "لم يحدد"}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[11px]">نوع البضائع</span>
                    <span className="font-semibold text-neutral-900">
                      {journey?.goods_category
                        ? GOODS_CATEGORY_LABELS[journey.goods_category]
                        : shipment.goods_category
                        ? GOODS_CATEGORY_LABELS[shipment.goods_category]
                        : "عامة"}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[11px]">بلد المنشأ</span>
                    <span className="font-semibold text-neutral-900">
                      {shipment.country_of_origin || "غير محدد"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 text-emerald-900 flex items-start gap-3">
                <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold">تم استلام طلب الشحنة وتدقيقه بنجاح</p>
                  <p className="text-emerald-800 text-[11px] leading-relaxed">
                    قام فريق OUT بتدقيق البيانات الأساسية وتحديد المسار الجمركي المناسب للشحنة.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 02: التسعير وموافقة العميل
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "02_pricing" && (
            <div className="space-y-4">
              {pricing && (
                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                      عرض السعر لخدمة التخليص
                    </span>
                    <span className="text-xs font-bold text-neutral-900">
                      {pricing.status === "customer_approved"
                        ? "معتمد ومؤكد ✓"
                        : pricing.status === "final_proposed"
                        ? "سعر نهائي بانتظار موافقتك"
                        : pricing.status === "negotiation_requested"
                        ? "طلب تفاوض قيد المتابعة"
                        : pricing.status === "proposed"
                        ? "عرض سعر متاح للمراجعة"
                        : "قيد الإعداد"}
                    </span>
                  </div>

                  {/* Display Price Values */}
                  <div className="p-4 rounded-xl bg-white border border-neutral-200 shadow-sm">
                    {pricing.final_price != null ? (
                      <div>
                        <span className="text-xs text-neutral-400 block">السعر النهائي المتفق عليه:</span>
                        <div className="text-2xl font-black text-neutral-900 mt-1">
                          {pricing.final_price.toLocaleString("ar-EG")}{" "}
                          <span className="text-sm font-bold text-neutral-500">{pricing.currency || "EGP"}</span>
                        </div>
                      </div>
                    ) : pricing.estimated_min_price != null && pricing.estimated_max_price != null ? (
                      <div>
                        <span className="text-xs text-neutral-400 block">نطاق السعر التقديري:</span>
                        <div className="text-xl font-black text-neutral-900 mt-1">
                          {pricing.estimated_min_price.toLocaleString("ar-EG")} – {pricing.estimated_max_price.toLocaleString("ar-EG")}{" "}
                          <span className="text-sm font-bold text-neutral-500">{pricing.currency || "EGP"}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-500">يقوم فريق OUT بإعداد عرض السعر للشحنة...</p>
                    )}

                    {pricingHistory && pricingHistory[0]?.notes && (
                      <p className="text-xs text-neutral-500 pt-1 border-t border-neutral-100">
                        {pricingHistory[0].notes}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Customer Actions (When Waiting for Customer) */}
              {isCurrent && stage.status === "waiting_customer" && pricing && (
                <div className="space-y-3 pt-2">
                  <h4 className="text-xs font-bold text-neutral-900">الإجراء المطلوب من سيادتكم:</h4>

                  {/* Proposed estimate */}
                  {pricing.status === "proposed" && (
                    <div className="ship-grid ship-grid--2">
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        fullWidth
                        isLoading={isPending}
                        onClick={() => {
                          startTransition(async () => {
                            try {
                              setFeedback(null);
                              const fd = new FormData();
                              fd.set("shipment_id", shipment.id);
                              if (pricing.updated_at) {
                                fd.set("expected_pricing_updated_at", pricing.updated_at);
                              }
                              const res = await customerApproveEstimateAction(fd);
                              if (res.success) {
                                setFeedback({
                                  type: "success",
                                  message:
                                    res.message ||
                                    "تم اعتماد عرض السعر بنجاح، وسيتم الآن مراجعة الفاتورة المبدئية.",
                                });
                              } else {
                                setFeedback({
                                  type: "error",
                                  message: res.error || "فشل اعتماد السعر.",
                                });
                              }
                            } catch {
                              setFeedback({
                                type: "error",
                                message: "حدث خطأ غير متوقع أثناء اعتماد عرض السعر.",
                              });
                            }
                          });
                        }}
                        disabled={isPending}
                      >
                        <DynamicIcon name="CheckCircle" size={16} />
                        <span>{isPending ? "جاري الحفظ..." : "الموافقة على التقدير المبدئي"}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        fullWidth
                        onClick={() => {
                          startTransition(async () => {
                            setFeedback(null);
                            const fd = new FormData();
                            fd.set("shipment_id", shipment.id);
                            const res = await customerRequestNegotiationAction(fd);
                            if (res.success) {
                              setFeedback({ type: "success", message: res.message || "تم إرسال طلب التفاوض بنجاح" });
                            } else {
                              setFeedback({ type: "error", message: res.error || "فشل إرسال طلب التفاوض" });
                            }
                          });
                        }}
                        disabled={isPending}
                      >
                        <DynamicIcon name="MessageSquare" size={16} />
                        <span>{isPending ? "جاري الإرسال..." : "طلب التفاوض على السعر"}</span>
                      </Button>
                    </div>
                  )}

                  {/* Final proposed */}
                  {pricing.status === "final_proposed" && (
                    <Button
                      type="button"
                      variant="accent"
                      size="md"
                      fullWidth
                      isLoading={isPending}
                      onClick={() => {
                        startTransition(async () => {
                          setFeedback(null);
                          const fd = new FormData();
                          fd.set("shipment_id", shipment.id);
                          if (pricing.final_price) {
                            fd.set("expected_final_price", pricing.final_price.toString());
                          }
                          const res = await customerApproveFinalPriceAction(fd);
                          if (res.success) {
                            setFeedback({ type: "success", message: res.message || "تم اعتماد السعر النهائي بنجاح" });
                            setTimeout(() => onClose(), 1000);
                          } else {
                            setFeedback({ type: "error", message: res.error || "فشل اعتماد السعر النهائي" });
                          }
                        });
                      }}
                      disabled={isPending}
                    >
                      <DynamicIcon name="Check" size={16} />
                      <span>{isPending ? "جاري الحفظ..." : "اعتماد السعر النهائي والبدء في الإجراءات"}</span>
                    </Button>
                  )}
                </div>
              )}

              {/* Already approved */}
              {pricing?.status === "customer_approved" && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
                  <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-bold block">تم اعتماد عرض السعر والموافقة الرسمية</span>
                    {pricing.customer_approved_at && (
                      <span className="text-[11px] text-emerald-700">
                        بتاريخ: {formatDateAr(pricing.customer_approved_at)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {dutyEstimate && <DutyEstimateCard estimate={dutyEstimate} />}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 03: مراجعة الفاتورة المبدئية
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "03_invoice_review" && (
            <div className="space-y-4">
              {/* Document Overview */}
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <DynamicIcon name="FileText" className="w-5 h-5 text-neutral-500" />
                  <div>
                    <h5 className="font-bold text-xs text-neutral-900">
                      {invoiceDoc?.file_name ? (
                        <span dir="ltr" className="ship-ltr">
                          {invoiceDoc.file_name}
                        </span>
                      ) : (
                        "الفاتورة المبدئية (Proforma Invoice)"
                      )}
                    </h5>
                    <span className="text-[11px] text-neutral-500">
                      {invoiceDoc?.status === "approved"
                        ? "معتمدة ومطابقة ✓"
                        : invoiceDoc?.status === "revision_required"
                        ? "مطلوب تعديل"
                        : "قيد التدقيق"}
                    </span>
                  </div>
                </div>
                {invoiceDoc && onPreviewDocument && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onPreviewDocument(invoiceDoc)}
                  >
                    <DynamicIcon name="Eye" size={14} />
                    <span>معاينة</span>
                  </Button>
                )}
              </div>

              {/* Revision note from admin if revision required */}
              {(stage.status === "needs_correction" || invoiceDoc?.status === "revision_required") && latestInvoiceReview?.note && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <DynamicIcon name="AlertTriangle" className="w-4 h-4 text-rose-600" />
                    ملاحظات التعديل المطلوبة من إدارة التخليص:
                  </div>
                  <p className="text-xs bg-white/80 p-2.5 rounded-lg border border-rose-100 leading-relaxed font-mono">
                    {latestInvoiceReview.note}
                  </p>
                </div>
              )}

              {/* Re-upload form if revision required */}
              {(stage.status === "needs_correction" || invoiceDoc?.status === "revision_required") && (
                <div className="ship-box ship-stack--sm">
                  <h5 className="font-bold text-xs text-neutral-900 m-0">رفع الفاتورة بعد التعديل:</h5>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    onChange={(e) => setReplacementInvoiceFile(e.target.files?.[0] || null)}
                    className="ship-input"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    fullWidth
                    isLoading={isPending}
                    onClick={() => {
                      if (!invoiceDoc) return;
                      if (!replacementInvoiceFile) {
                        setFeedback({ type: "error", message: "يرجى اختيار ملف الفاتورة المحدث أولاً." });
                        return;
                      }
                      startTransition(async () => {
                        setFeedback(null);
                        const fd = new FormData();
                        fd.set("shipment_id", shipment.id);
                        fd.set("document_id", invoiceDoc.id);
                        fd.set("file", replacementInvoiceFile);
                        const res = await customerResubmitInvoiceAction(fd);
                        if (res.success) {
                          setFeedback({ type: "success", message: res.message || "تم رفع الفاتورة المحدثة بنجاح" });
                          setReplacementInvoiceFile(null);
                        } else {
                          setFeedback({ type: "error", message: res.error || "فشل رفع الفاتورة" });
                        }
                      });
                    }}
                    disabled={isPending || !replacementInvoiceFile}
                  >
                    <DynamicIcon name="Upload" size={15} />
                    <span>{isPending ? "جاري الرفع..." : "إرسال الفاتورة المعدلة للمراجعة"}</span>
                  </Button>
                </div>
              )}

              {/* Completed state */}
              {isCompleted && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
                  <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>تم اعتماد الفاتورة المبدئية واستيفاء كافة البنود الجمركية المطلوبة.</span>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 04: إصدار رقم ACID من نافذة
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "04_acid" && (
            <div className="space-y-4">
              {acid?.acid_number ? (
                <div className="p-5 rounded-2xl bg-neutral-950 text-white space-y-3 border border-neutral-800 shadow-md">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-accent uppercase tracking-wider">
                      الرقم التعريفي المسبق للشحنة (ACID)
                    </span>
                    {isValidAcidNumber(acid.acid_number) ? (
                      <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                        معتمد وصادر
                      </span>
                    ) : (
                      <span className="text-[10px] bg-rose-600 text-white px-2 py-0.5 rounded-full font-bold">
                        رقم غير صالح
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-center gap-3 py-3 bg-neutral-900 rounded-xl border border-neutral-800">
                    <span className="text-2xl font-mono font-black text-accent tracking-wider">
                      {acid.acid_number}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="btn--inverse"
                      onClick={handleCopyAcid}
                      title={copiedAcid ? "تم النسخ" : "نسخ رقم ACID"}
                      aria-label={copiedAcid ? "تم النسخ" : "نسخ رقم ACID"}
                    >
                      <DynamicIcon name={copiedAcid ? "Check" : "Copy"} size={15} />
                    </Button>
                  </div>
                  {acid.issued_at && (
                    <span className="text-[11px] text-neutral-400 block text-center">
                      تاريخ الإصدار: {formatDateAr(acid.issued_at)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-600 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-neutral-900">
                    <DynamicIcon name="Clock" className="w-4 h-4 text-neutral-400" />
                    جاري التنسيق واستخراج رقم ACID
                  </div>
                  <p className="text-neutral-500 leading-relaxed text-[11px]">
                    يقوم فريق OUT بإدراج بيانات الشحنة والفاتورة المعتمدة على منظومة نافذة الجمركية لاستخراج رقم القيد المسبق (ACID).
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 05: مراجعة مستندات الشحنة
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "05_documents" && (
            <div className="space-y-4">
              <p className="text-xs text-neutral-500">
                قائمة المستندات الأساسية الأربعة المطلوبة للشحن:
              </p>

              <div className="space-y-2.5">
                {finalDocs.map(({ type, label, doc }) => {
                  const isDocApproved = doc?.status === "approved";
                  const isRevisionReq = doc?.status === "revision_required";
                  const isUploaded = !!doc;

                  return (
                    <div
                      key={type}
                      className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <DynamicIcon
                            name={isDocApproved ? "CheckCircle" : "FileText"}
                            className={`w-4 h-4 ${isDocApproved ? "text-emerald-600" : "text-neutral-500"}`}
                          />
                          <span className="font-bold text-xs text-neutral-900">{label}</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            isDocApproved
                              ? "bg-emerald-100 text-emerald-800"
                              : isRevisionReq
                              ? "bg-rose-100 text-rose-800"
                              : isUploaded
                              ? "bg-blue-100 text-blue-800"
                              : "bg-neutral-200 text-neutral-700"
                          }`}
                        >
                          {isDocApproved
                            ? "معتمد"
                            : isRevisionReq
                            ? "مطلوب تعديل"
                            : isUploaded
                            ? "قيد التدقيق"
                            : "غير مرفوع"}
                        </span>
                      </div>

                      {doc && (
                        <div className="ship-row--between text-xs pt-1">
                          <span dir="ltr" className="ship-ltr text-neutral-500 truncate">{doc.file_name}</span>
                          {onPreviewDocument && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => onPreviewDocument(doc)}
                            >
                              <DynamicIcon name="Eye" size={14} />
                              <span>معاينة</span>
                            </Button>
                          )}
                        </div>
                      )}

                      {/* Upload / Re-upload input if not approved */}
                      {!isDocApproved && isCurrent && (
                        <div className="pt-2 border-t border-neutral-200 ship-stack--xs">
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) setSelectedDocFiles((prev) => ({ ...prev, [type]: f }));
                            }}
                            className="ship-input"
                          />
                          {selectedDocFiles[type] && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              fullWidth
                              isLoading={isPending && uploadingDocType === type}
                              onClick={() => {
                                const f = selectedDocFiles[type];
                                if (!f) return;
                                setUploadingDocType(type);
                                startTransition(async () => {
                                  setFeedback(null);
                                  const fd = new FormData();
                                  fd.set("shipment_id", shipment.id);
                                  fd.set("document_type", type);
                                  fd.set("file", f);
                                  const res = await customerUploadShipmentDocumentAction(fd);
                                  setUploadingDocType(null);
                                  if (res.success) {
                                    setFeedback({ type: "success", message: res.message || "تم رفع المستند بنجاح" });
                                    setSelectedDocFiles((prev) => {
                                      const next = { ...prev };
                                      delete next[type];
                                      return next;
                                    });
                                  } else {
                                    setFeedback({ type: "error", message: res.error || "فشل رفع المستند" });
                                  }
                                });
                              }}
                              disabled={isPending && uploadingDocType === type}
                            >
                              <DynamicIcon name="Upload" size={14} />
                              <span>{isPending && uploadingDocType === type ? "جاري الرفع..." : `تأكيد رفع ${label}`}</span>
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 06: إجراءات التخليص حسب نوع الشحنة
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "06_customs_procedures" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-700 text-xs space-y-2">
                <h5 className="font-bold text-xs text-neutral-900">طبيعة الإجراءات الجمركية</h5>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  تخضع الشحنة لمعاينات مصلحة الجمارك والجهات الرقابية المختصة بناءً على تصنيف البضائع المعتمد. يقوم فريق العمليات الميداني بإنهاء المعاينة الجمركية وسحب العينات إن لزم الأمر.
                </p>
              </div>

              {journey?.goods_category && (
                <div className="p-3 bg-neutral-100 rounded-lg text-xs flex items-center justify-between">
                  <span className="text-neutral-500">التصنيف المطبق:</span>
                  <span className="font-bold text-neutral-900">
                    {GOODS_CATEGORY_LABELS[journey.goods_category]}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              STAGE 07: استكمال إجراءات التخليص والإفراج
          ══════════════════════════════════════════════════════════════════════ */}
          {stage.key === "07_clearance_release" && (
            <div className="space-y-4">
              {isCompleted ? (
                <div className="p-5 rounded-2xl bg-emerald-950 text-white space-y-3 border border-emerald-800 shadow-lg">
                  <div className="flex items-center gap-2">
                    <DynamicIcon name="CheckCircle" className="w-5 h-5 text-emerald-400" />
                    <h5 className="font-bold text-sm text-emerald-300">تم الإفراج الجمركي بنجاح ✓</h5>
                  </div>
                  <p className="text-xs text-neutral-200 leading-relaxed">
                    تم سداد كافة الرسوم الجمركية والضرائب المقررة واستلام إذن الإفراج الجمركي النهائي. الشحنة جاهزة للاستلام والنقل.
                  </p>
                  {stage10Data?.release_permit_number && (
                    <div className="p-2.5 bg-emerald-900/60 rounded-xl border border-emerald-700/50 text-xs font-mono text-accent">
                      رقم إذن الإفراج النهائي: <strong>{stage10Data.release_permit_number}</strong>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-600 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-neutral-900">
                    <DynamicIcon name="Clock" className="w-4 h-4 text-neutral-400" />
                    جاري استكمال تسوية الرسوم وإذن الإفراج
                  </div>
                  <p className="text-neutral-500 leading-relaxed text-[11px]">
                    يتم حالياً احتساب ودفع الرسوم الجمركية والضرائب ومطابقة إذن التسليم تمهيداً لصدور إذن الإفراج النهائي للشحنة.
                  </p>
                </div>
              )}

              {/* Public Milestone Status for Customer */}
              <div className="space-y-2 pt-1">
                {financialSummary ? (
                  <>
                    <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-neutral-800 font-bold">
                        <DynamicIcon name="Receipt" className="w-4 h-4 text-amber-600" />
                        <span>إجمالي الرسوم الجمركية المقررة</span>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-neutral-900">
                        {financialSummary.assessed_customs_obligation.toLocaleString("ar-EG")} ج.م
                      </span>
                    </div>
                    <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                      <span className="text-neutral-700 font-bold">الرصيد المتبقي لشركة OUT</span>
                      <span className="text-[11px] font-mono font-bold text-neutral-900">
                        {financialSummary.outstanding_balance_to_out.toLocaleString("ar-EG")} ج.م
                      </span>
                    </div>
                    {financialSummary.is_financial_settlement_complete && (
                      <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 text-emerald-800 font-bold">
                          <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600" />
                          <span>حالة التسوية المالية</span>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700">
                          مسوية ومعتمدة بالكامل ✅
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {(stage9Settlement?.assessed_customs_amount ?? stage9Settlement?.duties_amount) && (
                      <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 text-neutral-800 font-bold">
                          <DynamicIcon name="Receipt" className="w-4 h-4 text-amber-600" />
                          <span>إجمالي الرسوم الجمركية المقررة</span>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-neutral-900">
                          {(stage9Settlement?.assessed_customs_amount ?? stage9Settlement?.duties_amount)?.toLocaleString("ar-EG")} ج.م
                        </span>
                      </div>
                    )}
                    {stage9Settlement?.settlement_status === "customer_paid_direct" && (
                      <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 text-emerald-800 font-bold">
                          <DynamicIcon name="CheckCircle" className="w-4 h-4 text-emerald-600" />
                          <span>حالة تسوية الرسوم الجمركية</span>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700">
                          مسددة مباشرة لمصلحة الجمارك ✅
                        </span>
                      </div>
                    )}
                  </>
                )}
                {stage10Data?.customs_released_at && (
                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-neutral-800 font-bold">
                      <DynamicIcon name="FileCheck" className="w-4 h-4 text-emerald-600" />
                      <span>إذن الإفراج الجمركي</span>
                    </div>
                    <span className="text-[11px] text-neutral-500 font-mono">
                      {formatDateAr(stage10Data.customs_released_at)}
                    </span>
                  </div>
                )}

                {stage10Data?.port_exit_at && (
                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-neutral-800 font-bold">
                      <DynamicIcon name="Truck" className="w-4 h-4 text-blue-600" />
                      <span>خروج الشحنة من الميناء</span>
                    </div>
                    <span className="text-[11px] text-neutral-500 font-mono">
                      {formatDateAr(stage10Data.port_exit_at)}
                    </span>
                  </div>
                )}

                {stage10Data?.delivered_at && (
                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-neutral-800 font-bold">
                      <DynamicIcon name="CheckCheck" className="w-4 h-4 text-emerald-600" />
                      <span>تسليم الشحنة للعميل</span>
                    </div>
                    <span className="text-[11px] text-neutral-500 font-mono">
                      {formatDateAr(stage10Data.delivered_at)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
      </div>
    </Modal>
  );
}
