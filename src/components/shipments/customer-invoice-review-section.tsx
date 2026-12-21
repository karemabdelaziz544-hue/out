"use client";

/**
 * Customer Preliminary Invoice Review Section (Step 6)
 *
 * Dedicated section for the customer to:
 *  - View review status of their preliminary invoice
 *  - See simple progress timeline
 *  - Preview the uploaded invoice (locked while in review)
 *  - If revision required: view admin's exact note and upload a replacement version
 *  - If approved: see official approval confirmation and locked state
 */

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal, StageSectionSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import { customerResubmitInvoiceAction } from "@/lib/shipments/invoice-review-actions";
import type { Shipment, DocumentItem } from "@/types";

interface CustomerInvoiceReviewSectionProps {
  shipment: Shipment;
  preliminaryInvoice: DocumentItem | null;
  isLoading?: boolean;
}

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

export function CustomerInvoiceReviewSection({
  shipment,
  preliminaryInvoice,
  isLoading = false,
}: CustomerInvoiceReviewSectionProps) {
  const router = useRouter();
  const toast = useToast();
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

  // Replace / Resubmit Modal State
  const [isResubmitModalOpen, setIsResubmitModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // DEF-03: Keep approved preliminary invoice accessible after shipment advances to ACID and later stages.
  const isPostReviewStage = [
    "acid_processing",
    "acid_issued",
    "awaiting_shipment_documents",
    "documents_completed",
    "ready_for_external_stage",
  ].includes(shipment.status);

  // Render this workflow card if the shipment is currently in review lifecycle OR has already passed it
  const isInReviewLifecycle =
    shipment.status === "awaiting_invoice_review" ||
    shipment.status === "invoice_revision_required" ||
    shipment.status === "invoice_approved" ||
    isPostReviewStage;

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  if (!isInReviewLifecycle) {
    return null;
  }

  const isRevisionRequired = shipment.status === "invoice_revision_required";
  const isPendingReview = shipment.status === "awaiting_invoice_review";
  const isApproved =
    shipment.status === "invoice_approved" ||
    isPostReviewStage ||
    (!isRevisionRequired && !isPendingReview && preliminaryInvoice?.status === "approved");

  // File Validation
  const handleValidateFile = (file: File): boolean => {
    setErrorMessage(null);
    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage("حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت).");
      return false;
    }

    const lower = file.name.toLowerCase();
    const hasValidExt = [".pdf", ".jpg", ".jpeg", ".png", ".webp"].some((ext) =>
      lower.endsWith(ext),
    );

    if (!hasValidExt) {
      const msg = "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP).";
      setErrorMessage(msg);
      toast.error(msg);
      return false;
    }

    return true;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && handleValidateFile(file)) {
      setSelectedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && handleValidateFile(file)) {
      setSelectedFile(file);
    }
  };

  // Handle Resubmit Submission
  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !preliminaryInvoice) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", preliminaryInvoice.id);
    formData.append("file", selectedFile);

    try {
      const res = await customerResubmitInvoiceAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر إعادة رفع الفاتورة.";
        setErrorMessage(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم إعادة رفع الفاتورة بنجاح.");
        setIsResubmitModalOpen(false);
        setSelectedFile(null);
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ أثناء رفع الفاتورة المحدثة.");
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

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
      {/* ─── 1. Shipment Simple Step Timeline ──────────────────────────────── */}
      <div
        style={{
          padding: "1.25rem",
          backgroundColor: "var(--color-surface-raised)",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
        }}
      >
        <span
          style={{
            fontSize: "var(--font-size-xs)",
            fontWeight: "var(--font-weight-semibold)",
            color: "var(--color-text-muted)",
            display: "block",
            marginBottom: "0.875rem",
          }}
        >
          مراحل معالجة الطلب
        </span>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          {/* Step 1: Created */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "50%",
                backgroundColor: "var(--color-success)",
                color: "var(--color-text-inverse)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
              }}
            >
              ✓
            </div>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-medium)",
                color: "var(--color-text-primary)",
              }}
            >
              تم إنشاء طلب التخليص
            </span>
          </div>

          <div
            style={{
              flex: 1,
              height: "2px",
              backgroundColor: "var(--color-success)",
              minWidth: "20px",
            }}
          />

          {/* Step 2: Pricing Approved */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "50%",
                backgroundColor: "var(--color-success)",
                color: "var(--color-text-inverse)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
              }}
            >
              ✓
            </div>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-medium)",
                color: "var(--color-text-primary)",
              }}
            >
              تمت الموافقة على التسعير
            </span>
          </div>

          <div
            style={{
              flex: 1,
              height: "2px",
              backgroundColor: isApproved ? "var(--color-success)" : "var(--color-border-strong)",
              minWidth: "20px",
            }}
          />

          {/* Step 3: Preliminary Invoice Review */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "50%",
                backgroundColor: isApproved
                  ? "var(--color-success)"
                  : isRevisionRequired
                  ? "var(--color-danger)"
                  : "var(--color-warning)",
                color: "var(--color-text-inverse)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
                fontWeight: "bold",
              }}
            >
              {isApproved ? "✓" : isRevisionRequired ? "!" : "●"}
            </div>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
                color: isApproved
                  ? "var(--color-success)"
                  : isRevisionRequired
                  ? "var(--color-danger)"
                  : "var(--color-warning)",
              }}
            >
              {isApproved
                ? "تم اعتماد الفاتورة المبدئية"
                : isRevisionRequired
                ? "مطلوب تعديل الفاتورة"
                : "مراجعة الفاتورة المبدئية"}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              height: "2px",
              backgroundColor: "var(--color-border-strong)",
              minWidth: "20px",
            }}
          />

          {/* Step 4: Next Stage */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "50%",
                backgroundColor: "var(--color-surface-subtle)",
                color: "var(--color-text-secondary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
              }}
            >
              ●
            </div>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              الخطوة التالية (ACID)
            </span>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {errorMessage && (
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
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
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
          <span>{successMessage}</span>
        </div>
      )}

      {/* ─── 2. State-Specific Views ────────────────────────────────────────── */}

      {/* STATE A: Awaiting Invoice Review (Pending) */}
      {isPendingReview && (
        <div
          style={{
            border: "1px solid var(--color-warning-border)",
            backgroundColor: "var(--color-warning-bg)",
            borderRadius: "var(--radius-md)",
            padding: "1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              borderBottom: "1px solid var(--color-warning-border)",
              paddingBottom: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-warning-border)",
                  color: "var(--color-warning)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <DynamicIcon name="Clock" size={22} />
              </div>
              <div>
                <h3
                  style={{
                    fontSize: "var(--font-size-base)",
                    fontWeight: "var(--font-weight-bold)",
                    margin: 0,
                    color: "var(--color-text-primary)",
                  }}
                >
                  الفاتورة المبدئية — قيد المراجعة
                </h3>
                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-secondary)",
                    margin: "0.25rem 0 0",
                  }}
                >
                  يقوم فريق العمل بمراجعة الفاتورة المبدئية المرفوعة للتحقق من كافة البنود الجمركية.
                </p>
              </div>
            </div>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.35rem 0.75rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-warning-border)",
                color: "var(--color-warning)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="Clock" size={13} />
              قيد المراجعة
            </span>
          </div>

          {/* Preliminary Invoice File Card */}
          {preliminaryInvoice && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "1rem",
                padding: "1rem",
                backgroundColor: "var(--color-surface)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <DynamicIcon name="FileText" size={24} style={{ color: "var(--color-warning)" }} />
                <div>
                  <strong
                    dir="ltr"
                    className="ship-ltr"
                    style={{
                      fontSize: "var(--font-size-sm)",
                      color: "var(--color-text-primary)",
                      display: "block",
                    }}
                  >
                    {preliminaryInvoice.file_name}
                  </strong>
                  <span
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {formatFileSize(preliminaryInvoice.file_size)} • تاريخ الرفع:{" "}
                    {formatDateAr(preliminaryInvoice.created_at)}
                  </span>
                </div>
              </div>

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
                  >
                    <DynamicIcon name="Download" size={14} />
                    <span>تحميل</span>
                  </a>
                )}
              </div>
            </div>
          )}

          <div
            style={{
              padding: "0.75rem",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-warning-border)",
              borderRadius: "var(--radius-sm)",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <DynamicIcon name="Info" size={16} />
            <span>
              لا يمكن استبدال أو تعديل الفاتورة أثناء المراجعة. في حال وجود أي ملاحظات سيتم طلب تعديلها من خلال هذا القسم.
            </span>
          </div>
        </div>
      )}

      {/* STATE B: Revision Required */}
      {isRevisionRequired && (
        <div
          style={{
            border: "1px solid var(--color-danger-border)",
            backgroundColor: "var(--color-danger-bg)",
            borderRadius: "var(--radius-md)",
            padding: "1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              borderBottom: "1px solid var(--color-danger-border)",
              paddingBottom: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-danger-border)",
                  color: "var(--color-danger)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <DynamicIcon name="AlertTriangle" size={22} />
              </div>
              <div>
                <h3
                  style={{
                    fontSize: "var(--font-size-base)",
                    fontWeight: "var(--font-weight-bold)",
                    margin: 0,
                    color: "var(--color-danger)",
                  }}
                >
                  مطلوب تعديل الفاتورة ⚠️
                </h3>
                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-secondary)",
                    margin: "0.25rem 0 0",
                  }}
                >
                  طلب فريق OUT مراجعة وتعديل الفاتورة المبدئية قبل المتابعة في الإجراءات الجمركية.
                </p>
              </div>
            </div>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.35rem 0.75rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-danger-border)",
                color: "var(--color-danger)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="AlertTriangle" size={13} />
              مطلوب تعديل
            </span>
          </div>

          {/* Admin Review Note Callout */}
          <div
            style={{
              padding: "1.25rem",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-danger-border)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <span
              style={{
                display: "block",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
                color: "var(--color-danger)",
                marginBottom: "0.375rem",
              }}
            >
              ملاحظة فريق OUT:
            </span>
            <p
              style={{
                margin: 0,
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
                lineHeight: "1.6",
                fontWeight: "var(--font-weight-medium)",
              }}
            >
              {preliminaryInvoice?.review_note ||
                "برجاء مراجعة بيانات الفاتورة المبدئية وتعديلها وإعادة رفع النسخة المحدثة."}
            </p>
          </div>

          {/* Current File Info + Replace Button */}
          {preliminaryInvoice && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "1rem",
                padding: "1rem",
                backgroundColor: "var(--color-surface)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <DynamicIcon name="FileText" size={24} style={{ color: "var(--color-danger)" }} />
                <div>
                  <strong
                    style={{
                      fontSize: "var(--font-size-sm)",
                      color: "var(--color-text-primary)",
                      display: "block",
                    }}
                  >
                    <span dir="ltr" className="ship-ltr">
                      {preliminaryInvoice.file_name}
                    </span>{" "}
                    (النسخة الحالية)
                  </strong>
                  <span
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {formatFileSize(preliminaryInvoice.file_size)}
                  </span>
                </div>
              </div>

              <div className="ship-row--tight">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewDoc(preliminaryInvoice)}
                >
                  <DynamicIcon name="Eye" size={14} />
                  <span>معاينة الحالية</span>
                </Button>

                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    setErrorMessage(null);
                    setSelectedFile(null);
                    setIsResubmitModalOpen(true);
                  }}
                >
                  <DynamicIcon name="Upload" size={15} />
                  <span>استبدال الفاتورة</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STATE C: Approved */}
      {isApproved && (
        <div
          style={{
            border: "1px solid var(--color-success-border)",
            backgroundColor: "var(--color-success-bg)",
            borderRadius: "var(--radius-md)",
            padding: "1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              borderBottom: "1px solid var(--color-success-border)",
              paddingBottom: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-success-border)",
                  color: "var(--color-success)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <DynamicIcon name="CheckCircle" size={24} />
              </div>
              <div>
                <h3
                  style={{
                    fontSize: "var(--font-size-base)",
                    fontWeight: "var(--font-weight-bold)",
                    margin: 0,
                    color: "var(--color-success)",
                  }}
                >
                  تم اعتماد الفاتورة المبدئية ✅
                </h3>
                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-secondary)",
                    margin: "0.25rem 0 0",
                  }}
                >
                  تم التحقق من الفاتورة المبدئية واعتمادها بنجاح من قِبل فريق OUT.
                </p>
              </div>
            </div>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.375rem",
                padding: "0.35rem 0.875rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-success-border)",
                color: "var(--color-success)",
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
              }}
            >
              <DynamicIcon name="CheckCircle" size={13} />
              معتمدة
            </span>
          </div>

          {/* Preliminary Invoice File Card */}
          {preliminaryInvoice && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "1rem",
                padding: "1rem",
                backgroundColor: "var(--color-surface)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <DynamicIcon name="FileCheck" size={24} style={{ color: "var(--color-success)" }} />
                <div>
                  <strong
                    dir="ltr"
                    className="ship-ltr"
                    style={{
                      fontSize: "var(--font-size-sm)",
                      color: "var(--color-text-primary)",
                      display: "block",
                    }}
                  >
                    {preliminaryInvoice.file_name}
                  </strong>
                  <span
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {formatFileSize(preliminaryInvoice.file_size)}
                    {preliminaryInvoice.approved_at && (
                      <> • تاريخ الاعتماد: {formatDateAr(preliminaryInvoice.approved_at)}</>
                    )}
                  </span>
                </div>
              </div>

              <div className="ship-row--tight">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewDoc(preliminaryInvoice)}
                >
                  <DynamicIcon name="Eye" size={14} />
                  <span>معاينة الفاتورة المعتمدة</span>
                </Button>

                {preliminaryInvoice.file_url && (
                  <a
                    href={preliminaryInvoice.file_url}
                    download={preliminaryInvoice.file_name || "preliminary_invoice"}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--ghost btn--sm"
                  >
                    <DynamicIcon name="Download" size={14} />
                    <span>تحميل</span>
                  </a>
                )}
              </div>
            </div>
          )}

          <div
            style={{
              padding: "0.875rem",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-success-border)",
              borderRadius: "var(--radius-sm)",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-success)",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <DynamicIcon name="Check" size={16} />
            <span>
              الفاتورة معتمدة الآن ولا يمكن تعديلها. سيتم استكمال الإجراءات الجمركية التالية قريباً.
            </span>
          </div>
        </div>
      )}

      {/* ─── 3. Resubmit / Replacement Modal ─────────────────────────────────── */}
      <Modal
        isOpen={isResubmitModalOpen}
        onClose={() => {
          if (!isSubmitting) setIsResubmitModalOpen(false);
        }}
        size="md"
        headerVariant="light"
        preventClose={isSubmitting}
        badge={<DynamicIcon name="RefreshCw" size={18} />}
        title="استبدال الفاتورة المبدئية"
      >
        <form noValidate onSubmit={handleResubmit} className="ship-stack ship-stack--md">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={
              isDragging || selectedFile
                ? "ship-card ship-card--accent items-center text-center cursor-pointer"
                : "ship-card ship-card--subtle items-center text-center cursor-pointer"
            }
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className={selectedFile ? "ship-icon-box ship-icon-box--lg ship-icon-box--dark" : "ship-icon-box ship-icon-box--lg ship-icon-box--accent"}>
              <DynamicIcon name={selectedFile ? "Check" : "UploadCloud"} size={22} />
            </div>

            <div className="ship-stack ship-stack--xs">
              <strong>
                {selectedFile ? (
                  <span dir="ltr" className="ship-ltr">
                    {selectedFile.name}
                  </span>
                ) : (
                  "اضغط لاختيار النسخة المحدثة من الفاتورة أو اسحب الملف هنا"
                )}
              </strong>
              <span className="ship-muted">
                {selectedFile
                  ? formatFileSize(selectedFile.size)
                  : "الصيغ المدعومة: PDF أو صور (JPG, PNG, WebP) بحد أقصى 20 ميجابايت"}
              </span>
            </div>
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setIsResubmitModalOpen(false)}
              disabled={isSubmitting}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={!selectedFile}
              isLoading={isSubmitting}
            >
              <DynamicIcon name="Upload" size={15} />
              <span>{isSubmitting ? "جاري الرفع..." : "تأكيد وإرسال للمراجعة"}</span>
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
        />
      )}
    </div>
  );
}
