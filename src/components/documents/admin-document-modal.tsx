"use client";

/**
 * Admin Document Modal Component
 *
 * Dedicated document preview and approval modal for ADMINS.
 * Displays customer relationship details, link to customer profile,
 * and document approval actions.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { PdfInlineViewer } from "@/components/documents/pdf-inline-viewer";
import { DocumentExpiryBadge } from "@/components/documents/document-expiry-badge";
import {
  isImageDocument,
  isPdfDocument,
} from "@/lib/shipments/document-validation";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import {
  approveDocumentAction,
  deleteCustomerDocumentAction,
} from "@/lib/documents/actions";
import { dispatchCompanyExpiryAlert } from "@/lib/company/expiry-sync";
import type { DocumentItem } from "@/types";

interface AdminDocumentModalProps {
  document: DocumentItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (message: string) => void;
  onDeleted?: (documentId: string) => void;
  onUpdated?: (update: Partial<DocumentItem> & { id: string }) => void;
}

export function AdminDocumentModal({
  document,
  isOpen,
  onClose,
  onSuccess,
  onDeleted,
  onUpdated,
}: AdminDocumentModalProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || !document) return null;

  const isApproved = document.status === "approved";

  const isPdf = isPdfDocument({
    fileType: document.file_type,
    fileName: document.file_name,
    fileUrl: document.file_url,
  });

  const isImage =
    !isPdf &&
    isImageDocument({
      fileType: document.file_type,
      fileName: document.file_name,
      fileUrl: document.file_url,
    });

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleApprove = () => {
    setErrorMsg(null);
    startTransition(async () => {
      try {
        const res = await approveDocumentAction(document.id);
        if (res.success) {
          onUpdated?.({ id: document.id, status: "approved" });
          onSuccess?.(res.message || "تم اعتماد المستند بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر اعتماد المستند.";
          setErrorMsg(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر اعتماد المستند.");
        setErrorMsg(msg);
        toast.error(msg);
      }
    });
  };

  const handleConfirmDelete = () => {
    setErrorMsg(null);
    startTransition(async () => {
      try {
        const res = await deleteCustomerDocumentAction(document.id);
        if (res.success) {
          const removedId = res.deletedDocumentId ?? res.documentId ?? document.id;
          setIsDeleteOpen(false);
          if ("headerExpiryAlert" in res) {
            dispatchCompanyExpiryAlert(res.headerExpiryAlert ?? null);
          }
          onDeleted?.(removedId);
          onSuccess?.(res.message || "تم حذف المستند بنجاح.");
          onClose();
          router.refresh();
        } else {
          const msg = res.error || "تعذر حذف المستند.";
          setErrorMsg(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حذف المستند.");
        setErrorMsg(msg);
        toast.error(msg);
      }
    });
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPending) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-doc-title"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: "840px",
          width: "95%",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div className="modal-header" style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              className="modal-icon-badge"
              style={{
                backgroundColor: isApproved
                  ? "var(--color-accent-subtle)"
                  : "var(--color-surface-subtle)",
                color: isApproved ? "var(--color-warning)" : "var(--color-text-secondary)",
              }}
            >
              <DynamicIcon name={isApproved ? "Check" : "FileText"} size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 id="admin-doc-title" className="modal-title">
                  <span dir="ltr" className="ship-ltr">
                    {document.title}
                  </span>
                </h2>
                <span
                  className="status-badge"
                  style={{
                    backgroundColor: isApproved
                      ? "var(--color-accent-subtle)"
                      : "var(--color-surface-subtle)",
                    color: isApproved ? "var(--color-warning)" : "var(--color-text-secondary)",
                    border: `1px solid ${isApproved ? "var(--color-accent-border)" : "var(--color-border-strong)"}`,
                  }}
                >
                  <span
                    className="status-badge__dot"
                    style={{
                      backgroundColor: isApproved ? "var(--color-warning)" : "var(--color-text-muted)",
                    }}
                  />
                  {isApproved ? "معتمد ✓" : "قيد المراجعة"}
                </span>
              </div>
              <span
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-secondary)",
                }}
              >
                {document.document_type || "مستند عام"} • {formatDateAr(document.created_at)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="customers-search-box__clear"
            title="إغلاق"
            aria-label="إغلاق المعاينة"
            style={{ position: "static" }}
          >
            <DynamicIcon name="X" size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div
          className="modal-body"
          style={{
            overflowY: "auto",
            flex: 1,
            padding: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          {errorMsg && (
            <div
              style={{
                padding: "0.625rem 0.875rem",
                backgroundColor: "var(--color-danger-bg)",
                border: "1px solid var(--color-danger-border)",
                borderRadius: "var(--radius-md)",
                color: "var(--color-danger)",
                fontSize: "var(--font-size-xs)",
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Admin Customer Context Card */}
          {document.customer_id && (
            <div
              style={{
                padding: "0.875rem 1rem",
                backgroundColor: "var(--color-surface-raised)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.75rem",
              }}
            >
              <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                    العميل المرتبط
                  </div>
                  <div style={{ fontWeight: 600, color: "var(--color-text-primary)", fontSize: "var(--font-size-sm)" }}>
                    {document.customer_name || "بدون اسم"}
                  </div>
                </div>

                {document.customer_email && (
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                      البريد الإلكتروني
                    </div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", direction: "ltr", textAlign: "right" }}>
                      {document.customer_email}
                    </div>
                  </div>
                )}

                {document.customer_phone && (
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                      رقم الموبايل
                    </div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", direction: "ltr", textAlign: "right" }}>
                      {document.customer_phone}
                    </div>
                  </div>
                )}
              </div>

              <Link
                href={`/customers/${document.customer_id}`}
                className="customer-action-btn"
                style={{ padding: "0.375rem 0.875rem", fontSize: "var(--font-size-xs)" }}
              >
                <span>عرض العميل</span>
                <DynamicIcon name="ArrowLeft" size={14} />
              </Link>
            </div>
          )}

          {/* Approval Details Banner if Approved */}
          {isApproved && (
            <div
              style={{
                padding: "0.75rem 1rem",
                backgroundColor: "var(--color-accent-subtle)",
                border: "1px solid var(--color-accent-border)",
                borderRadius: "var(--radius-md)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-warning)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <DynamicIcon name="Check" size={16} />
                <span>
                  <strong>معتمد رسميًا</strong>
                  {document.approver_name && ` بواسطة: ${document.approver_name}`}
                  {document.approved_at && ` في: ${formatDateAr(document.approved_at)}`}
                </span>
              </div>
            </div>
          )}

          {/* Expiry Date Metadata Row */}
          <div
            style={{
              padding: "0.75rem 1rem",
              backgroundColor: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              fontSize: "var(--font-size-xs)",
            }}
          >
            <div>
              <span style={{ color: "var(--color-text-muted)" }}>تاريخ الانتهاء: </span>
              <DocumentExpiryBadge expiresAt={document.expires_at} showEmptyLabel />
            </div>
            <div>
              <span style={{ color: "var(--color-text-muted)" }}>حجم الملف: </span>
              <strong dir="ltr" className="ship-ltr">
                {formatFileSize(document.file_size)}
              </strong>
            </div>
          </div>

          {/* Preview Area */}
          <div
            style={{
              backgroundColor: "var(--color-surface-subtle)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              minHeight: "360px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {isPdf && document.id ? (
              <PdfInlineViewer
                documentId={document.id}
                source="shipment"
                downloadUrl={document.file_url}
                title={document.title}
                fileName={document.file_name}
                minHeight={460}
              />
            ) : document.file_url ? (
              isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={document.file_url}
                  alt={document.title}
                  style={{ maxWidth: "100%", maxHeight: "460px", objectFit: "contain" }}
                />
              ) : (
                <div style={{ textAlign: "center", padding: "2rem" }}>
                  <DynamicIcon name="File" size={48} />
                  <p style={{ marginTop: "1rem", fontWeight: 600 }}>
                    <span dir="ltr" className="ship-ltr">
                      {document.file_name || document.title}
                    </span>
                  </p>
                  <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                    حجم الملف: <span dir="ltr" className="ship-ltr">{formatFileSize(document.file_size)}</span>
                  </p>
                </div>
              )
            ) : (
              <div style={{ textAlign: "center", padding: "2rem", color: "var(--color-text-muted)" }}>
                <DynamicIcon name="FileText" size={40} />
                <p style={{ marginTop: "0.75rem", fontSize: "var(--font-size-sm)" }}>
                  معاينة الملف غير متاحة حالياً
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {!isApproved ? (
              <button
                type="button"
                onClick={handleApprove}
                disabled={isPending}
                className="customer-action-btn customer-action-btn--toggle-activate"
                style={{ fontWeight: 600, paddingInline: "1.25rem" }}
              >
                <DynamicIcon name="Check" size={16} />
                <span>{isPending ? "جاري الاعتماد..." : "اعتماد المستند"}</span>
              </button>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                <DynamicIcon name="Shield" size={14} />
                <span>مستند معتمد</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsDeleteOpen(true)}
              disabled={isPending}
              className="customer-action-btn customer-action-btn--toggle-danger"
              title="حذف المستند"
            >
              <DynamicIcon name="Trash2" size={15} />
              <span>حذف المستند</span>
            </button>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="customer-action-btn"
            >
              إغلاق
            </button>
            {document.file_url && (
              <a
                href={document.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="customer-action-btn customer-action-btn--toggle-activate"
                style={{ fontWeight: 600 }}
              >
                <DynamicIcon name="Download" size={14} />
                <span>تنزيل المستند</span>
              </a>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => {
          if (!isPending) setIsDeleteOpen(false);
        }}
        onConfirm={handleConfirmDelete}
        variant="danger"
        isLoading={isPending}
        title="تأكيد حذف المستند"
        description={`سيتم حذف المستند «${document.title}» والملف المرتبط به نهائيًا. لا يمكن التراجع عن هذا الإجراء.`}
        confirmText="تأكيد الحذف النهائي"
      />
    </div>
  );
}
