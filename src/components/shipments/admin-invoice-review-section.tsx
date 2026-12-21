"use client";

/**
 * Admin Preliminary Invoice Review Section (Step 6)
 *
 * Dedicated review card for staff to inspect the customer's preliminary invoice,
 * approve it, or request revision with a mandatory note.
 *
 * Adheres strictly to OUT design guidelines (RTL, yellow/dark palette, micro-animations).
 */

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal, StageSectionSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr, formatCurrency } from "@/lib/utils";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import {
  adminApproveInvoiceAction,
  adminRequestInvoiceRevisionAction,
} from "@/lib/shipments/invoice-review-actions";
import type {
  Shipment,
  DocumentItem,
  ShipmentPricing,
  ShipmentInvoiceReview,
} from "@/types";

interface AdminInvoiceReviewSectionProps {
  shipment: Shipment;
  preliminaryInvoice: DocumentItem | null;
  pricing?: ShipmentPricing | null;
  invoiceReviews?: ShipmentInvoiceReview[];
  isLoading?: boolean;
}

export function AdminInvoiceReviewSection({
  shipment,
  preliminaryInvoice,
  pricing = null,
  invoiceReviews = [],
  isLoading = false,
}: AdminInvoiceReviewSectionProps) {
  const router = useRouter();
  const toast = useToast();
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

  // Revision Modal State
  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Format bytes
  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const isReviewStage =
    shipment.status === "awaiting_invoice_review" ||
    shipment.status === "invoice_revision_required" ||
    shipment.status === "invoice_approved";

  // Check if invoice has resubmitted history
  const hasResubmittedVersion = invoiceReviews.some(
    (rev) => rev.action === "resubmitted",
  );

  // Handle Approve
  const handleApprove = async () => {
    if (!preliminaryInvoice) return;

    if (!confirm("هل أنت متأكد من اعتماد الفاتورة المبدئية لهذه الشحنة؟")) {
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", preliminaryInvoice.id);

    try {
      const res = await adminApproveInvoiceAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر اعتماد الفاتورة.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم اعتماد الفاتورة المبدئية بنجاح.");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء معالجة الطلب.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Revision Submission
  const handleRevisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preliminaryInvoice) return;

    const trimmed = revisionNote.trim();
    if (!trimmed) {
      const msg = "يرجى كتابة سبب طلب التعديل للعميل بالتفصيل.";
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", preliminaryInvoice.id);
    formData.append("note", trimmed);

    try {
      const res = await adminRequestInvoiceRevisionAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر إرسال طلب التعديل.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم إرسال طلب التعديل بنجاح.");
        setIsRevisionModalOpen(false);
        setRevisionNote("");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء إرسال طلب التعديل.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pricing display
  const agreedPrice =
    pricing?.final_price !== null && pricing?.final_price !== undefined
      ? pricing.final_price
      : pricing?.estimated_min_price;

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  return (
    <div
      className="card"
      style={{
        padding: "1.75rem",
        border: "1px solid var(--color-border)",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "1rem",
          borderBottom: "1px solid var(--color-border)",
          paddingBottom: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "var(--radius-md)",
              backgroundColor:
                shipment.status === "invoice_approved"
                  ? "var(--color-success-bg)"
                  : shipment.status === "invoice_revision_required"
                  ? "var(--color-danger-bg)"
                  : "var(--color-accent-subtle)",
              color:
                shipment.status === "invoice_approved"
                  ? "var(--color-success)"
                  : shipment.status === "invoice_revision_required"
                  ? "var(--color-danger)"
                  : "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DynamicIcon
              name={
                shipment.status === "invoice_approved"
                  ? "CheckCircle"
                  : shipment.status === "invoice_revision_required"
                  ? "AlertTriangle"
                  : "FileText"
              }
              size={22}
            />
          </div>
          <div>
            <h2
              style={{
                fontSize: "var(--font-size-xl)",
                fontWeight: "var(--font-weight-bold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              مراجعة الفاتورة المبدئية (Preliminary Invoice Review)
            </h2>
            <p
              style={{
                margin: "0.25rem 0 0 0",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              مراجعة الفاتورة المرفوعة والتحقق من مطابقتها للتسعير والبيانات الجمركية
            </p>
          </div>
        </div>

        {/* Status Pill */}
        <div>
          {shipment.status === "invoice_approved" ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.375rem 0.875rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-success-bg)",
                color: "var(--color-success)",
                border: "1px solid var(--color-success-border)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="CheckCircle" size={14} />
              تم اعتماد الفاتورة ✅
            </span>
          ) : shipment.status === "invoice_revision_required" ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.375rem 0.875rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-danger-bg)",
                color: "var(--color-danger)",
                border: "1px solid var(--color-danger-border)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="AlertTriangle" size={14} />
              مطلوب تعديل من العميل ⚠️
            </span>
          ) : (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.375rem 0.875rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-warning-bg)",
                color: "var(--color-warning)",
                border: "1px solid var(--color-warning-border)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="Clock" size={14} />
              {hasResubmittedVersion
                ? "نسخة جديدة — قيد المراجعة"
                : "قيد المراجعة"}
            </span>
          )}
        </div>
      </div>

      {/* Notifications */}
      {actionError && (
        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-danger-bg)",
            border: "1px solid var(--color-danger-border)",
            borderRadius: "var(--radius-md)",
            color: "var(--color-danger)",
            fontSize: "var(--font-size-sm)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <DynamicIcon name="AlertCircle" size={18} />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-success-bg)",
            border: "1px solid var(--color-success-border)",
            borderRadius: "var(--radius-md)",
            color: "var(--color-success)",
            fontSize: "var(--font-size-sm)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <DynamicIcon name="CheckCircle" size={18} />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Summary Row: Associated Shipment Data & Agreed Pricing */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          backgroundColor: "var(--color-surface-raised)",
          padding: "1rem 1.25rem",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
        }}
      >
        <div>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-muted)",
              display: "block",
            }}
          >
            رقم الشحنة المرجعي
          </span>
          <strong
            dir="ltr"
            className="ship-ltr"
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-primary)",
            }}
          >
            {shipment.reference_number}
          </strong>
        </div>

        <div>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-muted)",
              display: "block",
            }}
          >
            وصف البضاعة
          </span>
          <span
            style={{
              fontSize: "var(--font-size-sm)",
              fontWeight: "var(--font-weight-medium)",
              color: "var(--color-text-primary)",
            }}
          >
            {shipment.goods_description || "—"}
          </span>
        </div>

        <div>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-muted)",
              display: "block",
            }}
          >
            السعر المتفق عليه
          </span>
          <strong
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-success)",
            }}
          >
            {agreedPrice !== undefined && agreedPrice !== null
              ? `${formatCurrency(agreedPrice)} ${pricing?.currency || "EGP"}`
              : "غير محدد"}
          </strong>
        </div>

        <div>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-muted)",
              display: "block",
            }}
          >
            ميناء الوصول / المنشأ
          </span>
          <span
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-secondary)",
            }}
          >
            {shipment.port_of_arrival || "—"} / {shipment.country_of_origin || "—"}
          </span>
        </div>
      </div>

      {/* Preliminary Invoice Card */}
      {!preliminaryInvoice ? (
        <div
          style={{
            padding: "2.5rem 1.5rem",
            textAlign: "center",
            backgroundColor: "var(--color-surface-raised)",
            borderRadius: "var(--radius-md)",
            border: "1px dashed var(--color-border)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.5rem",
          }}
        >
          <DynamicIcon name="FileWarning" size={32} />
          <p
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-secondary)",
              margin: 0,
            }}
          >
            لم يقم العميل برفع الفاتورة المبدئية لهذه الشحنة حتى الآن.
          </p>
        </div>
      ) : (
        <div
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem",
            backgroundColor: "var(--color-surface)",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          {/* File Metadata & Actions */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
              <div
                style={{
                  width: "48px",
                  height: "48px",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: "var(--color-accent-subtle)",
                  color: "var(--color-warning)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <DynamicIcon name="FileText" size={24} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <h3
                    style={{
                      fontSize: "var(--font-size-base)",
                      fontWeight: "var(--font-weight-bold)",
                      margin: 0,
                      color: "var(--color-text-primary)",
                    }}
                  >
                    {preliminaryInvoice.file_name ? (
                      <span dir="ltr" className="ship-ltr">
                        {preliminaryInvoice.file_name}
                      </span>
                    ) : (
                      "الفاتورة المبدئية"
                    )}
                  </h3>
                  {hasResubmittedVersion && preliminaryInvoice.status === "pending" && (
                    <span
                      style={{
                        fontSize: "11px",
                        padding: "0.15rem 0.5rem",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--color-info-bg)",
                        color: "var(--color-info)",
                        fontWeight: "var(--font-weight-bold)",
                      }}
                    >
                      نسخة محدثة
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                    marginTop: "0.25rem",
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                    flexWrap: "wrap",
                  }}
                >
                  <span>النوع: {preliminaryInvoice.file_type || "PDF / صورة"}</span>
                  <span>•</span>
                  <span>الحجم: {formatFileSize(preliminaryInvoice.file_size)}</span>
                  <span>•</span>
                  <span>
                    تاريخ الرفع: {formatDateAr(preliminaryInvoice.created_at)}
                  </span>
                </div>
              </div>
            </div>

            {/* Preview & Download */}
            <div className="ship-row--tight">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setPreviewDoc(preliminaryInvoice)}
              >
                <DynamicIcon name="Eye" size={14} />
                <span>معاينة الفاتورة</span>
              </Button>

              {preliminaryInvoice.file_url && (
                <a
                  href={preliminaryInvoice.file_url}
                  download={preliminaryInvoice.file_name || "preliminary_invoice"}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn--ghost btn--sm"
                  title="تحميل الملف"
                >
                  <DynamicIcon name="Download" size={14} />
                  <span>تحميل</span>
                </a>
              )}
            </div>
          </div>

          {/* Revision Note Banner if Revision Required */}
          {preliminaryInvoice.status === "revision_required" && (
            <div
              style={{
                backgroundColor: "var(--color-danger-bg)",
                border: "1px solid var(--color-danger-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  marginBottom: "0.375rem",
                  color: "var(--color-danger)",
                  fontWeight: "var(--font-weight-bold)",
                  fontSize: "var(--font-size-xs)",
                }}
              >
                <DynamicIcon name="AlertTriangle" size={16} />
                <span>ملاحظة طلب التعديل المرسلة للعميل:</span>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "var(--font-size-sm)",
                  color: "var(--color-text-primary)",
                  lineHeight: "1.6",
                }}
              >
                {preliminaryInvoice.review_note || "يرجى تعديل الفاتورة وإعادة رفعها."}
              </p>
              {preliminaryInvoice.reviewed_at && (
                <span
                  style={{
                    display: "block",
                    marginTop: "0.5rem",
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                  }}
                >
                  تاريخ طلب التعديل: {formatDateAr(preliminaryInvoice.reviewed_at)}
                </span>
              )}
            </div>
          )}

          {/* Approved Info Banner */}
          {preliminaryInvoice.status === "approved" && (
            <div
              style={{
                backgroundColor: "var(--color-success-bg)",
                border: "1px solid var(--color-success-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "0.75rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <DynamicIcon name="CheckCircle" size={18} style={{ color: "var(--color-success)" }} />
                <span
                  style={{
                    fontSize: "var(--font-size-sm)",
                    color: "var(--color-success)",
                    fontWeight: "var(--font-weight-semibold)",
                  }}
                >
                  تم اعتماد هذه الفاتورة رسمياً من قبل الإدارة.
                </span>
              </div>
              {preliminaryInvoice.approved_at && (
                <span
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-secondary)",
                  }}
                >
                  تاريخ الاعتماد: {formatDateAr(preliminaryInvoice.approved_at)}
                </span>
              )}
            </div>
          )}

          {/* Action Buttons for Admin (Approve / Request Revision) */}
          {isReviewStage && preliminaryInvoice.status !== "approved" && (
            <div className="ship-row--end ship-row--sm pt-3 border-t border-neutral-200">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setActionError(null);
                  setIsRevisionModalOpen(true);
                }}
                disabled={isSubmitting}
              >
                <DynamicIcon name="Edit" size={15} />
                <span>
                  {preliminaryInvoice.status === "revision_required"
                    ? "تحديث طلب التعديل"
                    : "طلب تعديل الفاتورة"}
                </span>
              </Button>

              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleApprove}
                isLoading={isSubmitting}
                disabled={isSubmitting}
              >
                <DynamicIcon name="CheckCircle" size={16} />
                <span>{isSubmitting ? "جاري الاعتماد..." : "اعتماد الفاتورة"}</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Review History Audit Trail */}
      {invoiceReviews.length > 0 && (
        <div style={{ marginTop: "0.5rem" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              marginBottom: "0.75rem",
            }}
          >
            <DynamicIcon name="Clock" size={16} />
            <h4
              style={{
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-bold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              سجل مراجعات الفاتورة (Review History)
            </h4>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.625rem",
              backgroundColor: "var(--color-surface-raised)",
              borderRadius: "var(--radius-md)",
              padding: "1rem",
              border: "1px solid var(--color-border)",
            }}
          >
            {invoiceReviews.map((item) => {
              const isApprove = item.action === "approved";
              const isRevision = item.action === "revision_requested";

              return (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "0.75rem",
                    padding: "0.75rem",
                    backgroundColor: "var(--color-surface)",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <div
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "50%",
                      backgroundColor: isApprove
                        ? "var(--color-success-bg)"
                        : isRevision
                        ? "var(--color-danger-bg)"
                        : "var(--color-info-bg)",
                      color: isApprove
                        ? "var(--color-success)"
                        : isRevision
                        ? "var(--color-danger)"
                        : "var(--color-info)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      marginTop: "2px",
                    }}
                  >
                    <DynamicIcon
                      name={
                        isApprove
                          ? "Check"
                          : isRevision
                          ? "AlertTriangle"
                          : "Upload"
                      }
                      size={14}
                    />
                  </div>

                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "0.5rem",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: "var(--font-size-xs)",
                          color: isApprove
                            ? "var(--color-success)"
                            : isRevision
                            ? "var(--color-danger)"
                            : "var(--color-info)",
                        }}
                      >
                        {isApprove
                          ? "اعتماد الفاتورة المبدئية"
                          : isRevision
                          ? "طلب تعديل الفاتورة من العميل"
                          : "إعادة رفع نسخة محدثة من العميل"}
                      </strong>
                      <span
                        style={{
                          fontSize: "11px",
                          color: "var(--color-text-muted)",
                        }}
                      >
                        {formatDateAr(item.performed_at)}
                      </span>
                    </div>

                    {item.note && (
                      <p
                        style={{
                          margin: "0.375rem 0 0 0",
                          fontSize: "var(--font-size-xs)",
                          color: "var(--color-text-secondary)",
                          backgroundColor: "var(--color-surface-raised)",
                          padding: "0.5rem",
                          borderRadius: "var(--radius-sm)",
                          borderLeft: "2px solid var(--color-danger)",
                        }}
                      >
                        {item.note}
                      </p>
                    )}

                    {item.performed_by_name && (
                      <span
                        style={{
                          fontSize: "11px",
                          color: "var(--color-text-muted)",
                          display: "block",
                          marginTop: "0.25rem",
                        }}
                      >
                        بواسطة: {item.performed_by_name}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Revision Request Modal */}
      <Modal
        isOpen={isRevisionModalOpen}
        onClose={() => {
          if (!isSubmitting) setIsRevisionModalOpen(false);
        }}
        size="md"
        headerVariant="light"
        preventClose={isSubmitting}
        badge={<DynamicIcon name="AlertTriangle" size={18} />}
        title="سبب طلب التعديل"
      >
        <form noValidate onSubmit={handleRevisionSubmit} className="ship-stack ship-stack--md">
          <div className="ship-field">
            <label htmlFor="revision-note-textarea" className="ship-label">
              الملاحظات والتعديلات المطلوبة من العميل *
            </label>
            <textarea
              id="revision-note-textarea"
              rows={4}
              required
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="اكتب للعميل المطلوب تعديله في الفاتورة..."
              className="ship-textarea"
            />
            <span className="ship-muted">
              مثال: برجاء تعديل وصف الأصناف في الفاتورة وإعادة رفع النسخة المحدثة.
            </span>
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setIsRevisionModalOpen(false)}
              disabled={isSubmitting}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={!revisionNote.trim()}
              isLoading={isSubmitting}
            >
              <DynamicIcon name="Send" size={15} />
              <span>{isSubmitting ? "جاري الإرسال..." : "إرسال طلب التعديل"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      {previewDoc && (
        <DocumentPreviewModal
          document={previewDoc}
          isOpen={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          showCustomerLink
        />
      )}
    </div>
  );
}
