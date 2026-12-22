"use client";

/**
 * Documents Table Component
 *
 * Renders the documents data table, empty states, and preview actions.
 */

import Link from "next/link";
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
import { AdminDocumentModal } from "./admin-document-modal";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import type { DocumentItem } from "@/types";

interface DocumentsTableProps {
  documents: DocumentItem[];
  totalCount: number;
  isFiltered: boolean;
}

export function DocumentsTable({
  documents,
  totalCount,
  isFiltered,
}: DocumentsTableProps) {
  const router = useRouter();
  const toast = useToast();

  // Render-time prop sync so deletions/approvals reflect immediately without reload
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
    router.replace("/documents");
  };

  // 1. Empty State: No documents at all in system
  if (currentTotalCount === 0 && !isFiltered) {
    return (
      <div className="customers-table-card">
        <div className="customers-state-box">
          <div className="customers-state-box__icon">
            <DynamicIcon name="FileText" size={28} />
          </div>
          <h3 className="customers-state-box__title">لا توجد مستندات حتى الآن</h3>
          <p className="customers-state-box__desc">
            ستظهر المستندات هنا فور إضافتها للنظام.
          </p>
        </div>
      </div>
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
        <div className="customers-table-wrapper responsive-table-desktop">
          <table className="customers-table data-table-compact" aria-label="جدول المستندات">
            <thead>
              <tr>
                <th scope="col" style={{ width: "19%" }}>
                  المستند
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  العميل
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  الشحنة
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  النوع
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  تاريخ الرفع
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  تاريخ الانتهاء
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  الحالة
                </th>
                <th scope="col" style={{ width: "12%", textAlign: "center" }}>
                  الإجراءات
                </th>
              </tr>
            </thead>
            <tbody>
              {documentList.map((doc) => {
                const customerName = doc.customer_name || doc.customer_email || "غير محدد";
                const dateStr = formatDateAr(doc.created_at);
                const isApproved = doc.status === "approved";
                const isRevisionRequired = doc.status === "revision_required";
                const displayTitle = formatDocumentDisplayTitle(doc);
                const typeLabel = formatDocumentTypeLabel(doc.document_type);

                return (
                  <tr key={doc.id}>
                    {/* 1. Document title & icon */}
                    <td>
                      <div className="customer-cell-user" style={{ minWidth: 0, gap: "0.5rem" }}>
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
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="customer-cell-name table-cell-truncate"
                            title={doc.file_name || displayTitle}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              textAlign: "right",
                              width: "100%",
                            }}
                          >
                            <span dir="ltr" className="ship-ltr">
                              {displayTitle}
                            </span>
                          </button>
                        </div>
                      </div>
                    </td>

                    {/* 2. Customer */}
                    <td>
                      {doc.customer_id ? (
                        <Link
                          href={`/customers/${doc.customer_id}`}
                          className="customer-cell-name table-cell-truncate"
                          title={customerName}
                          style={{ fontSize: "var(--font-size-xs)" }}
                        >
                          {customerName}
                        </Link>
                      ) : (
                        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-xs)" }}>
                          —
                        </span>
                      )}
                    </td>

                    {/* 3. Shipment */}
                    <td>
                      {doc.shipment_id && doc.shipment_number ? (
                        <Link
                          href={`/shipments/${doc.shipment_id}`}
                          dir="ltr"
                          className="table-cell-truncate ship-ltr"
                          title={doc.shipment_number}
                          style={{
                            fontSize: "11px",
                            fontFamily: "var(--font-family-mono)",
                            fontWeight: 600,
                            color: "var(--color-text-primary)",
                            textDecoration: "underline",
                          }}
                        >
                          {doc.shipment_number}
                        </Link>
                      ) : (
                        <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                          —
                        </span>
                      )}
                    </td>

                    {/* 4. Document Type */}
                    <td>
                      <span
                        className="status-badge table-cell-truncate"
                        title={typeLabel}
                        style={{
                          backgroundColor: "var(--color-surface-subtle)",
                          color: "var(--color-text-primary)",
                          border: "1px solid var(--color-border)",
                          maxWidth: "100%",
                          fontSize: "11px",
                          padding: "0.15rem 0.45rem",
                        }}
                      >
                        {typeLabel}
                      </span>
                    </td>

                    {/* 5. Upload Date */}
                    <td>
                      <span className="customer-cell-date table-cell-truncate" title={dateStr}>
                        {dateStr}
                      </span>
                    </td>

                    {/* 6. Expiry Date */}
                    <td>
                      <DocumentExpiryBadge expiresAt={doc.expires_at} />
                    </td>

                    {/* 7. Status */}
                    <td>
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
                          fontSize: "11px",
                          padding: "0.15rem 0.45rem",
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
                          ? "معتمد"
                          : isRevisionRequired
                          ? "مطلوب تعديل"
                          : "قيد المراجعة"}
                      </span>
                    </td>

                    {/* 7. Actions */}
                    <td>
                      <div
                        className="customer-actions"
                        style={{ justifyContent: "center", gap: "0.25rem" }}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="customer-action-btn"
                          style={{ padding: "0.25rem 0.45rem", fontSize: "11px" }}
                          title="معاينة المستند والاعتماد"
                          aria-label={`معاينة مستند ${displayTitle}`}
                        >
                          <DynamicIcon name="Eye" size={13} />
                          <span>معاينة</span>
                        </button>

                        {doc.customer_id && (
                          <Link
                            href={`/customers/${doc.customer_id}`}
                            className="customer-action-btn"
                            style={{ padding: "0.25rem 0.35rem" }}
                            title="الانتقال إلى صفحة العميل"
                            aria-label={`الانتقال إلى عميل ${customerName}`}
                          >
                            <DynamicIcon name="User" size={13} />
                          </Link>
                        )}

                        <button
                          type="button"
                          onClick={() => setDeleteTargetDoc(doc)}
                          className="customer-action-btn customer-action-btn--toggle-danger"
                          style={{ padding: "0.25rem 0.45rem", fontSize: "11px" }}
                          title="حذف المستند"
                          aria-label={`حذف مستند ${displayTitle}`}
                        >
                          <DynamicIcon name="Trash2" size={13} />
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

        {/* Mobile Cards View */}
        <div className="responsive-table-mobile" aria-label="قائمة المستندات للجوال">
          {documentList.map((doc) => {
            const customerName = doc.customer_name || doc.customer_email || "غير محدد";
            const dateStr = formatDateAr(doc.created_at);
            const isApproved = doc.status === "approved";
            const displayTitle = formatDocumentDisplayTitle(doc);
            const typeLabel = formatDocumentTypeLabel(doc.document_type);

            return (
              <div key={doc.id} className="mobile-record-card">
                <div className="mobile-record-card__header">
                  <strong style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-primary)" }}>
                    {displayTitle}
                  </strong>
                  <span
                    className="status-badge"
                    style={{
                      backgroundColor: isApproved ? "var(--color-accent-subtle)" : "var(--color-surface-subtle)",
                      color: isApproved ? "var(--color-warning)" : "var(--color-text-primary)",
                      border: `1px solid ${isApproved ? "var(--color-accent-border)" : "var(--color-border)"}`,
                      fontSize: "11px",
                      flexShrink: 0,
                    }}
                  >
                    {isApproved ? "معتمد" : "قيد المراجعة"}
                  </span>
                </div>

                <div className="mobile-record-card__meta">
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>العميل: </span>
                    <span>{customerName}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>الشحنة: </span>
                    {doc.shipment_id && doc.shipment_number ? (
                      <Link href={`/shipments/${doc.shipment_id}`} dir="ltr" style={{ fontFamily: "var(--font-family-mono)", fontWeight: 600 }}>
                        {doc.shipment_number}
                      </Link>
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>النوع: </span>
                    <span>{typeLabel}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>التاريخ: </span>
                    <span>{dateStr}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>تاريخ الانتهاء: </span>
                    <DocumentExpiryBadge expiresAt={doc.expires_at} />
                  </div>
                </div>

                <div className="mobile-record-card__actions">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="customer-action-btn"
                  >
                    <DynamicIcon name="Eye" size={14} />
                    <span>معاينة</span>
                  </button>
                  {doc.customer_id && (
                    <Link href={`/customers/${doc.customer_id}`} className="customer-action-btn">
                      <DynamicIcon name="User" size={14} />
                      <span>العميل</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTargetDoc(doc)}
                    className="customer-action-btn customer-action-btn--toggle-danger"
                  >
                    <DynamicIcon name="Trash2" size={14} />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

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
            ? `سيتم حذف المستند «${formatDocumentDisplayTitle(deleteTargetDoc)}» والملف المرتبط به نهائيًا. لا يمكن التراجع عن هذا الإجراء.`
            : ""
        }
        confirmText="تأكيد الحذف النهائي"
      />
    </>
  );
}
