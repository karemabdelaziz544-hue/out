"use client";

/**
 * Document Preview Modal Component
 *
 * Secure preview modal supporting PDFs, images, and file metadata.
 * Built on the shared Modal primitive and Button variants.
 */

import { useState } from "react";
import Link from "next/link";
import { Button, Modal, Skeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { PdfInlineViewer } from "@/components/documents/pdf-inline-viewer";
import {
  isImageDocument,
  isPdfDocument,
} from "@/lib/shipments/document-validation";
import { formatDateAr } from "@/lib/utils";
import type { DocumentItem } from "@/types";

interface DocumentPreviewModalProps {
  document: DocumentItem | null;
  isOpen: boolean;
  onClose: () => void;
  isLoading?: boolean;
  showCustomerLink?: boolean;
  customerName?: string | null;
}

export function DocumentPreviewModal({
  document,
  isOpen,
  onClose,
  isLoading = false,
  showCustomerLink = false,
  customerName = null,
}: DocumentPreviewModalProps) {
  const [mediaLoadedUrl, setMediaLoadedUrl] = useState<string | null>(null);

  if (!isOpen || (!document && !isLoading)) return null;

  const isPdf = isPdfDocument({
    fileType: document?.file_type,
    fileName: document?.file_name,
    fileUrl: document?.file_url,
  });

  const isImage =
    !isPdf &&
    isImageDocument({
      fileType: document?.file_type,
      fileName: document?.file_name,
      fileUrl: document?.file_url,
    });

  const mediaReady = Boolean(document?.file_url && mediaLoadedUrl === document.file_url);

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      isLoading={isLoading || !document}
      badge={<DynamicIcon name="FileText" size={18} />}
      title={
        document?.title ? (
          <span dir="ltr" className="ship-ltr">
            {document.title}
          </span>
        ) : (
          "معاينة المستند"
        )
      }
      subtitle={
        document ? (
          <span>
            {document.document_type || "مستند عام"}
            {document.file_name ? (
              <>
                {" • "}
                <span dir="ltr" className="ship-ltr">
                  {document.file_name}
                </span>
              </>
            ) : null}
            {" • "}
            {formatDateAr(document.created_at)}
          </span>
        ) : undefined
      }
      footer={
        <div className="ship-row ship-row--between ship-row--wrap ship-grow">
          <span className="ship-muted">
            حجم الملف:{" "}
            <span dir="ltr" className="ship-ltr">{formatFileSize(document?.file_size)}</span>
          </span>

          <div className="ship-row ship-row--sm">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              إغلاق
            </Button>
            {document?.file_url && (
              <a
                href={document.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--primary btn--sm"
              >
                <DynamicIcon name="Download" size={14} />
                <span>تنزيل المستند</span>
              </a>
            )}
          </div>
        </div>
      }
    >
      {document ? (
        <div className="ship-stack ship-stack--md">
          {(() => {
            const resolvedCustomerName =
              document.customer_name || customerName || document.customer_email || null;
            if (!showCustomerLink && !resolvedCustomerName) return null;
            return (
              <div className="ship-box">
                <div className="ship-row ship-row--between ship-row--wrap">
                  <div className="ship-stack ship-stack--xs">
                    <span className="ship-muted">العميل المرتبط بالمستند</span>
                    <strong>{resolvedCustomerName || "—"}</strong>
                    {document.customer_email &&
                      resolvedCustomerName !== document.customer_email && (
                        <span dir="ltr" className="ship-muted ship-ltr">
                          {document.customer_email}
                        </span>
                      )}
                  </div>

                  {showCustomerLink && document.customer_id && (
                    <Link
                      href={`/customers/${document.customer_id}`}
                      className="btn btn--ghost btn--sm"
                    >
                      <span>عرض العميل</span>
                      <DynamicIcon name="ArrowLeft" size={14} />
                    </Link>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="ship-card ship-card--subtle ship-card--compact">
            {isPdf && document.id ? (
              <PdfInlineViewer
                documentId={document.id}
                source="shipment"
                downloadUrl={document.file_url}
                title={document.title}
                fileName={document.file_name}
                minHeight={450}
              />
            ) : document.file_url ? (
              isImage ? (
                <div className="ship-stack ship-stack--sm items-center">
                  {!mediaReady && <Skeleton className="skeleton--card" />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={document.file_url}
                    alt={document.title}
                    onLoad={() => setMediaLoadedUrl(document.file_url || null)}
                    style={{ maxWidth: "100%", maxHeight: "450px", objectFit: "contain" }}
                  />
                </div>
              ) : (
                <div className="ship-stack ship-stack--sm items-center text-center p-6">
                  <DynamicIcon name="File" size={40} />
                  <strong dir="ltr" className="ship-ltr">{document.file_name || document.title}</strong>
                  <span className="ship-muted">
                    حجم الملف:{" "}
                    <span dir="ltr" className="ship-ltr">{formatFileSize(document.file_size)}</span>
                  </span>
                </div>
              )
            ) : (
              <div className="ship-stack ship-stack--sm items-center text-center p-6">
                <DynamicIcon name="FileText" size={36} />
                <p className="ship-section-subtitle">معاينة الملف غير متاحة حالياً</p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
