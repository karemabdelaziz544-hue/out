"use client";

/**
 * Customer Final Shipment Documents Section (Step 8)
 *
 * Dedicated checklist and management panel for the 4 core final shipment documents:
 *  1. Commercial Invoice — الفاتورة التجارية
 *  2. Packing List — قائمة التعبئة
 *  3. Bill of Lading — بوليصة الشحن
 *  4. Certificate of Origin — شهادة المنشأ
 *
 * Features:
 *  - 7-step clearance progress timeline
 *  - Clear completion status indicators (X / 4 uploaded, Y / 4 approved)
 *  - Missing documents checklist
 *  - Secure upload and replacement modal
 *  - Revision request display with Admin notes
 *  - Secure document preview (PDF and images)
 *  - Locked state once approved (strictly read-only)
 */

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal, StageSectionSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { DocumentPreviewModal } from "@/components/documents/document-preview-modal";
import { customerUploadShipmentDocumentAction } from "@/lib/shipments/document-actions";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
import {
  FINAL_SHIPMENT_DOCUMENT_TYPES,
  FINAL_DOCUMENT_TYPE_LABELS,
  matchFinalDocumentType,
  type FinalShipmentDocumentType,
  type DocumentItem,
  type Shipment,
} from "@/types";

interface CustomerFinalDocumentsSectionProps {
  shipment: Shipment;
  documents: DocumentItem[];
  isLoading?: boolean;
}

const DOCUMENT_DESCRIPTIONS: Record<FinalShipmentDocumentType, string> = {
  commercial_invoice: "الفاتورة التجارية النهائية المعتمدة من المورد متضمنة القيمة والبنود.",
  packing_list: "بيان العبوات والأوزان وتفاصيل الطرود ومحتوياتها.",
  bill_of_lading: "بوليصة الشحن البحرية أو الجوية الرسمية الصادرة من الخط الملاحي.",
  certificate_of_origin: "شهادة إثبات بلد المنشأ للبضائع موثقة من الغرفة التجارية.",
};

export function CustomerFinalDocumentsSection({
  shipment,
  documents,
  isLoading = false,
}: CustomerFinalDocumentsSectionProps) {
  const router = useRouter();
  const toast = useToast();

  // Document Preview Modal State
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

  // Upload / Replace Modal State
  const [activeUploadType, setActiveUploadType] =
    useState<FinalShipmentDocumentType | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Map existing documents by normalized type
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
  const isAllUploaded = uploadedCount >= 4;
  const isAllApproved = approvedCount >= 4;
  const isReadyForExternal = shipment.status === "ready_for_external_stage";

  // Determine stage eligibility: Show when ACID is completed or waiting for documents
  const isEligibleStage =
    shipment.status === "awaiting_shipment_documents" ||
    shipment.status === "documents_completed" ||
    shipment.status === "ready_for_external_stage" ||
    shipment.status === "acid_issued" ||
    uploadedCount > 0;

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  if (!isEligibleStage) {
    return null;
  }

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleValidateFile = (file: File): boolean => {
    setErrorMessage(null);
    const check = validateShipmentDocumentFile(file);
    if (!check.valid) {
      setErrorMessage(check.error);
      toast.error(check.error);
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

  const openUploadModal = (type: FinalShipmentDocumentType) => {
    setActiveUploadType(type);
    setSelectedFile(null);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const closeUploadModal = () => {
    if (isSubmitting) return;
    setActiveUploadType(null);
    setSelectedFile(null);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !activeUploadType) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("document_type", activeUploadType);
    formData.append("file", selectedFile);

    try {
      const res = await customerUploadShipmentDocumentAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر رفع المستند.";
        setErrorMessage(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم رفع المستند بنجاح.");
        closeUploadModal();
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء معالجة الملف.");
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
              name={isAllApproved ? "CheckCircle" : "FileText"}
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
                مستندات الشحنة النهائية
              </h2>
              <span
                style={{
                  padding: "0.2rem 0.625rem",
                  borderRadius: "var(--radius-full)",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-medium)",
                  backgroundColor: isAllApproved
                    ? "var(--color-success-bg)"
                    : isAllUploaded
                    ? "var(--color-purple-bg)"
                    : "var(--color-warning-bg)",
                  color: isAllApproved
                    ? "var(--color-success)"
                    : isAllUploaded
                    ? "var(--color-purple)"
                    : "var(--color-warning)",
                  border: isAllApproved
                    ? "1px solid var(--color-success-border)"
                    : isAllUploaded
                    ? "1px solid var(--color-purple-border)"
                    : "1px solid var(--color-warning-border)",
                }}
              >
                {isAllApproved
                  ? "مكتملة ومعتمدة بالكامل"
                  : isAllUploaded
                  ? "قيد مراجعة الإدارة"
                  : "مطلوب استكمال المستندات"}
              </span>
            </div>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "0.25rem 0 0 0",
              }}
            >
              المستندات الجمركية النهائية الأربعة المطلوبة لإجراءات التخليص
            </p>
          </div>
        </div>

        {/* Completion Counter Badge */}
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
          <DynamicIcon
            name={isAllApproved ? "CheckCircle" : "Clock"}
            size={18}
            className={isAllApproved ? "text-emerald-600" : "text-amber-600"}
          />
          <span>
            <strong>{approvedCount}</strong> من <strong>4</strong> معتمدة •{" "}
            <strong>{uploadedCount}</strong> مرفوعة
            {pendingCount > 0 && <span> ({pendingCount} قيد المراجعة)</span>}
          </span>
        </div>
      </div>

      {/* 7-Step Progress Timeline (Section 16) */}
      <div
        style={{
          padding: "1rem 1.25rem",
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
          مراحل معالجة الشحنة
        </span>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          {/* Step 1 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              طلب التخليص
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 2 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              التسعير
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 3 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              موافقة العميل
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 4 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              اعتماد الفاتورة المبدئية
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 5 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              إصدار ACID
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 6: Final Documents */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.375rem",
              padding: "0.25rem 0.5rem",
              backgroundColor: isAllApproved
                ? "var(--color-success-bg)"
                : "var(--color-warning-bg)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {isAllApproved ? (
              <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            ) : (
              <span style={{ color: "var(--color-warning)", fontWeight: "bold" }}>●</span>
            )}
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
                color: isAllApproved ? "var(--color-success)" : "var(--color-warning)",
              }}
            >
              {isAllApproved ? "اكتمال مستندات الشحنة" : "مستندات الشحنة"}
            </span>
          </div>

          <span style={{ color: "var(--color-border-strong)" }}>←</span>

          {/* Step 7: Next Step */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.375rem",
              padding: isReadyForExternal ? "0.25rem 0.5rem" : "0",
              backgroundColor: isReadyForExternal
                ? "var(--color-success-bg)"
                : "transparent",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {isReadyForExternal ? (
              <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>●</span>
            ) : (
              <span style={{ color: "var(--color-text-muted)" }}>○</span>
            )}
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: isReadyForExternal
                  ? "var(--font-weight-bold)"
                  : "var(--font-weight-normal)",
                color: isReadyForExternal ? "var(--color-success)" : "var(--color-text-muted)",
              }}
            >
              {isReadyForExternal
                ? "جاهزة للمرحلة الخارجية"
                : "منظومة نافذة (Nafeza)"}
            </span>
          </div>
        </div>
      </div>

      {/* Ready for External Stage Banner (Section 10) */}
      {isReadyForExternal && (
        <div
          style={{
            padding: "1rem 1.25rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-success-bg)",
            border: "1px solid var(--color-success-border)",
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
          }}
        >
          <DynamicIcon name="CheckCircle" size={20} />
          <div>
            <h4
              style={{
                margin: 0,
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-bold)",
                color: "var(--color-success)",
              }}
            >
              تم استكمال المستندات وتجهيز الشحنة للمرحلة التالية
            </h4>
            <p
              style={{
                margin: "0.25rem 0 0",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-success)",
              }}
            >
              تم اعتماد جميع مستندات الشحنة بنجاح، والشحنة الآن مجهزة للانتقال إلى المرحلة الجمركية التالية.
            </p>
          </div>
        </div>
      )}

      {/* Missing / Required Documents Banner (Section 15 & 18) */}
      {!isAllApproved && (
        <div
          style={{
            padding: "1rem 1.25rem",
            borderRadius: "var(--radius-md)",
            backgroundColor:
              revisionCount > 0
                ? "var(--color-danger-bg)"
                : "var(--color-warning-bg)",
            border:
              revisionCount > 0
                ? "1px solid var(--color-danger-border)"
                : "1px solid var(--color-warning-border)",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <DynamicIcon
              name={revisionCount > 0 ? "AlertTriangle" : "Info"}
              size={18}
              className={revisionCount > 0 ? "text-red-600" : "text-amber-600"}
            />
            <strong
              style={{
                fontSize: "var(--font-size-sm)",
                color: revisionCount > 0 ? "var(--color-danger)" : "var(--color-warning)",
              }}
            >
              {revisionCount > 0
                ? "تنبيه: يتطلب أحد المستندات تعديلاً وفق ملاحظات الإدارة"
                : isAllUploaded
                ? "تم رفع جميع المستندات المطلوبة (4 من 4) وهي قيد مراجعة واعتماد فريق العمل"
                : `المستندات المطلوبة: تم رفع ${uploadedCount} من 4 مستندات`}
            </strong>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.5rem",
              fontSize: "var(--font-size-xs)",
              marginTop: "0.25rem",
            }}
          >
            {FINAL_SHIPMENT_DOCUMENT_TYPES.map((type) => {
              const doc = docMap.get(type);
              const label = FINAL_DOCUMENT_TYPE_LABELS[type];
              if (!doc) {
                return (
                  <span
                    key={type}
                    style={{
                      padding: "0.2rem 0.5rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-danger-bg)",
                      color: "var(--color-danger)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                    }}
                  >
                    <span>❌ {label} (ناقص)</span>
                  </span>
                );
              }
              if (doc.status === "approved") {
                return (
                  <span
                    key={type}
                    style={{
                      padding: "0.2rem 0.5rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-success-bg)",
                      color: "var(--color-success)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                    }}
                  >
                    <span>✅ {label} (معتمد)</span>
                  </span>
                );
              }
              if (doc.status === "revision_required") {
                return (
                  <span
                    key={type}
                    style={{
                      padding: "0.2rem 0.5rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-danger-bg)",
                      color: "var(--color-danger)",
                      fontWeight: "bold",
                    }}
                  >
                    ⚠️ {label} (مطلوب تعديل)
                  </span>
                );
              }
              return (
                <span
                  key={type}
                  style={{
                    padding: "0.2rem 0.5rem",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--color-purple-bg)",
                    color: "var(--color-purple)",
                  }}
                >
                  ⏳ {label} (قيد المراجعة)
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* 4-Document Cards Grid / Checklist (Section 5) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
          gap: "1.25rem",
        }}
      >
        {FINAL_SHIPMENT_DOCUMENT_TYPES.map((type) => {
          const label = FINAL_DOCUMENT_TYPE_LABELS[type];
          const desc = DOCUMENT_DESCRIPTIONS[type];
          const doc = docMap.get(type);

          const isDocApproved = doc?.status === "approved";
          const isDocRevisionRequired = doc?.status === "revision_required";
          const isDocPending = doc?.status === "pending";
          const isMissing = !doc;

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
                {/* Card Title & Status Badge */}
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
                        fontWeight: "var(--font-weight-medium)",
                        backgroundColor: "var(--color-surface-subtle)",
                        color: "var(--color-text-secondary)",
                        border: "1px solid var(--color-border-strong)",
                      }}
                    >
                      مطلوب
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
                        backgroundColor: "var(--color-success-bg)",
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
                        backgroundColor: "var(--color-danger-bg)",
                        color: "var(--color-danger)",
                        border: "1px solid var(--color-danger-border)",
                      }}
                    >
                      مطلوب تعديل ⚠️
                    </span>
                  )}
                </div>

                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                    margin: "0 0 0.75rem 0",
                    lineHeight: 1.4,
                  }}
                >
                  {desc}
                </p>

                {/* File Details if uploaded */}
                {doc && (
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
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.375rem",
                        overflow: "hidden",
                      }}
                    >
                      <DynamicIcon name="File" size={14} className="text-gray-500 flex-shrink-0" />
                      <span
                        dir="ltr"
                        className="ship-ltr"
                        style={{
                          fontWeight: "var(--font-weight-medium)",
                          color: "var(--color-text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {doc.file_name}
                      </span>
                    </div>

                    <div style={{ color: "var(--color-text-muted)", fontSize: "11px" }}>
                      <span>{formatFileSize(doc.file_size)}</span> •{" "}
                      <span>{formatDateAr(doc.created_at)}</span>
                    </div>
                  </div>
                )}

                {/* Admin Note if Revision Required (Section 9 & 12) */}
                {isDocRevisionRequired && doc?.review_note && (
                  <div
                    style={{
                      marginTop: "0.75rem",
                      padding: "0.625rem 0.75rem",
                      backgroundColor: "var(--color-danger-bg)",
                      border: "1px solid var(--color-danger-border)",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-danger)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.375rem",
                        fontWeight: "bold",
                        marginBottom: "0.25rem",
                      }}
                    >
                      <DynamicIcon name="AlertTriangle" size={14} />
                      <span>ملاحظة فريق OUT:</span>
                    </div>
                    <p style={{ margin: 0, lineHeight: 1.4 }}>{doc.review_note}</p>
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

                {/* Upload Button if missing */}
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

                {/* Replace Button if not approved */}
                {doc && !isDocApproved && (
                  <Button
                    type="button"
                    variant={isDocRevisionRequired ? "danger" : "secondary"}
                    size="sm"
                    onClick={() => openUploadModal(type)}
                  >
                    <DynamicIcon name="RefreshCw" size={14} />
                    <span>{isDocRevisionRequired ? "استبدال المستند المطلوب" : "استبدال"}</span>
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
                    <span>معتمد ومحمي</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Upload / Replace Modal */}
      <Modal
        isOpen={Boolean(activeUploadType)}
        onClose={closeUploadModal}
        size="md"
        headerVariant="light"
        preventClose={isSubmitting}
        badge={<DynamicIcon name="Upload" size={18} />}
        title={
          activeUploadType
            ? `${docMap.get(activeUploadType) ? "استبدال" : "رفع"} ${FINAL_DOCUMENT_TYPE_LABELS[activeUploadType]}`
            : "رفع المستند"
        }
        feedback={
          errorMessage
            ? { type: "error", text: errorMessage }
            : successMessage
            ? { type: "success", text: successMessage }
            : null
        }
      >
        <form noValidate onSubmit={handleUploadSubmit} className="ship-stack ship-stack--md">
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
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className={selectedFile ? "ship-icon-box ship-icon-box--lg ship-icon-box--dark" : "ship-icon-box ship-icon-box--lg ship-icon-box--accent"}>
              <DynamicIcon name={selectedFile ? "Check" : "UploadCloud"} size={22} />
            </div>

            {selectedFile ? (
              <div className="ship-stack ship-stack--xs">
                <strong dir="ltr" className="ship-ltr">{selectedFile.name}</strong>
                <span className="ship-muted">
                  <span dir="ltr" className="ship-ltr">{formatFileSize(selectedFile.size)}</span> • انقر لاختيار ملف آخر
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
              disabled={isSubmitting}
            >
              إلغاء
            </Button>

            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!selectedFile}
              isLoading={isSubmitting}
            >
              <DynamicIcon name="Upload" size={16} />
              <span>{isSubmitting ? "جاري الرفع..." : "تأكيد الرفع"}</span>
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
