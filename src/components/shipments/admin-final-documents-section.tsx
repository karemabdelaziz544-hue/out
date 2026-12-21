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
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import {
  adminApproveShipmentDocumentAction,
  adminRequestShipmentDocumentRevisionAction,
  adminUploadShipmentDocumentAction,
} from "@/lib/shipments/document-actions";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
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
  const toast = useToast();

  // Preview Modal
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

  // Revision Modal State
  const [revisionDoc, setRevisionDoc] = useState<DocumentItem | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);

  // Approve Loading State
  const [approvingDocId, setApprovingDocId] = useState<string | null>(null);

  // Per-slot visible upload / approved replacement state
  const [slotFiles, setSlotFiles] = useState<Partial<Record<FinalShipmentDocumentType, File | null>>>({});
  const [slotReasons, setSlotReasons] = useState<Partial<Record<FinalShipmentDocumentType, string>>>({});
  const [uploadingSlot, setUploadingSlot] = useState<FinalShipmentDocumentType | null>(null);
  const slotFileInputRefs = useRef<Partial<Record<FinalShipmentDocumentType, HTMLInputElement | null>>>({});
  const isUploading = uploadingSlot !== null;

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

  const handleSlotUploadSubmit = async (
    type: FinalShipmentDocumentType,
    isApprovedSlot: boolean,
    e: React.FormEvent,
  ) => {
    e.preventDefault();
    if (uploadingSlot || approvingDocId || isSubmittingRevision) return;

    const file = slotFiles[type] ?? null;
    if (!file) {
      const msg = "يرجى اختيار ملف المستند أولاً.";
      setActionError(msg);
      toast.error(msg);
      return;
    }

    const check = validateShipmentDocumentFile(file);
    if (!check.valid) {
      setActionError(check.error);
      toast.error(check.error);
      return;
    }

    const reason = (slotReasons[type] || "").trim();
    if (isApprovedSlot && reason.length < 3) {
      const msg =
        "هذا المستند معتمد بالفعل؛ يرجى إدخال سبب الاستبدال (3 أحرف على الأقل) قبل الرفع.";
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setUploadingSlot(type);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_type", type);
    formData.append("file", file);
    if (reason) {
      formData.append("replacement_reason", reason);
    }

    try {
      const res = await adminUploadShipmentDocumentAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر رفع المستند.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(
          res.message || "تم رفع المستند نيابة عن العميل بنجاح.",
        );
        setSlotFiles((prev) => ({ ...prev, [type]: null }));
        setSlotReasons((prev) => ({ ...prev, [type]: "" }));
        const inputEl = slotFileInputRefs.current[type];
        if (inputEl) inputEl.value = "";
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء معالجة الملف.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setUploadingSlot(null);
    }
  };

  // Handle Approve (single click, disabled while pending with spinner)
  const handleApprove = async (doc: DocumentItem) => {
    if (approvingDocId) return;

    setApprovingDocId(doc.id);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_id", doc.id);

    try {
      const res = await adminApproveShipmentDocumentAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر اعتماد المستند.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم اعتماد المستند بنجاح.");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء اعتماد المستند.");
      setActionError(msg);
      toast.error(msg);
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
      const msg = "يرجى كتابة سبب طلب التعديل بوضوح.";
      setActionError(msg);
      toast.error(msg);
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
        const msg = res.error || "تعذر إرسال طلب التعديل.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم إرسال طلب التعديل بنجاح.");
        setRevisionDoc(null);
        setRevisionNote("");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء معالجة طلب التعديل.");
      setActionError(msg);
      toast.error(msg);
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

              {/* Per-Slot Visible Upload / Approved Replacement Form */}
              <form
                noValidate
                onSubmit={(e) => handleSlotUploadSubmit(type, isDocApproved, e)}
                className="pt-3 border-t border-neutral-200 flex flex-col gap-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    ref={(el) => {
                      slotFileInputRefs.current[type] = el;
                    }}
                    id={`admin-final-upload-${type}`}
                    data-slot-upload={type}
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    disabled={isUploading || Boolean(approvingDocId) || isSubmittingRevision}
                    aria-label={
                      isDocApproved
                        ? `استبدال المستند المعتمد — ${label}`
                        : doc
                        ? `استبدال — ${label}`
                        : `رفع — ${label}`
                    }
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setSlotFiles((prev) => ({ ...prev, [type]: f }));
                      setActionError(null);
                    }}
                    className="ship-input flex-1"
                  />
                  <Button
                    type="submit"
                    variant={doc ? "secondary" : "primary"}
                    size="sm"
                    disabled={
                      isUploading ||
                      Boolean(approvingDocId) ||
                      isSubmittingRevision ||
                      !slotFiles[type] ||
                      (isDocApproved && (slotReasons[type] || "").trim().length < 3)
                    }
                    isLoading={uploadingSlot === type}
                  >
                    <DynamicIcon name={doc ? "RefreshCw" : "Upload"} size={14} />
                    <span>
                      {uploadingSlot === type
                        ? "جاري الرفع..."
                        : isDocApproved
                        ? "استبدال المعتمد"
                        : doc
                        ? "استبدال"
                        : "رفع المستند"}
                    </span>
                  </Button>
                </div>

                {isDocApproved && (
                  <input
                    id={`admin-final-reason-${type}`}
                    data-slot-reason={type}
                    type="text"
                    value={slotReasons[type] || ""}
                    disabled={isUploading || Boolean(approvingDocId) || isSubmittingRevision}
                    onChange={(e) =>
                      setSlotReasons((prev) => ({ ...prev, [type]: e.target.value }))
                    }
                    placeholder="سبب استبدال المستند المعتمد (إلزامي، 3 أحرف على الأقل)..."
                    aria-label={`سبب استبدال ${label}`}
                    className="ship-input"
                  />
                )}
              </form>

              {/* Action Buttons */}
              <div className="ship-row--end ship-row--tight pt-2">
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

                {/* Approve Button */}
                {doc && !isDocApproved && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => handleApprove(doc)}
                    isLoading={approvingDocId === doc.id}
                    disabled={Boolean(approvingDocId) || isSubmittingRevision || isUploading}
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

                {/* Approved indicator */}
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
                    <DynamicIcon name="CheckCircle2" size={12} />
                    <span>معتمد</span>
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

      {/* Document Preview Modal */}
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
