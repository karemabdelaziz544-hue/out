"use client";

/**
 * Customer Documents Table Component
 *
 * Dedicated table for customer's /my-documents view with preview and upload triggers.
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
import {
  formatDocumentDisplayTitle,
  formatDocumentTypeLabel,
} from "@/lib/documents/formatters";
import { CustomerDocumentModal } from "./customer-document-modal";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import { DocumentUploadModal } from "./document-upload-modal";
import type { DocumentItem } from "@/types";

interface MyDocumentsTableProps {
  documents: DocumentItem[];
  totalCount: number;
  isFiltered: boolean;
  currentUserId?: string;
}

export function MyDocumentsTable({
  documents,
  totalCount,
  isFiltered,
  currentUserId,
}: MyDocumentsTableProps) {
  const router = useRouter();
  const toast = useToast();

  // Render-time prop sync so deletions reflect immediately without reload
  const [prevDocumentsProp, setPrevDocumentsProp] = useState(documents);
  const [documentList, setDocumentList] = useState<DocumentItem[]>(documents);
  if (documents !== prevDocumentsProp) {
    setPrevDocumentsProp(documents);
    setDocumentList(documents);
  }

  const [prevTotalCountProp, setPrevTotalCountProp] = useState(totalCount);
  const [currentTotalCount, setCurrentTotalCount] = useState(totalCount);
  if (totalCount !== prevTotalCountProp) {
    setPrevTotalCountProp(totalCount);
    setCurrentTotalCount(totalCount);
  }

  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [deleteTargetDoc, setDeleteTargetDoc] = useState<DocumentItem | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const removeDocumentLocally = (removedId: string) => {
    setDocumentList((prev) => prev.filter((d) => d.id !== removedId));
    setCurrentTotalCount((c) => Math.max(0, c - 1));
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

  const handleClear = () => {
    router.replace("/my-documents");
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // 1. Empty State: Customer has no documents at all
  if (currentTotalCount === 0 && !isFiltered) {
    return (
      <>
        <div className="customers-table-card">
          <div className="customers-state-box">
            <div className="customers-state-box__icon">
              <DynamicIcon name="FileText" size={28} />
            </div>
            <h3 className="customers-state-box__title">لا توجد مستندات حتى الآن</h3>
            <p className="customers-state-box__desc">
              لم تقم برفع أي مستندات بعد. يمكنك رفع المستندات الجمركية وملفات الشحنات هنا في أي وقت.
            </p>
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="customer-action-btn customer-action-btn--toggle-activate"
              style={{ marginTop: "0.5rem", padding: "0.5rem 1.5rem", fontWeight: 600 }}
            >
              <DynamicIcon name="FileText" size={16} />
              <span>رفع مستند</span>
            </button>
          </div>
        </div>

        <DocumentUploadModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onSuccess={(msg) => {
            toast.success(msg);
            router.refresh();
          }}
        />
      </>
    );
  }

  // 2. Empty State: No search results
  if (documentList.length === 0 && isFiltered) {
    return (
      <div className="customers-table-card">
        <div className="customers-state-box">
          <div className="customers-state-box__icon">
            <DynamicIcon name="Search" size={28} />
          </div>
          <h3 className="customers-state-box__title">
            لم يتم العثور على مستندات مطابقة لبحثك
          </h3>
          <p className="customers-state-box__desc">
            تأكد من صحة كلمات البحث أو جرّب إلغاء الفلاتر المحددة.
          </p>
          <button
            type="button"
            onClick={handleClear}
            className="customer-action-btn"
            style={{ marginTop: "0.5rem", padding: "0.5rem 1.25rem" }}
          >
            مسح البحث والفلاتر
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="customers-table-card">
        <div className="customers-table-wrapper">
          <table className="customers-table" aria-label="جدول مستنداتي">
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
                const dateStr = formatDateAr(doc.created_at);
                const isApproved = doc.status === "approved";
                const isSelfUpload =
                  !doc.uploaded_by || !currentUserId || doc.uploaded_by === currentUserId;
                const canDelete = !isApproved && isSelfUpload;
                const displayTitle = formatDocumentDisplayTitle(doc);

                return (
                  <tr key={doc.id}>
                    {/* 1. Title and file size */}
                    <td>
                      <div className="customer-cell-user">
                        <div
                          style={{
                            width: "32px",
                            height: "32px",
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
                          <DynamicIcon name={isApproved ? "Check" : "FileText"} size={16} />
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="customer-cell-name"
                            title={doc.file_name || doc.title}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              textAlign: "right",
                            }}
                          >
                            <span dir="ltr" className="ship-ltr">
                              {formatDocumentDisplayTitle(doc)}
                            </span>
                          </button>
                          <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                            <span dir="ltr" className="ship-ltr">{formatFileSize(doc.file_size)}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 2. Document Type */}
                    <td>
                      <span
                        className="status-badge"
                        style={{
                          backgroundColor: "var(--color-surface-subtle)",
                          color: "var(--color-text-primary)",
                          border: "1px solid var(--color-border)",
                        }}
                      >
                        {formatDocumentTypeLabel(doc.document_type)}
                      </span>
                    </td>

                    {/* 3. Shipment */}
                    <td>
                      <span dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                        {doc.shipment_number || "—"}
                      </span>
                    </td>

                    {/* 4. Upload Date */}
                    <td>
                      <span className="customer-cell-date">{dateStr}</span>
                    </td>

                    {/* 5. Expiry Date */}
                    <td>
                      <DocumentExpiryBadge expiresAt={doc.expires_at} />
                    </td>

                    {/* 6. Status Badge */}
                    <td>
                      {(() => {
                        const isRevisionRequired = doc.status === "revision_required";
                        return (
                          <span
                            className="status-badge"
                            style={{
                              backgroundColor: isApproved
                                ? "var(--color-accent-subtle)"
                                : isRevisionRequired
                                ? "var(--color-danger-bg)"
                                : "var(--color-surface-subtle)",
                              color: isApproved
                                ? "var(--color-warning)"
                                : isRevisionRequired
                                ? "var(--color-danger)"
                                : "var(--color-text-primary)",
                              border: `1px solid ${
                                isApproved
                                  ? "var(--color-accent-border)"
                                  : isRevisionRequired
                                  ? "var(--color-danger-border)"
                                  : "var(--color-border)"
                              }`,
                            }}
                          >
                            <span
                              className="status-badge__dot"
                              style={{
                                backgroundColor: isApproved
                                  ? "var(--color-warning)"
                                  : isRevisionRequired
                                  ? "var(--color-danger)"
                                  : "var(--color-text-muted)",
                              }}
                            />
                            {isApproved
                              ? "معتمد ✓"
                              : isRevisionRequired
                              ? "مطلوب تعديل"
                              : "قيد المراجعة"}
                          </span>
                        );
                      })()}
                    </td>

                    {/* 6. Actions */}
                    <td>
                      <div
                        className="customer-actions"
                        style={{ justifyContent: "center" }}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="customer-action-btn"
                          title={isApproved ? "معاينة المستند المعتمد" : "معاينة وإدارة المستند"}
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

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTargetDoc(doc)}
                            className="customer-action-btn customer-action-btn--toggle-danger"
                            title="حذف المستند"
                            aria-label={`حذف مستند ${displayTitle}`}
                          >
                            <DynamicIcon name="Trash2" size={14} />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Document Modal */}
      <CustomerDocumentModal
        document={previewDoc}
        isOpen={Boolean(previewDoc)}
        currentUserId={currentUserId}
        onClose={() => setPreviewDoc(null)}
        onDeleted={removeDocumentLocally}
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
            ? `سيتم حذف المستند «${formatDocumentDisplayTitle(deleteTargetDoc)}» والملف المرتبط به نهائيًا. لا يمكن التراجع عن هذا الإجراء.`
            : ""
        }
        confirmText="تأكيد الحذف النهائي"
      />
    </>
  );
}
