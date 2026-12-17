"use client";

/**
 * Admin Final Shipment Documents Section (Step 8)
 *
 * Dedicated back-office review card for staff to inspect and review the 4 final shipment documents:
 *  1. Commercial Invoice — الفاتورة التجارية
 *  2. Packing List — قائمة التعبئة
 *  3. Bill of Lading — بوليصة الشحن
 *  4. Certificate of Origin — شهادة المنشأ
 *
 * Actions:
 *  - Preview document (PDF & Images)
 *  - Approve document
 *  - Request revision with mandatory note via modal
 *  - Overview metrics (مطلوبة، مرفوعة، معتمدة، قيد المراجعة، يحتاج تعديل)
 *  - Full audit trail review history timeline
 */

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal, StageSectionSkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import {
  adminApproveShipmentDocumentAction,
  adminRequestShipmentDocumentRevisionAction,
  adminUploadShipmentDocumentAction,
} from "@/lib/shipments/document-actions";
import {
  FINAL_SHIPMENT_DOCUMENT_TYPES,
  FINAL_DOCUMENT_TYPE_LABELS,
  matchFinalDocumentType,
  SHIPMENT_DOCUMENT_ACTION_LABELS,
  type FinalShipmentDocumentType,
  type DocumentItem,
  type Shipment,
  type ShipmentDocumentReviewItem,
} from "@/types";

interface AdminFinalDocumentsSectionProps {
  shipment: Shipment;
  documents: DocumentItem[];
  documentReviews?: ShipmentDocumentReviewItem[];
  isLoading?: boolean;
}

export function AdminFinalDocumentsSection({
  shipment,
  documents,
  documentReviews = [],
  isLoading = false,
}: AdminFinalDocumentsSectionProps) {
  const router = useRouter();

  // Preview Modal
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

  // Revision Modal State
  const [revisionDoc, setRevisionDoc] = useState<DocumentItem | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);

  // Approve Loading State
  const [approvingDocId, setApprovingDocId] = useState<string | null>(null);

  // Admin Upload / Replace On Behalf Modal State
  const [activeUploadType, setActiveUploadType] =
    useState<FinalShipmentDocumentType | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Feedback State
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Map latest upload/resubmit review per document to detect staff on-behalf uploads
  const latestUploadReviewByDocId = new Map<string, ShipmentDocumentReviewItem>();
  for (const item of documentReviews) {
    if (item.action === "uploaded" || item.action === "resubmitted") {
      const prev = latestUploadReviewByDocId.get(item.document_id);
      if (
        !prev ||
        new Date(item.performed_at).getTime() >=
          new Date(prev.performed_at).getTime()
      ) {
        latestUploadReviewByDocId.set(item.document_id, item);
      }
    }
  }

  // Map documents by normalized type
  const docMap = new Map<FinalShipmentDocumentType, DocumentItem>();
  for (const doc of documents) {
    const matched = matchFinalDocumentType(doc.document_type);
    if (matched) {
      docMap.set(matched, doc);
    }
  }

  // Calculate metrics
  let approvedCount = 0;
  let pendingCount = 0;
  let revisionCount = 0;

  for (const type of FINAL_SHIPMENT_DOCUMENT_TYPES) {
    const doc = docMap.get(type);
    if (doc) {
      if (doc.status === "approved") approvedCount++;
      else if (doc.status === "revision_required") revisionCount++;
      else pendingCount++;
    }
  }

  const uploadedCount = docMap.size;
  const isAllApproved = approvedCount >= 4;

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleValidateUploadFile = (file: File): boolean => {
    setUploadError(null);
    if (file.size > 20 * 1024 * 1024) {
      setUploadError("حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت).");
      return false;
    }

    const lower = file.name.toLowerCase();
    const hasValidExt = [".pdf", ".jpg", ".jpeg", ".png", ".webp"].some((ext) =>
      lower.endsWith(ext),
    );
    if (!hasValidExt) {
      setUploadError(
        "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP).",
      );
      return false;
    }

    return true;
  };

  const openUploadModal = (type: FinalShipmentDocumentType) => {
    setActiveUploadType(type);
    setSelectedFile(null);
    setUploadError(null);
    setUploadSuccess(null);
  };

  const closeUploadModal = () => {
    setActiveUploadType(null);
    setSelectedFile(null);
    setUploadError(null);
    setUploadSuccess(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !activeUploadType) return;

    setIsUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_type", activeUploadType);
    formData.append("file", selectedFile);

    try {
      const res = await adminUploadShipmentDocumentAction(formData);
      if (!res.success) {
        setUploadError(res.error || "تعذر رفع المستند.");
      } else {
        setUploadSuccess(
          res.message || "تم رفع المستند نيابة عن العميل بنجاح.",
        );
        setTimeout(() => {
          closeUploadModal();
          router.refresh();
        }, 1200);
      }
    } catch {
      setUploadError("حدث خطأ غير متوقع أثناء معالجة الملف.");
    } finally {
      setIsUploading(false);
    }
  };

  // Handle Approve
  const handleApprove = async (doc: DocumentItem) => {
    if (!confirm(`هل أنت متأكد من اعتماد ${doc.title}؟`)) {
      return;
    }

    setApprovingDocId(doc.id);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", doc.id);

    try {
      const res = await adminApproveShipmentDocumentAction(formData);
      if (!res.success) {
        setActionError(res.error || "تعذر اعتماد المستند.");
      } else {
        setActionSuccess(res.message || "تم اعتماد المستند بنجاح.");
        router.refresh();
      }
    } catch {
      setActionError("حدث خطأ غير متوقع أثناء اعتماد المستند.");
    } finally {
      setApprovingDocId(null);
    }
  };

  // Open Revision Modal
  const openRevisionModal = (doc: DocumentItem) => {
    setRevisionDoc(doc);
    setRevisionNote(doc.review_note || "");
    setActionError(null);
    setActionSuccess(null);
  };

  // Handle Revision Submission
  const handleRevisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionDoc) return;

    const cleanNote = revisionNote.trim();
    if (!cleanNote) {
      setActionError("يرجى كتابة سبب طلب التعديل بوضوح.");
      return;
    }

    setIsSubmittingRevision(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", revisionDoc.id);
    formData.append("note", cleanNote);

    try {
      const res = await adminRequestShipmentDocumentRevisionAction(formData);
      if (!res.success) {
        setActionError(res.error || "تعذر إرسال طلب التعديل.");
      } else {
        setActionSuccess(res.message || "تم إرسال طلب التعديل بنجاح.");
        setRevisionDoc(null);
        setRevisionNote("");
        router.refresh();
      }
    } catch {
      setActionError("حدث خطأ غير متوقع أثناء معالجة طلب التعديل.");
    } finally {
      setIsSubmittingRevision(false);
    }
  };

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
              width: "44px",
              height: "44px",
              borderRadius: "var(--radius-md)",
              backgroundColor: isAllApproved
                ? "var(--color-success-bg)"
                : "var(--color-warning-bg)",
              color: isAllApproved ? "var(--color-success)" : "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DynamicIcon
              name={isAllApproved ? "CheckCircle" : "FileCheck"}
              size={24}
            />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h2
                style={{
                  fontSize: "var(--font-size-lg)",
                  fontWeight: "var(--font-weight-bold)",
                  margin: 0,
                  color: "var(--color-text-primary)",
                }}
              >
                مراجعة مستندات الشحنة النهائية
              </h2>
              {isAllApproved && (
                <span
                  style={{
                    padding: "0.2rem 0.625rem",
                    borderRadius: "var(--radius-full)",
                    fontSize: "var(--font-size-xs)",
                    fontWeight: "var(--font-weight-medium)",
                    backgroundColor: "var(--color-success-bg)",
                    color: "var(--color-success)",
                    border: "1px solid var(--color-success-border)",
                  }}
                >
                  اكتملت جميع المستندات ✅
                </span>
              )}
            </div>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "0.25rem 0 0 0",
              }}
            >
              فحص واعتماد مستندات الشحنة الأربعة الأساسية لإنهاء إجراءات التخليص
            </p>
          </div>
        </div>

        {/* Status Pill */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            padding: "0.5rem 1rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: isAllApproved
              ? "var(--color-success-bg)"
              : "var(--color-surface-raised)",
            border: "1px solid var(--color-border)",
            fontSize: "var(--font-size-sm)",
          }}
        >
          <strong>{approvedCount}</strong> / <strong>4</strong> معتمدة
        </div>
      </div>

      {/* Overview Metrics Badges (Section 19) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          gap: "0.75rem",
        }}
      >
        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-surface-raised)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", display: "block" }}>
            مستندات مطلوبة
          </span>
          <strong style={{ fontSize: "var(--font-size-lg)", color: "var(--color-text-primary)" }}>
            4
          </strong>
        </div>

        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-surface-raised)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", display: "block" }}>
            تم الرفع
          </span>
          <strong style={{ fontSize: "var(--font-size-lg)", color: "var(--color-text-primary)" }}>
            {uploadedCount}
          </strong>
        </div>

        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-success-bg)",
            border: "1px solid var(--color-success-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-success)", display: "block" }}>
            معتمدة
          </span>
          <strong style={{ fontSize: "var(--font-size-lg)", color: "var(--color-success)" }}>
            {approvedCount}
          </strong>
        </div>

        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-purple-bg)",
            border: "1px solid var(--color-purple-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-purple)", display: "block" }}>
            قيد المراجعة
          </span>
          <strong style={{ fontSize: "var(--font-size-lg)", color: "var(--color-purple)" }}>
            {pendingCount}
          </strong>
        </div>

        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-danger-bg)",
            border: "1px solid var(--color-danger-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-danger)", display: "block" }}>
            مطلوب تعديل
          </span>
          <strong style={{ fontSize: "var(--font-size-lg)", color: "var(--color-danger)" }}>
            {revisionCount}
          </strong>
        </div>
      </div>

      {/* Messages */}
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
          <DynamicIcon name="AlertTriangle" size={18} />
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

      {/* Documents Review Grid / Cards (Section 10) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
          gap: "1.25rem",
        }}
      >
        {FINAL_SHIPMENT_DOCUMENT_TYPES.map((type) => {
          const label = FINAL_DOCUMENT_TYPE_LABELS[type];
          const doc = docMap.get(type);

          const isDocApproved = doc?.status === "approved";
          const isDocRevisionRequired = doc?.status === "revision_required";
          const isDocPending = doc?.status === "pending";
          const isMissing = !doc;
          const uploadReview = doc ? latestUploadReviewByDocId.get(doc.id) : undefined;
          const isUploadedByAdminOnBehalf = Boolean(
            uploadReview &&
              ((uploadReview.performed_by &&
                uploadReview.performed_by !== shipment.customer_id) ||
                uploadReview.note?.includes("نيابة عن العميل")),
          );

          return (
            <div
              key={type}
              style={{
                padding: "1.25rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: isDocApproved
                  ? "var(--color-success-bg)"
                  : isDocRevisionRequired
                  ? "var(--color-danger-bg)"
                  : "var(--color-surface)",
                border: isDocApproved
                  ? "1px solid var(--color-success-border)"
                  : isDocRevisionRequired
                  ? "1px solid var(--color-danger-border)"
                  : "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "1rem",
              }}
            >
              <div>
                {/* Header */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                    marginBottom: "0.5rem",
                  }}
                >
                  <h3
                    style={{
                      fontSize: "var(--font-size-base)",
                      fontWeight: "var(--font-weight-bold)",
                      color: "var(--color-text-primary)",
                      margin: 0,
                    }}
                  >
                    {label}
                  </h3>

                  {isMissing && (
                    <span
                      style={{
                        padding: "0.15rem 0.5rem",
                        borderRadius: "var(--radius-full)",
                        fontSize: "var(--font-size-xs)",
                        backgroundColor: "var(--color-surface-subtle)",
                        color: "var(--color-text-secondary)",
                        border: "1px solid var(--color-border-strong)",
                      }}
                    >
                      لم يتم الرفع
                    </span>
                  )}

                  {isDocPending && (
                    <span
                      style={{
                        padding: "0.15rem 0.5rem",
                        borderRadius: "var(--radius-full)",
                        fontSize: "var(--font-size-xs)",
                        fontWeight: "var(--font-weight-medium)",
                        backgroundColor: "var(--color-purple-bg)",
                        color: "var(--color-purple)",
                        border: "1px solid var(--color-purple-border)",
                      }}
                    >
                      قيد المراجعة
                    </span>
                  )}

                  {isDocApproved && (
                    <span
                      style={{
                        padding: "0.15rem 0.5rem",
                        borderRadius: "var(--radius-full)",
                        fontSize: "var(--font-size-xs)",
                        fontWeight: "var(--font-weight-medium)",
                        backgroundColor: "var(--color-surface)",
                        color: "var(--color-success)",
                        border: "1px solid var(--color-success-border)",
                      }}
                    >
                      معتمد ✅
                    </span>
                  )}

                  {isDocRevisionRequired && (
                    <span
                      style={{
                        padding: "0.15rem 0.5rem",
                        borderRadius: "var(--radius-full)",
                        fontSize: "var(--font-size-xs)",
                        fontWeight: "var(--font-weight-medium)",
                        backgroundColor: "var(--color-surface)",
                        color: "var(--color-danger)",
                        border: "1px solid var(--color-danger-border)",
                      }}
                    >
                      مطلوب تعديل ⚠️
                    </span>
                  )}
                </div>

                {/* File Details */}
                {doc ? (
                  <div
                    style={{
                      padding: "0.625rem 0.75rem",
                      backgroundColor: "var(--color-surface-raised)",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--color-border)",
                      fontSize: "var(--font-size-xs)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
                      <DynamicIcon name="File" size={14} className="text-gray-500" />
                      <strong
                        dir="ltr"
                        className="ship-ltr"
                        style={{
                          color: "var(--color-text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {doc.file_name}
                      </strong>
                    </div>

                    <div style={{ color: "var(--color-text-muted)", fontSize: "11px" }}>
                      <span>{formatFileSize(doc.file_size)}</span> •{" "}
                      <span>تاريخ الرفع: {formatDateAr(doc.created_at)}</span>
                    </div>

                    {isUploadedByAdminOnBehalf && (
                      <div style={{ color: "var(--color-info)", fontSize: "11px", fontWeight: 600 }}>
                        رفعها فريق OUT نيابة عن العميل
                      </div>
                    )}

                    {isDocApproved && doc.approved_at && (
                      <div style={{ color: "var(--color-success)", fontSize: "11px", marginTop: "0.25rem" }}>
                        <span>تم الاعتماد في: {formatDateAr(doc.approved_at)}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                      margin: "0.5rem 0",
                    }}
                  >
                    بانتظار قيام العميل برفع هذا المستند.
                  </p>
                )}

                {/* Revision Note Box if requested */}
                {isDocRevisionRequired && doc?.review_note && (
                  <div
                    style={{
                      marginTop: "0.75rem",
                      padding: "0.625rem 0.75rem",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-danger-border)",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-danger)",
                    }}
                  >
                    <strong>ملاحظة التعديل المرسلة للعميل:</strong>
                    <p style={{ margin: "0.25rem 0 0 0", lineHeight: 1.4 }}>{doc.review_note}</p>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="ship-row--end ship-row--tight pt-3 border-t border-neutral-200">
                {/* Preview Button */}
                {doc && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setPreviewDoc(doc)}
                  >
                    <DynamicIcon name="Eye" size={14} />
                    <span>معاينة</span>
                  </Button>
                )}

                {/* Upload Button if missing (on behalf of customer) */}
                {isMissing && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => openUploadModal(type)}
                  >
                    <DynamicIcon name="Upload" size={14} />
                    <span>رفع المستند</span>
                  </Button>
                )}

                {/* Replace Button if not approved (on behalf of customer) */}
                {doc && !isDocApproved && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openUploadModal(type)}
                  >
                    <DynamicIcon name="RefreshCw" size={14} />
                    <span>استبدال</span>
                  </Button>
                )}

                {/* Approve Button */}
                {doc && !isDocApproved && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => handleApprove(doc)}
                    isLoading={approvingDocId === doc.id}
                    disabled={approvingDocId === doc.id}
                  >
                    <DynamicIcon name="CheckCircle" size={14} />
                    <span>{approvingDocId === doc.id ? "جاري الاعتماد..." : "اعتماد"}</span>
                  </Button>
                )}

                {/* Request Revision Button */}
                {doc && !isDocApproved && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => openRevisionModal(doc)}
                  >
                    <DynamicIcon name="AlertTriangle" size={14} />
                    <span>طلب تعديل</span>
                  </Button>
                )}

                {/* Locked indicator if approved */}
                {isDocApproved && (
                  <span
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-success)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                    }}
                  >
                    <DynamicIcon name="Lock" size={12} />
                    <span>معتمد ومقفل</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Revision Modal (Section 12) */}
      <Modal
        isOpen={Boolean(revisionDoc)}
        onClose={() => setRevisionDoc(null)}
        size="md"
        headerVariant="light"
        preventClose={isSubmittingRevision}
        badge={<DynamicIcon name="AlertTriangle" size={18} />}
        title={revisionDoc ? `طلب تعديل ${revisionDoc.title}` : "طلب تعديل"}
      >
        <p className="ship-section-subtitle">
          يرجى كتابة سبب طلب التعديل بوضوح. ستظهر هذه الملاحظة للعميل حتى يقوم بتصحيح المستند وإعادة رفعه.
        </p>

        <form noValidate onSubmit={handleRevisionSubmit} className="ship-stack ship-stack--md">
          <div className="ship-field">
            <label htmlFor="revision_note_textarea" className="ship-label">
              سبب طلب التعديل *
            </label>
            <textarea
              id="revision_note_textarea"
              rows={4}
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="مثال: المستند غير واضح، أو ينقصه الختم الرسمي وتاريخ الصدور..."
              disabled={isSubmittingRevision}
              required
              className="ship-textarea"
            />
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setRevisionDoc(null)}
              disabled={isSubmittingRevision}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              disabled={!revisionNote.trim()}
              isLoading={isSubmittingRevision}
            >
              {isSubmittingRevision ? "جاري الإرسال..." : "إرسال طلب التعديل"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Review History Audit Trail (Section 13) */}
      {documentReviews && documentReviews.length > 0 && (
        <div
          style={{
            borderTop: "1px solid var(--color-border)",
            paddingTop: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.875rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <DynamicIcon name="Clock" size={16} />
            <h4
              style={{
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-semibold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              سجل تدقيق مستندات الشحنة (Document Audit Trail)
            </h4>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {documentReviews.map((item) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  padding: "0.625rem 0.875rem",
                  backgroundColor: "var(--color-surface-raised)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "var(--font-size-xs)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span
                    style={{
                      fontWeight: "var(--font-weight-semibold)",
                      color:
                        item.action === "approved"
                          ? "var(--color-success)"
                          : item.action === "revision_requested"
                          ? "var(--color-danger)"
                          : "var(--color-text-primary)",
                    }}
                  >
                    {SHIPMENT_DOCUMENT_ACTION_LABELS[item.action] || item.action}
                  </span>
                  <span style={{ color: "var(--color-text-secondary)" }}>
                    ({FINAL_DOCUMENT_TYPE_LABELS[item.document_type as FinalShipmentDocumentType] || item.document_type})
                  </span>
                  {item.note && (
                    <span style={{ color: "var(--color-text-secondary)", fontStyle: "italic" }}>
                      — &ldquo;{item.note}&rdquo;
                    </span>
                  )}
                </div>

                <div style={{ color: "var(--color-text-muted)" }}>
                  <span>بواسطة: {item.performed_by_name || "المستخدم"}</span>
                  <span style={{ margin: "0 0.375rem" }}>•</span>
                  <span>{formatDateAr(item.performed_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Admin Upload / Replace Modal (On Customer Behalf) */}
      <Modal
        isOpen={Boolean(activeUploadType)}
        onClose={closeUploadModal}
        size="md"
        headerVariant="light"
        preventClose={isUploading}
        badge={<DynamicIcon name="Upload" size={18} />}
        title={
          activeUploadType
            ? `${docMap.get(activeUploadType) ? "استبدال" : "رفع"} ${FINAL_DOCUMENT_TYPE_LABELS[activeUploadType]} نيابة عن العميل`
            : "رفع المستند نيابة عن العميل"
        }
        feedback={
          uploadError
            ? { type: "error", text: uploadError }
            : uploadSuccess
            ? { type: "success", text: uploadSuccess }
            : null
        }
      >
        <form noValidate onSubmit={handleUploadSubmit} className="ship-stack ship-stack--md">
          <p className="ship-section-subtitle">
            سيتم تسجيل المستند باسم العميل وفي مجلد العميل بحالة «قيد المراجعة» مع توثيق قيام فريق OUT بالرفع نيابة عنه.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file && handleValidateUploadFile(file)) {
                setSelectedFile(file);
              }
            }}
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
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && handleValidateUploadFile(file)) {
                  setSelectedFile(file);
                }
              }}
              className="hidden"
            />

            <div
              className={
                selectedFile
                  ? "ship-icon-box ship-icon-box--lg ship-icon-box--dark"
                  : "ship-icon-box ship-icon-box--lg ship-icon-box--accent"
              }
            >
              <DynamicIcon name={selectedFile ? "Check" : "UploadCloud"} size={22} />
            </div>

            {selectedFile ? (
              <div className="ship-stack ship-stack--xs">
                <strong dir="ltr" className="ship-ltr">
                  {selectedFile.name}
                </strong>
                <span className="ship-muted">
                  <span dir="ltr" className="ship-ltr">
                    {formatFileSize(selectedFile.size)}
                  </span>{" "}
                  • انقر لاختيار ملف آخر
                </span>
              </div>
            ) : (
              <div className="ship-stack ship-stack--xs">
                <strong>اسحب الملف هنا أو انقر للتصفح</strong>
                <span className="ship-muted">
                  الصيغ المقبولة: PDF أو صور (JPG, PNG, WebP) بحجم أقصى 20 ميجابايت
                </span>
              </div>
            )}
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={closeUploadModal}
              disabled={isUploading}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!selectedFile}
              isLoading={isUploading}
            >
              <DynamicIcon name="Upload" size={16} />
              <span>{isUploading ? "جاري الرفع..." : "تأكيد الرفع"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Document Preview Modal */}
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
