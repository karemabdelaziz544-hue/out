"use client";

/**
 * Customer Documents Section Component
 *
 * Displays a customer's documents within the /customers/[id] profile view.
 * Uses the exact same database records with preview and download capabilities.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { deleteCustomerDocumentAction } from "@/lib/documents/actions";
import { dispatchCompanyExpiryAlert } from "@/lib/company/expiry-sync";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import { AdminDocumentModal } from "./admin-document-modal";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import type { DocumentItem } from "@/types";

interface CustomerDocumentsSectionProps {
  documents: DocumentItem[];
}

export function CustomerDocumentsSection({
  documents,
}: CustomerDocumentsSectionProps) {
  const router = useRouter();
  const toast = useToast();

  // Render-time prop sync so deletions/approvals reflect immediately without reload
  const [prevDocumentsProp, setPrevDocumentsProp] = useState(documents);
  const [documentList, setDocumentList] = useState<DocumentItem[]>(documents);
  if (documents !== prevDocumentsProp) {
    setPrevDocumentsProp(documents);
    setDocumentList(documents);
  }

  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [deleteTargetDoc, setDeleteTargetDoc] = useState<DocumentItem | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const removeDocumentLocally = (removedId: string) => {
    setDocumentList((prev) => prev.filter((d) => d.id !== removedId));
    setPreviewDoc((prev) => (prev?.id === removedId ? null : prev));
  };

  const handleConfirmDelete = () => {
    if (!deleteTargetDoc) return;
    startDeleteTransition(async () => {
      try {
        const res = await deleteCustomerDocumentAction(deleteTargetDoc.id);
        if (res.success) {
          const removedId =
            res.deletedDocumentId ?? res.documentId ?? deleteTargetDoc.id;
          removeDocumentLocally(removedId);
          if ("headerExpiryAlert" in res) {
            dispatchCompanyExpiryAlert(res.headerExpiryAlert ?? null);
          }
          toast.success(res.message || "تم حذف المستند بنجاح.");
          setDeleteTargetDoc(null);
          router.refresh();
        } else {
          toast.error(res.error || "تعذر حذف المستند.");
        }
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر حذف المستند."));
      }
    });
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      style={{
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-xl)",
        padding: "var(--space-6)",
        boxShadow: "var(--shadow-xs)",
        marginTop: "1.5rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: "1rem",
          borderBottom: "1px solid var(--color-border)",
          marginBottom: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <DynamicIcon name="FileText" size={20} />
          <h2
            style={{
              fontSize: "var(--font-size-md)",
              fontWeight: 700,
              color: "var(--color-text-primary)",
            }}
          >
            المستندات ({documentList.length})
          </h2>
        </div>
      </div>

      {documentList.length === 0 ? (
        <div
          style={{
            padding: "2rem 1rem",
            textAlign: "center",
            color: "var(--color-text-muted)",
            fontSize: "var(--font-size-sm)",
          }}
        >
          <DynamicIcon name="FileText" size={32} />
          <p style={{ marginTop: "0.5rem" }}>
            لا توجد مستندات مرفوعة لهذا العميل حتى الآن.
          </p>
        </div>
      ) : (
        <div className="customers-table-wrapper">
          <table className="customers-table" aria-label="مستندات العميل">
            <thead>
              <tr>
                <th scope="col" style={{ width: "24%" }}>
                  المستند
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  النوع
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  الشحنة
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  تاريخ الرفع
                </th>
                <th scope="col" style={{ width: "15%" }}>
                  تاريخ الانتهاء
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  الحالة
                </th>
                <th scope="col" style={{ width: "14%", textAlign: "center" }}>
                  الإجراءات
                </th>
              </tr>
            </thead>
            <tbody>
              {documentList.map((doc) => {
                const isApproved = doc.status === "approved";

                return (
                  <tr key={doc.id}>
                    <td>
                      <div className="customer-cell-user">
                        <div
                          style={{
                            width: "28px",
                            height: "28px",
                            borderRadius: "var(--radius-md)",
                            backgroundColor: isApproved
                              ? "var(--color-accent-subtle)"
                              : "var(--color-surface-subtle)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: isApproved
                              ? "var(--color-warning)"
                              : "var(--color-text-secondary)",
                            flexShrink: 0,
                          }}
                        >
                          <DynamicIcon name={isApproved ? "Check" : "FileText"} size={14} />
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="customer-cell-name"
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              textAlign: "right",
                            }}
                          >
                            <span dir="ltr" className="ship-ltr">
                              {doc.title}
                            </span>
                          </button>
                          <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                            <span dir="ltr" className="ship-ltr">{formatFileSize(doc.file_size)}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span
                        className="status-badge"
                        style={{
                          backgroundColor: "var(--color-surface-subtle)",
                          color: "var(--color-text-primary)",
                          border: "1px solid var(--color-border)",
                        }}
                      >
                        {doc.document_type || "عام"}
                      </span>
                    </td>
                    <td>
                      <span dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                        {doc.shipment_number || "—"}
                      </span>
                    </td>
                    <td>
                      <span className="customer-cell-date">{formatDateAr(doc.created_at)}</span>
                    </td>
                    <td>
                      <DocumentExpiryBadge expiresAt={doc.expires_at} />
                    </td>
                    <td>
                      <span
                        className="status-badge"
                        style={{
                          backgroundColor: isApproved
                            ? "var(--color-accent-subtle)"
                            : "var(--color-surface-subtle)",
                          color: isApproved ? "var(--color-warning)" : "var(--color-text-primary)",
                          border: `1px solid ${isApproved ? "var(--color-accent-border)" : "var(--color-border)"}`,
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
                    </td>
                    <td>
                      <div className="customer-actions" style={{ justifyContent: "center" }}>
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="customer-action-btn"
                          title="معاينة المستند"
                          aria-label={`معاينة مستند ${doc.title}`}
                        >
                          <DynamicIcon name="Eye" size={14} />
                          <span>معاينة</span>
                        </button>
                        {doc.file_url && (
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="customer-action-btn"
                            title="تنزيل المستند"
                            aria-label={`تنزيل مستند ${doc.title}`}
                          >
                            <DynamicIcon name="Download" size={14} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTargetDoc(doc)}
                          className="customer-action-btn customer-action-btn--toggle-danger"
                          title="حذف المستند"
                          aria-label={`حذف مستند ${doc.title}`}
                        >
                          <DynamicIcon name="Trash2" size={14} />
                          <span>حذف</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin Document Modal */}
      <AdminDocumentModal
        document={previewDoc}
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        onDeleted={removeDocumentLocally}
        onUpdated={(patch) => {
          setDocumentList((prev) =>
            prev.map((d) => (d.id === patch.id ? { ...d, ...patch } : d)),
          );
        }}
        onSuccess={(msg) => {
          toast.success(msg);
          setPreviewDoc(null);
          router.refresh();
        }}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetDoc)}
        onClose={() => {
          if (!isDeleting) setDeleteTargetDoc(null);
        }}
        onConfirm={handleConfirmDelete}
        variant="danger"
        isLoading={isDeleting}
        title="تأكيد حذف المستند"
        description={
          deleteTargetDoc
            ? `سيتم حذف المستند «${deleteTargetDoc.title}» والملف المرتبط به نهائيًا. لا يمكن التراجع عن هذا الإجراء.`
            : ""
        }
        confirmText="تأكيد الحذف النهائي"
      />
    </div>
  );
}
