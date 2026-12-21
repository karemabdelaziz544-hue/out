"use client";

/**
 * Company Document Upload / Replace Modal
 *
 * Handles file selection, client-side validation, drag-and-drop,
 * and calls the independent company document actions.
 */

import { useState, useRef } from "react";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import {
  uploadCompanyDocumentAction,
  replaceCompanyDocumentAction,
} from "@/lib/company-documents/actions";
import {
  getCairoTodayIso,
  getExpiryFieldFlag,
  parseOptionalIsoDate,
} from "@/lib/company/expiry";
import type { CompanyDocument, CompanyDocumentType } from "@/types";
import { COMPANY_DOCUMENT_TYPE_LABELS } from "@/types";

interface CompanyDocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentType: CompanyDocumentType;
  existingDocument?: CompanyDocument | null;
  onSuccess: (savedDocument?: CompanyDocument) => void;
}

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB
const ACCEPTED_EXTENSIONS = ".pdf,.jpg,.jpeg,.png,.webp";

export function CompanyDocumentUploadModal({
  isOpen,
  onClose,
  documentType,
  existingDocument,
  onSuccess,
}: CompanyDocumentUploadModalProps) {
  const toast = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [expiresAt, setExpiresAt] = useState<string>(
    existingDocument?.expires_at || "",
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const isReplace = Boolean(existingDocument);
  const docTitle = COMPANY_DOCUMENT_TYPE_LABELS[documentType] || documentType;
  const expiryFlag = getExpiryFieldFlag(expiresAt, getCairoTodayIso());

  const handleFileValidation = (file: File): boolean => {
    setErrorMessage(null);

    if (file.size > MAX_FILE_SIZE) {
      const msg = "حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت).";
      setErrorMessage(msg);
      toast.error(msg);
      return false;
    }

    const lower = file.name.toLowerCase();
    const hasValidExt = [".pdf", ".jpg", ".jpeg", ".png", ".webp"].some((ext) =>
      lower.endsWith(ext),
    );

    if (!hasValidExt) {
      const msg = "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF, JPEG, PNG, WEBP.";
      setErrorMessage(msg);
      toast.error(msg);
      return false;
    }

    return true;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && handleFileValidation(file)) {
      setSelectedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && handleFileValidation(file)) {
      setSelectedFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      const msg = "يرجى اختيار ملف أولاً.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (expiresAt.trim()) {
      const parsedExpiry = parseOptionalIsoDate(expiresAt, "تاريخ الانتهاء");
      if (!parsedExpiry.valid) {
        setErrorMessage(parsedExpiry.error);
        toast.error(parsedExpiry.error);
        return;
      }
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const formData = new FormData();
    formData.append("file", selectedFile);
    if (expiresAt.trim()) {
      formData.append("expires_at", expiresAt.trim());
    }

    try {
      let res;
      if (isReplace && existingDocument) {
        formData.append("document_id", existingDocument.id);
        res = await replaceCompanyDocumentAction(formData);
      } else {
        formData.append("document_type", documentType);
        res = await uploadCompanyDocumentAction(formData);
      }

      if (res.success) {
        toast.success(res.message || "تم حفظ المستند بنجاح وهو الآن قيد المراجعة.");
        onSuccess(res.document);
        onClose();
      } else {
        const msg = res.error || "حدث خطأ أثناء رفع المستند.";
        setErrorMessage(msg);
        toast.error(msg);
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء رفع المستند.");
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: "520px",
          width: "92%",
          borderRadius: "var(--radius-xl)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          className="modal-header"
          style={{
            padding: "1.125rem 1.25rem",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-warning-bg)",
                color: "var(--color-warning)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <DynamicIcon name={isReplace ? "RefreshCw" : "UploadCloud"} size={20} />
            </div>
            <div>
              <h3
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: 700,
                  margin: 0,
                  color: "var(--color-text-primary)",
                }}
              >
                {isReplace ? `استبدال ${docTitle}` : `رفع ${docTitle}`}
              </h3>
              <p
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-secondary)",
                  marginTop: "0.15rem",
                  margin: 0,
                }}
              >
                {isReplace
                  ? "سيتم استبدال الملف الحالي وإعادة المستند لحالة قيد المراجعة."
                  : "يرجى رفع نسخة واضحة ومحدثة للمستند."}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              background: "transparent",
              border: "none",
              cursor: isSubmitting ? "not-allowed" : "pointer",
              padding: "0.35rem",
              borderRadius: "var(--radius-md)",
              color: "var(--color-text-muted)",
            }}
          >
            <DynamicIcon name="X" size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form noValidate onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          {/* Status Message Alerts */}
          {errorMessage && (
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-danger-bg)",
                border: "1px solid var(--color-danger-border)",
                color: "var(--color-danger)",
                fontSize: "var(--font-size-xs)",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                marginBottom: "1rem",
              }}
            >
              <DynamicIcon name="AlertCircle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Drag & Drop Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: `2px dashed ${
                isDragging ? "var(--color-accent)" : selectedFile ? "var(--color-success)" : "var(--color-border)"
              }`,
              borderRadius: "var(--radius-lg)",
              padding: "2rem 1.5rem",
              textAlign: "center",
              cursor: "pointer",
              backgroundColor: isDragging
                ? "var(--color-accent-tint)"
                : selectedFile
                ? "var(--color-success-bg)"
                : "var(--color-surface-raised)",
              transition: "all 0.2s ease",
            }}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept={ACCEPTED_EXTENSIONS}
              style={{ display: "none" }}
            />

            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                backgroundColor: selectedFile ? "var(--color-success-bg)" : "var(--color-warning-bg)",
                color: selectedFile ? "var(--color-success)" : "var(--color-warning)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "0.75rem",
              }}
            >
              <DynamicIcon
                name={selectedFile ? "FileCheck" : "UploadCloud"}
                size={24}
              />
            </div>

            {selectedFile ? (
              <div>
                <p
                  style={{
                    fontWeight: 700,
                    fontSize: "var(--font-size-sm)",
                    color: "var(--color-text-primary)",
                    marginBottom: "0.25rem",
                    wordBreak: "break-all",
                  }}
                >
                  {selectedFile.name}
                </p>
                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                    margin: 0,
                  }}
                >
                  {formatFileSize(selectedFile.size)} • اضغط لاختيار ملف آخر
                </p>
              </div>
            ) : (
              <div>
                <p
                  style={{
                    fontWeight: 600,
                    fontSize: "var(--font-size-sm)",
                    color: "var(--color-text-primary)",
                    marginBottom: "0.25rem",
                  }}
                >
                  اسحب الملف هنا أو انقر للاختيار
                </p>
                <p
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                    margin: 0,
                  }}
                >
                  الحد الأقصى 20 ميجابايت (PDF, PNG, JPG, WEBP)
                </p>
              </div>
            )}
          </div>

          {/* Optional Document Expiry Date */}
          <div className="input-group" style={{ marginTop: "1rem" }}>
            <label htmlFor="company-doc-expires-at" className="input-group__label">
              تاريخ الانتهاء (اختياري)
            </label>
            <input
              id="company-doc-expires-at"
              name="expires_at"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              disabled={isSubmitting}
              className="input-group__input"
              style={{ direction: "ltr", textAlign: "right" }}
            />
            {expiryFlag && (
              <span
                role="status"
                style={{
                  fontSize: "var(--font-size-xs)",
                  fontWeight: 600,
                  color:
                    expiryFlag.state === "expired"
                      ? "var(--color-danger)"
                      : "var(--color-warning)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  marginTop: "0.25rem",
                }}
              >
                <DynamicIcon name="AlertTriangle" size={14} />
                <span>{expiryFlag.message}</span>
              </span>
            )}
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "0.75rem",
              marginTop: "1.5rem",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="btn btn--ghost btn--md"
              style={{ fontSize: "var(--font-size-sm)" }}
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={!selectedFile || isSubmitting}
              className="btn btn--primary btn--md"
              style={{
                fontSize: "var(--font-size-sm)",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              {isSubmitting ? (
                <>
                  <DynamicIcon name="RefreshCw" size={16} className="animate-spin" />
                  جاري الرفع...
                </>
              ) : (
                <>
                  <DynamicIcon name={isReplace ? "RefreshCw" : "Upload"} size={16} />
                  {isReplace ? "تأكيد الاستبدال" : "رفع المستند"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
