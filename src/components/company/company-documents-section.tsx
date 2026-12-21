"use client";

/**
 * Company Documents Section Component
 *
 * Placed inside /company page.
 * Displays summary progress, 4 document cards (commercial_registration, tax_card, import_card, vat),
 * preview modal, upload/replace modal, and delete handling.
 * Completely independent from shipment documents.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import { deleteCompanyDocumentAction } from "@/lib/company-documents/actions";
import { CompanyDocumentPreviewModal } from "./company-document-preview-modal";
import { CompanyDocumentUploadModal } from "./company-document-upload-modal";
import type {
  CompanyDocument,
  CompanyDocumentType,
} from "@/types";
import {
  COMPANY_DOCUMENT_TYPES,
  COMPANY_DOCUMENT_TYPE_LABELS,
  COMPANY_DOCUMENT_STATUS_LABELS,
} from "@/types";

interface CompanyDocumentsSectionProps {
  documentsMap: Record<CompanyDocumentType, CompanyDocument | null>;
  completedCount: number;
  totalCount: number;
  onDocumentSaved?: (savedDocument: CompanyDocument) => void;
  onDocumentDeleted?: (deletedType: CompanyDocumentType) => void;
}

export function CompanyDocumentsSection({
  documentsMap,
  completedCount,
  totalCount = 4,
  onDocumentSaved,
  onDocumentDeleted,
}: CompanyDocumentsSectionProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Modal states
  const [previewDoc, setPreviewDoc] = useState<CompanyDocument | null>(null);
  const [uploadModalState, setUploadModalState] = useState<{
    isOpen: boolean;
    type: CompanyDocumentType;
    existingDoc?: CompanyDocument | null;
  } | null>(null);

  // Delete state
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<CompanyDocument | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const remainingCount = totalCount - completedCount;
  const isAllComplete = remainingCount === 0;

  const handleRefresh = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDeleteDoc) return;
    setDeletingDocId(confirmDeleteDoc.id);
    setFeedbackMessage(null);

    try {
      const res = await deleteCompanyDocumentAction(confirmDeleteDoc.id);
      if (res.success) {
        const deletedType = confirmDeleteDoc.document_type;
        setFeedbackMessage({ type: "success", text: res.message || "تم حذف المستند بنجاح." });
        setConfirmDeleteDoc(null);
        onDocumentDeleted?.(deletedType);
        handleRefresh();
      } else {
        setFeedbackMessage({ type: "error", text: res.error || "تعذر حذف المستند." });
      }
    } catch {
      setFeedbackMessage({ type: "error", text: "حدث خطأ غير متوقع أثناء الحذف." });
    } finally {
      setDeletingDocId(null);
    }
  };

  return (
    <div style={{ marginTop: "2rem" }}>
      {/* ─── Section Header & Summary ────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          marginBottom: "1.25rem",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <h2
              style={{
                fontSize: "var(--font-size-lg)",
                fontWeight: 700,
                color: "var(--color-text-primary)",
                margin: 0,
              }}
            >
              مستندات الشركة
            </h2>
            <span
              style={{
                backgroundColor: isAllComplete ? "var(--color-success-bg)" : "var(--color-warning-bg)",
                color: isAllComplete ? "var(--color-success)" : "var(--color-warning)",
                fontSize: "var(--font-size-xs)",
                fontWeight: 700,
                padding: "0.2rem 0.6rem",
                borderRadius: "var(--radius-full)",
                border: `1px solid ${isAllComplete ? "var(--color-success-border)" : "var(--color-warning-border)"}`,
              }}
            >
              {`${completedCount} من ${totalCount} مكتملة`}
            </span>
          </div>
          <p
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-secondary)",
              marginTop: "0.25rem",
              margin: 0,
            }}
          >
            المستندات الأساسية الخاصة بالشركة والمستخدمة في إجراءات التخليص.
          </p>
        </div>

        {/* Completion Indicator Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "var(--font-size-xs)",
            fontWeight: 600,
            color: isAllComplete ? "var(--color-success)" : "var(--color-warning)",
            backgroundColor: isAllComplete ? "var(--color-success-bg)" : "var(--color-warning-bg)",
            padding: "0.4rem 0.85rem",
            borderRadius: "var(--radius-lg)",
            border: `1px solid ${isAllComplete ? "var(--color-success-border)" : "var(--color-warning-border)"}`,
          }}
        >
          <DynamicIcon
            name={isAllComplete ? "CheckCircle2" : "AlertCircle"}
            size={16}
          />
          <span>
            {isAllComplete
              ? "جميع مستندات الشركة مكتملة"
              : remainingCount === 1
              ? "متبقي مستند واحد لإكمال مستندات الشركة."
              : `متبقي ${remainingCount} مستندات لإكمال مستندات الشركة.`}
          </span>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedbackMessage && (
        <div
          style={{
            padding: "0.75rem 1.25rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: feedbackMessage.type === "success" ? "var(--color-success-bg)" : "var(--color-danger-bg)",
            border: `1px solid ${feedbackMessage.type === "success" ? "var(--color-success-border)" : "var(--color-danger-border)"}`,
            color: feedbackMessage.type === "success" ? "var(--color-success)" : "var(--color-danger)",
            fontSize: "var(--font-size-xs)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "1.25rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <DynamicIcon
              name={feedbackMessage.type === "success" ? "CheckCircle2" : "AlertCircle"}
              size={16}
            />
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            onClick={() => setFeedbackMessage(null)}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "inherit",
              padding: "0.2rem",
            }}
          >
            <DynamicIcon name="X" size={14} />
          </button>
        </div>
      )}

      {/* ─── 4 Documents Cards Grid ─────────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.25rem",
        }}
      >
        {COMPANY_DOCUMENT_TYPES.map((type) => {
          const doc = documentsMap[type];
          const isUploaded = Boolean(doc);
          const isPendingStatus = doc?.status === "pending";
          const isApproved = doc?.status === "approved";
          const title = COMPANY_DOCUMENT_TYPE_LABELS[type];

          return (
            <div
              key={type}
              style={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-xl)",
                padding: "1.25rem",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "1rem",
                boxShadow: "var(--shadow-xs)",
                transition: "border-color 0.2s ease, box-shadow 0.2s ease",
              }}
            >
              {/* Card Top: Title, Icon, and Status */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    marginBottom: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                    <div
                      style={{
                        width: "38px",
                        height: "38px",
                        borderRadius: "var(--radius-md)",
                        backgroundColor: isApproved
                          ? "var(--color-success-bg)"
                          : isPendingStatus
                          ? "var(--color-warning-bg)"
                          : "var(--color-surface-subtle)",
                        color: isApproved
                          ? "var(--color-success)"
                          : isPendingStatus
                          ? "var(--color-warning)"
                          : "var(--color-text-muted)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <DynamicIcon
                        name={isApproved ? "ShieldCheck" : isPendingStatus ? "Clock" : "FilePlus"}
                        size={20}
                      />
                    </div>
                    <div>
                      <h3
                        style={{
                          fontSize: "var(--font-size-sm)",
                          fontWeight: 700,
                          color: "var(--color-text-primary)",
                          margin: 0,
                        }}
                      >
                        {title}
                      </h3>
                      <p
                        style={{
                          fontSize: "var(--font-size-xs)",
                          color: "var(--color-text-muted)",
                          marginTop: "0.2rem",
                          margin: 0,
                        }}
                      >
                        {isUploaded
                          ? `تم الرفع: ${formatDateAr(doc!.uploaded_at)}`
                          : "مستند إلزامي للتخليص"}
                      </p>
                      {doc?.expires_at && (
                        <p
                          style={{
                            fontSize: "var(--font-size-xs)",
                            color: "var(--color-text-secondary)",
                            margin: 0,
                            marginTop: "0.15rem",
                          }}
                        >
                          تاريخ الانتهاء:{" "}
                          <span dir="ltr" className="ship-ltr">
                            {doc.expires_at}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      padding: "0.25rem 0.55rem",
                      borderRadius: "var(--radius-full)",
                      fontSize: "11px",
                      fontWeight: 700,
                      backgroundColor: isApproved
                        ? "var(--color-success-bg)"
                        : isPendingStatus
                        ? "var(--color-warning-bg)"
                        : "var(--color-surface-subtle)",
                      color: isApproved
                        ? "var(--color-success)"
                        : isPendingStatus
                        ? "var(--color-warning)"
                        : "var(--color-text-secondary)",
                      border: `1px solid ${
                        isApproved
                          ? "var(--color-success-border)"
                          : isPendingStatus
                          ? "var(--color-warning-border)"
                          : "var(--color-border)"
                      }`,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span
                      style={{
                        width: "6px",
                        height: "6px",
                        borderRadius: "50%",
                        backgroundColor: isApproved
                          ? "var(--color-success)"
                          : isPendingStatus
                          ? "var(--color-warning)"
                          : "var(--color-text-muted)",
                      }}
                    />
                    {isUploaded
                      ? COMPANY_DOCUMENT_STATUS_LABELS[doc!.status]
                      : "لم يتم الرفع بعد"}
                  </span>
                </div>

                {/* File info if uploaded */}
                {isUploaded && (
                  <div
                    style={{
                      backgroundColor: "var(--color-surface-raised)",
                      padding: "0.5rem 0.75rem",
                      borderRadius: "var(--radius-md)",
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-secondary)",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      overflow: "hidden",
                    }}
                  >
                    <DynamicIcon name="FileText" size={14} style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        direction: "ltr",
                        textAlign: "right",
                      }}
                    >
                      {doc!.file_name}
                    </span>
                  </div>
                )}
              </div>

              {/* Card Actions */}
              <div
                style={{
                  borderTop: "1px solid var(--color-border)",
                  paddingTop: "0.875rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                }}
              >
                {!isUploaded ? (
                  /* Case 1: Not Uploaded -> [رفع المستند] */
                  <button
                    onClick={() =>
                      setUploadModalState({
                        isOpen: true,
                        type,
                        existingDoc: null,
                      })
                    }
                    className="btn btn-primary"
                    style={{
                      width: "100%",
                      fontSize: "var(--font-size-xs)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "0.4rem",
                    }}
                  >
                    <DynamicIcon name="UploadCloud" size={15} />
                    رفع المستند
                  </button>
                ) : isApproved ? (
                  /* Case 2: Approved -> [عرض المستند] only (Locked) */
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                      gap: "0.5rem",
                    }}
                  >
                    <button
                      onClick={() => setPreviewDoc(doc)}
                      className="btn btn-secondary btn-sm"
                      style={{
                        flex: 1,
                        fontSize: "var(--font-size-xs)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem",
                      }}
                    >
                      <DynamicIcon name="Eye" size={14} />
                      عرض المستند
                    </button>
                    <span
                      title="المستند معتمد ولا يمكن تعديله أو حذفه"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25rem",
                        fontSize: "11px",
                        color: "var(--color-success)",
                        fontWeight: 600,
                        backgroundColor: "var(--color-success-bg)",
                        padding: "0.3rem 0.6rem",
                        borderRadius: "var(--radius-md)",
                      }}
                    >
                      <DynamicIcon name="Lock" size={12} />
                      معتمد ومقفل
                    </span>
                  </div>
                ) : (
                  /* Case 3: Pending -> [عرض المستند] [استبدال] [حذف] */
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.4rem",
                      width: "100%",
                    }}
                  >
                    <button
                      onClick={() => setPreviewDoc(doc)}
                      className="btn btn-secondary btn-sm"
                      style={{
                        flex: 1,
                        fontSize: "var(--font-size-xs)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.3rem",
                      }}
                    >
                      <DynamicIcon name="Eye" size={13} />
                      عرض المستند
                    </button>

                    <button
                      onClick={() =>
                        setUploadModalState({
                          isOpen: true,
                          type,
                          existingDoc: doc,
                        })
                      }
                      className="btn btn-secondary btn-sm"
                      style={{
                        fontSize: "var(--font-size-xs)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.3rem",
                      }}
                    >
                      <DynamicIcon name="RefreshCw" size={13} />
                      استبدال
                    </button>

                    <button
                      onClick={() => setConfirmDeleteDoc(doc)}
                      className="btn btn-secondary btn-sm"
                      style={{
                        fontSize: "var(--font-size-xs)",
                        color: "var(--color-danger)",
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "0.35rem 0.6rem",
                      }}
                      title="حذف المستند"
                    >
                      <DynamicIcon name="Trash2" size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Modals ─────────────────────────────────────────────────────────── */}

      {/* 1. Preview Modal */}
      <CompanyDocumentPreviewModal
        document={previewDoc}
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
      />

      {/* 2. Upload / Replace Modal */}
      {uploadModalState && (
        <CompanyDocumentUploadModal
          isOpen={uploadModalState.isOpen}
          documentType={uploadModalState.type}
          existingDocument={uploadModalState.existingDoc}
          onClose={() => setUploadModalState(null)}
          onSuccess={(savedDoc) => {
            if (savedDoc) {
              onDocumentSaved?.(savedDoc);
            }
            handleRefresh();
          }}
        />
      )}

      {/* 3. Confirm Delete Dialog */}
      {confirmDeleteDoc && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingDocId) setConfirmDeleteDoc(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="modal-card"
            style={{
              maxWidth: "420px",
              width: "90%",
              padding: "1.5rem",
              borderRadius: "var(--radius-xl)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                backgroundColor: "var(--color-danger-bg)",
                color: "var(--color-danger)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "1rem",
              }}
            >
              <DynamicIcon name="AlertTriangle" size={24} />
            </div>

            <h3
              style={{
                fontSize: "var(--font-size-base)",
                fontWeight: 700,
                color: "var(--color-text-primary)",
                marginBottom: "0.5rem",
              }}
            >
              تأكيد حذف المستند
            </h3>

            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-secondary)",
                lineHeight: 1.6,
                marginBottom: "1.5rem",
              }}
            >
              هل أنت متأكد من حذف{" "}
              <strong>{COMPANY_DOCUMENT_TYPE_LABELS[confirmDeleteDoc.document_type]}</strong>؟
              سيتم حذف الملف من النظام بشكل نهائي.
            </p>

            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center" }}>
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                disabled={Boolean(deletingDocId)}
                className="btn btn-secondary"
                style={{ fontSize: "var(--font-size-xs)", flex: 1 }}
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={Boolean(deletingDocId)}
                className="btn btn-primary"
                style={{
                  backgroundColor: "var(--color-danger)",
                  borderColor: "var(--color-danger)",
                  color: "var(--color-text-inverse)",
                  fontSize: "var(--font-size-xs)",
                  flex: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.35rem",
                }}
              >
                {deletingDocId ? (
                  <>
                    <DynamicIcon name="RefreshCw" size={14} className="animate-spin" />
                    جاري الحذف...
                  </>
                ) : (
                  <>
                    <DynamicIcon name="Trash2" size={14} />
                    تأكيد الحذف
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
