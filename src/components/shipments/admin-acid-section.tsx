"use client";

/**
 * Admin ACID Management Section (Step 7)
 *
 * Back-office panel for staff to manage the internal OUT ACID workflow:
 *  - View ACID processing stage in workflow timeline
 *  - Start processing ('pending' -> 'processing')
 *  - Enter and issue official ACID number ('processing' -> 'issued')
 *  - Mark processing as failed with mandatory reason ('failed')
 *  - Restart processing from failed state
 *  - Immutable locked state once issued
 *  - Audit trail history timeline
 */

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal, StageSectionSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import {
  adminStartAcidProcessingAction,
  adminIssueAcidAction,
  adminCorrectAcidAction,
  adminFailAcidAction,
} from "@/lib/shipments/acid-actions";
import { validateAcidNumber, isValidAcidNumber } from "@/lib/shipments/acid-validation";
import type {
  Shipment,
  ShipmentAcid,
  ShipmentAcidHistoryItem,
} from "@/types";
import { ACID_STATUS_LABELS, ACID_ACTION_LABELS } from "@/types";

interface AdminAcidSectionProps {
  shipment: Shipment;
  acid: ShipmentAcid | null;
  acidHistory?: ShipmentAcidHistoryItem[];
  isLoading?: boolean;
}

export function AdminAcidSection({
  shipment,
  acid,
  acidHistory = [],
  isLoading = false,
}: AdminAcidSectionProps) {
  const router = useRouter();
  const toast = useToast();

  // Issue Form State
  const [acidFieldError, setAcidFieldError] = useState<string | null>(null);
  const [acidNumberInput, setAcidNumberInput] = useState(acid?.acid_number || "");
  const [showCorrectForm, setShowCorrectForm] = useState(
    Boolean(acid?.status === "issued" && acid?.acid_number && !isValidAcidNumber(acid.acid_number)),
  );
  const [correctReason, setCorrectReason] = useState("");
  const [issueNotes, setIssueNotes] = useState("");
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  // Start Processing State
  const [isSubmittingStart, setIsSubmittingStart] = useState(false);

  // Failure Modal / Form State
  const [isFailModalOpen, setIsFailModalOpen] = useState(false);
  const [failReason, setFailReason] = useState("");
  const [isSubmittingFail, setIsSubmittingFail] = useState(false);

  // Feedback State
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [copiedNumber, setCopiedNumber] = useState(false);

  const currentStatus = acid?.status || (shipment.status === "acid_processing" ? "pending" : null);
  const isIssued = currentStatus === "issued";
  const isProcessing = currentStatus === "processing";
  const isPending = currentStatus === "pending";
  const isFailed = currentStatus === "failed";

  // Check if shipment is at or past ACID stage
  const isEligibleStage =
    shipment.status === "acid_processing" ||
    shipment.status === "acid_issued" ||
    shipment.status === "invoice_approved" ||
    Boolean(acid);

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  if (!isEligibleStage) {
    return null;
  }

  // 1. Handle Start Processing
  const handleStartProcessing = async () => {
    setIsSubmittingStart(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);

    try {
      const res = await adminStartAcidProcessingAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر بدء معالجة ACID.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم بدء معالجة ACID بنجاح.");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء بدء المعالجة.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingStart(false);
    }
  };

  // 2. Handle Issue ACID
  const handleIssueAcid = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAcidNumber(acidNumberInput);
    if (!validation.valid) {
      setAcidFieldError(validation.error);
      setActionError(validation.error);
      toast.error(validation.error);
      return;
    }
    setAcidFieldError(null);
    const cleanNumber = validation.value;

    setIsSubmittingIssue(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("acid_number", cleanNumber);
    if (issueNotes.trim()) {
      formData.append("notes", issueNotes.trim());
    }

    try {
      const res = await adminIssueAcidAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر تسجيل وإصدار رقم ACID.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم تسجيل وإصدار رقم ACID بنجاح.");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تسجيل رقم ACID.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const handleCorrectAcid = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAcidNumber(acidNumberInput);
    if (!validation.valid) {
      setAcidFieldError(validation.error);
      setActionError(validation.error);
      toast.error(validation.error);
      return;
    }
    setAcidFieldError(null);
    setIsSubmittingIssue(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("acid_number", validation.value);
    if (correctReason.trim()) formData.append("reason", correctReason.trim());

    try {
      const res = await adminCorrectAcidAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر تصحيح رقم ACID.";
        setAcidFieldError(msg);
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم تصحيح رقم ACID بنجاح.");
        setShowCorrectForm(false);
        setCorrectReason("");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تصحيح رقم ACID.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  // 3. Handle Mark as Failed
  const handleMarkFailed = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = failReason.trim();

    if (!cleanReason) {
      const msg = "يرجى توضيح سبب تعثر العملية بالتفصيل.";
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setIsSubmittingFail(true);
    setActionError(null);
    setActionSuccess(null);

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("reason", cleanReason);

    try {
      const res = await adminFailAcidAction(formData);
      if (!res.success) {
        const msg = res.error || "تعذر تسجيل حالة التعثر.";
        setActionError(msg);
        toast.error(msg);
      } else {
        toast.success(res.message || "تم تسجيل حالة التعثر.");
        setIsFailModalOpen(false);
        setFailReason("");
        router.refresh();
      }
    } catch (err) {
      const msg = formatActionErrorAr(err, "حدث خطأ غير متوقع أثناء تسجيل حالة التعثر.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingFail(false);
    }
  };

  // Copy ACID number to clipboard
  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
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
              width: "42px",
              height: "42px",
              borderRadius: "var(--radius-md)",
              backgroundColor: isIssued
                ? "var(--color-success-bg)"
                : isProcessing
                ? "var(--color-purple-bg)"
                : isFailed
                ? "var(--color-danger-bg)"
                : "var(--color-warning-bg)",
              color: isIssued
                ? "var(--color-success)"
                : isProcessing
                ? "var(--color-purple)"
                : isFailed
                ? "var(--color-danger)"
                : "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DynamicIcon
              name={isIssued ? "CheckCircle" : isProcessing ? "Loader" : isFailed ? "AlertTriangle" : "FileText"}
              size={22}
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
                إدارة رقم ACID (ACID Workflow)
              </h2>
              {currentStatus && (
                <span
                  style={{
                    padding: "0.2rem 0.625rem",
                    borderRadius: "var(--radius-full)",
                    fontSize: "var(--font-size-xs)",
                    fontWeight: "var(--font-weight-medium)",
                    backgroundColor: isIssued
                      ? "var(--color-success-bg)"
                      : isProcessing
                      ? "var(--color-purple-bg)"
                      : isFailed
                      ? "var(--color-danger-bg)"
                      : "var(--color-warning-bg)",
                    color: isIssued
                      ? "var(--color-success)"
                      : isProcessing
                      ? "var(--color-purple)"
                      : isFailed
                      ? "var(--color-danger)"
                      : "var(--color-warning)",
                    border: isIssued
                      ? "1px solid var(--color-success-border)"
                      : isProcessing
                      ? "1px solid var(--color-purple-border)"
                      : isFailed
                      ? "1px solid var(--color-danger-border)"
                      : "1px solid var(--color-warning-border)",
                  }}
                >
                  {ACID_STATUS_LABELS[currentStatus] || currentStatus}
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
              نظام إدارة وتسجيل الرقم الجمركي المبدئي (ACID) للشحنة قبل الشحن
            </p>
          </div>
        </div>

        {/* Locked state indicator if issued */}
        {isIssued && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.375rem",
              padding: "0.375rem 0.75rem",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--color-surface-subtle)",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-secondary)",
              border: "1px solid var(--color-border-strong)",
            }}
          >
            <DynamicIcon name="Lock" size={14} />
            <span>السجل معتمد ومقفل</span>
          </div>
        )}
      </div>

      {/* Visual Workflow Stage Indicators (Section 18) */}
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
          مراحل الشحنة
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

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 2 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              التسعير
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 3 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              موافقة العميل
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 4 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              اعتماد الفاتورة
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 5: ACID */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.375rem",
              padding: "0.25rem 0.5rem",
              backgroundColor: isIssued ? "var(--color-success-bg)" : "var(--color-purple-bg)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {isIssued ? (
              <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            ) : (
              <span style={{ color: "var(--color-purple)", fontWeight: "bold" }}>●</span>
            )}
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "var(--font-weight-bold)",
                color: isIssued ? "var(--color-success)" : "var(--color-purple)",
              }}
            >
              {isIssued ? "تم إصدار ACID" : "معالجة ACID"}
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 6 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-text-muted)" }}>○</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
              المرحلة التالية
            </span>
          </div>
        </div>
      </div>

      {/* Messages */}
      {actionError && (
        <div
          style={{
            padding: "0.875rem 1rem",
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
            padding: "0.875rem 1rem",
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

      {/* State 1: PENDING */}
      {isPending && (
        <div
          style={{
            padding: "1.5rem",
            backgroundColor: "var(--color-surface-raised)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem" }}>
            <div
              style={{
                color: "var(--color-warning)",
                marginTop: "0.125rem",
              }}
            >
              <DynamicIcon name="Clock" size={20} />
            </div>
            <div>
              <h3
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-semibold)",
                  margin: "0 0 0.25rem 0",
                  color: "var(--color-text-primary)",
                }}
              >
                حالة ACID: بانتظار المعالجة
              </h3>
              <p
                style={{
                  fontSize: "var(--font-size-sm)",
                  color: "var(--color-text-secondary)",
                  margin: 0,
                  lineHeight: 1.5,
                }}
              >
                تم اعتماد الفاتورة المبدئية لهذه الشحنة. يمكنك الآن بدء معالجة وتجهيز إجراءات استخراج رقم ACID من خلال فريق العمل.
              </p>
            </div>
          </div>

          <div className="ship-row--end mt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleStartProcessing}
              isLoading={isSubmittingStart}
              disabled={isSubmittingStart}
            >
              <DynamicIcon name="ArrowRight" size={16} />
              <span>{isSubmittingStart ? "جاري البدء..." : "بدء معالجة ACID"}</span>
            </Button>
          </div>
        </div>
      )}

      {/* State 2: PROCESSING */}
      {isProcessing && (
          <div
            style={{
              padding: "1.5rem",
              backgroundColor: "var(--color-purple-bg)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-purple-border)",
              display: "flex",
              flexDirection: "column",
              gap: "1.25rem",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "0.75rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <div
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "50%",
                    backgroundColor: "var(--color-purple)",
                    boxShadow: "0 0 0 4px var(--color-purple-border)",
                  }}
                />
                <span
                  style={{
                    fontSize: "var(--font-size-base)",
                    fontWeight: "var(--font-weight-bold)",
                    color: "var(--color-purple)",
                  }}
                >
                  جاري معالجة واستخراج رقم ACID
                </span>
              </div>

              <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                {acid?.updated_by_name && (
                  <span>تم بدء المعالجة بواسطة: <strong>{acid.updated_by_name}</strong> • </span>
                )}
                {acid?.updated_at && (
                  <span>آخر تحديث: {formatDateAr(acid.updated_at)}</span>
                )}
              </div>
            </div>

            <p
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-secondary)",
                margin: 0,
                lineHeight: 1.5,
              }}
            >
              عند استلام رقم ACID الصادر، أدخل الرقم في الحقل أدناه لاعتماده وتثبيته في النظام والانتقال إلى المرحلة التالية.
            </p>

            {/* Issue Form */}
            <form
              noValidate
              onSubmit={handleIssueAcid}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
                backgroundColor: "var(--color-surface)",
                padding: "1.25rem",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
              }}
            >
              <div>
                <label
                  htmlFor="acid_number_input"
                  style={{
                    display: "block",
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-semibold)",
                    color: "var(--color-text-primary)",
                    marginBottom: "0.375rem",
                  }}
                >
                  رقم ACID الصادر <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <input
                  id="acid_number_input"
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={19}
                  value={acidNumberInput}
                  onChange={(e) => {
                    setAcidNumberInput(e.target.value);
                    if (acidFieldError) setAcidFieldError(null);
                  }}
                  placeholder="مثال: 4612345678901234567"
                  disabled={isSubmittingIssue}
                  aria-invalid={Boolean(acidFieldError)}
                  className={acidFieldError ? "ship-input ship-input--mono ship-input--error" : "ship-input ship-input--mono"}
                />
                {acidFieldError && (
                  <p
                    role="alert"
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-danger)",
                      fontWeight: 600,
                      marginTop: "0.375rem",
                      marginBottom: 0,
                    }}
                  >
                    {acidFieldError}
                  </p>
                )}
                <span
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-muted)",
                    display: "block",
                    marginTop: "0.25rem",
                  }}
                >
                  تأكد من صحة الرقم بالكامل، حيث يتم قفل السجل تلقائياً بعد التسجيل.
                </span>
              </div>

              <div>
                <label
                  htmlFor="issue_notes_input"
                  style={{
                    display: "block",
                    fontSize: "var(--font-size-xs)",
                    fontWeight: "var(--font-weight-medium)",
                    color: "var(--color-text-secondary)",
                  marginBottom: "0.375rem",
                }}
              >
                ملاحظات داخلية (اختياري)
              </label>
              <input
                id="issue_notes_input"
                type="text"
                value={issueNotes}
                onChange={(e) => setIssueNotes(e.target.value)}
                placeholder="أية ملاحظات إجرائية تخص إصدار هذا الرقم..."
                disabled={isSubmittingIssue}
                className="ship-input"
              />
            </div>

            <div className="ship-row--between ship-row--wrap mt-2">
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setIsFailModalOpen(true)}
                disabled={isSubmittingIssue}
              >
                <DynamicIcon name="AlertTriangle" size={14} />
                <span>تسجيل تعثر العملية</span>
              </Button>

              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isSubmittingIssue}
                disabled={isSubmittingIssue || !acidNumberInput.trim()}
              >
                <DynamicIcon name="CheckCircle" size={16} />
                <span>{isSubmittingIssue ? "جاري التسجيل..." : "تسجيل ACID"}</span>
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* State 3: ISSUED (Locked & Read-only, Section 10 & 18) */}
      {isIssued && (
        <div
          style={{
            padding: "1.75rem",
            backgroundColor: "var(--color-success-bg)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-success-border)",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-success)",
                  color: "var(--color-text-inverse)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "14px",
                }}
              >
                ✓
              </div>
              <span
                style={{
                  fontSize: "var(--font-size-lg)",
                  fontWeight: "var(--font-weight-bold)",
                  color: "var(--color-success)",
                }}
              >
                تم إصدار ACID بنجاح ✅
              </span>
            </div>

            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
              {acid?.issued_at && (
                <span>تاريخ الإصدار: <strong>{formatDateAr(acid.issued_at)}</strong></span>
              )}
            </div>
          </div>

          {/* ACID Display Box */}
          <div
            style={{
              padding: "1.25rem 1.5rem",
              backgroundColor: "var(--color-surface)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-success-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-muted)",
                  display: "block",
                  marginBottom: "0.25rem",
                }}
              >
                رقم ACID المعتمد:
              </span>
                <span
                  dir="ltr"
                  style={{
                    fontSize: "var(--font-size-2xl)",
                    fontFamily: "var(--font-family-mono)",
                    fontWeight: "var(--font-weight-bold)",
                    letterSpacing: "0.08em",
                    color: acid?.acid_number && !isValidAcidNumber(acid.acid_number) ? "var(--color-danger)" : "var(--color-text-primary)",
                  }}
                >
                  {acid?.acid_number}
                </span>
                {acid?.acid_number && !isValidAcidNumber(acid.acid_number) && (
                  <span
                    style={{
                      display: "inline-block",
                      marginInlineStart: "0.5rem",
                      fontSize: "var(--font-size-xs)",
                      fontWeight: 700,
                      color: "var(--color-text-inverse)",
                      backgroundColor: "var(--color-danger)",
                      padding: "0.15rem 0.5rem",
                      borderRadius: "999px",
                    }}
                  >
                    رقم غير صالح
                  </span>
                )}
              </div>

              <div className="ship-row--tight ship-row--wrap">
                {acid?.acid_number && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleCopy(acid.acid_number!)}
                  >
                    <DynamicIcon name={copiedNumber ? "Check" : "Copy"} size={14} />
                    <span>{copiedNumber ? "تم النسخ بنجاح!" : "نسخ الرقم"}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCorrectForm((prev) => !prev)}
                >
                  <DynamicIcon name="Edit" size={14} />
                  <span>{showCorrectForm ? "إخفاء التصحيح" : "تصحيح رقم ACID"}</span>
                </Button>
              </div>
            </div>

            {showCorrectForm && (
              <form
                noValidate
                onSubmit={handleCorrectAcid}
                style={{
                  marginTop: "1rem",
                  padding: "1rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <label htmlFor="correct_acid_number_input" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: 700, marginBottom: "0.25rem" }}>
                    رقم ACID المصحح (19 رقمًا):
                  </label>
                  <input
                    id="correct_acid_number_input"
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={19}
                    value={acidNumberInput}
                    onChange={(e) => {
                      setAcidNumberInput(e.target.value);
                      if (acidFieldError) setAcidFieldError(null);
                    }}
                    placeholder="1234567890123456789"
                    className={acidFieldError ? "ship-input ship-input--mono ship-input--error" : "ship-input ship-input--mono"}
                  />
                  {acidFieldError && (
                    <p role="alert" style={{ color: "var(--color-danger)", fontSize: "var(--font-size-xs)", fontWeight: 600, marginTop: "0.25rem", marginBottom: 0 }}>
                      {acidFieldError}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="correct_acid_reason" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: 600, marginBottom: "0.25rem" }}>
                    سبب التصحيح (يُسجل في سجل التدقيق):
                  </label>
                  <input
                    id="correct_acid_reason"
                    type="text"
                    value={correctReason}
                    onChange={(e) => setCorrectReason(e.target.value)}
                    placeholder="مثال: تصحيح رقم غير مكتمل إلى 19 رقمًا"
                    className="ship-input"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isSubmittingIssue}
                  disabled={isSubmittingIssue}
                  style={{ alignSelf: "flex-start" }}
                >
                  {isSubmittingIssue ? "جاري الحفظ..." : "حفظ التصحيح وتوثيقه"}
                </Button>
              </form>
            )}

          {/* Notes or Issuer Details */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1rem",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-secondary)",
            }}
          >
            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>
                مسجل بواسطة:
              </span>
              <strong>{acid?.updated_by_name || acid?.created_by_name || "مسؤول النظام"}</strong>
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>
                حالة القيد:
              </span>
              <strong style={{ color: "var(--color-success)" }}>مقفل ومحمي من التعديل المباشر</strong>
            </div>

            {acid?.notes && (
              <div style={{ gridColumn: "1 / -1" }}>
                <span style={{ color: "var(--color-text-muted)", display: "block" }}>
                  ملاحظات:
                </span>
                <span>{acid.notes}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* State 4: FAILED (Section 23) */}
      {isFailed && (
        <div
          style={{
            padding: "1.5rem",
            backgroundColor: "var(--color-danger-bg)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-danger-border)",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem" }}>
            <div style={{ color: "var(--color-danger)", marginTop: "0.125rem" }}>
              <DynamicIcon name="AlertTriangle" size={22} />
            </div>
            <div>
              <h3
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-bold)",
                  margin: "0 0 0.25rem 0",
                  color: "var(--color-danger)",
                }}
              >
                فشل في معالجة ACID
              </h3>
              <p
                style={{
                  fontSize: "var(--font-size-sm)",
                  color: "var(--color-text-secondary)",
                  margin: 0,
                  lineHeight: 1.5,
                }}
              >
                سبب التعثر: <strong>{acid?.notes || "تعذر إكمال إصدار ACID."}</strong>
              </p>
              <div
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-muted)",
                  marginTop: "0.5rem",
                }}
              >
                {acid?.updated_by_name && <span>سجل بواسطة: {acid.updated_by_name} • </span>}
                {acid?.updated_at && <span>بتاريخ: {formatDateAr(acid.updated_at)}</span>}
              </div>
            </div>
          </div>

          <div className="ship-row--end mt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleStartProcessing}
              isLoading={isSubmittingStart}
              disabled={isSubmittingStart}
            >
              <DynamicIcon name="RefreshCw" size={16} />
              <span>{isSubmittingStart ? "جاري إعادة البدء..." : "إعادة معالجة ACID"}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Mark Failed Modal */}
      <Modal
        isOpen={isFailModalOpen}
        onClose={() => setIsFailModalOpen(false)}
        size="sm"
        headerVariant="light"
        preventClose={isSubmittingFail}
        badge={<DynamicIcon name="AlertTriangle" size={18} />}
        title="تسجيل تعثر معالجة ACID"
      >
        <p className="ship-section-subtitle">
          يرجى ذكر سبب التعثر أو المشكلة التي واجهت العملية حتى يتسنى للفريق متابعتها وحلها.
        </p>

        <form noValidate onSubmit={handleMarkFailed} className="ship-stack ship-stack--md">
          <div className="ship-field">
            <label htmlFor="fail_reason_input" className="ship-label">
              سبب التعثر *
            </label>
            <textarea
              id="fail_reason_input"
              rows={3}
              value={failReason}
              onChange={(e) => setFailReason(e.target.value)}
              placeholder="اكتب سبب المشكلة بوضوح..."
              disabled={isSubmittingFail}
              required
              className="ship-textarea"
            />
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setIsFailModalOpen(false)}
              disabled={isSubmittingFail}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              disabled={!failReason.trim()}
              isLoading={isSubmittingFail}
            >
              {isSubmittingFail ? "جاري الحفظ..." : "تأكيد التعثر"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Audit History Timeline (Section 14) */}
      {acidHistory && acidHistory.length > 0 && (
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
              سجل التدقيق لمراحل ACID (Audit Trail)
            </h4>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {acidHistory.map((item) => (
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
                        item.action === "issued"
                          ? "var(--color-success)"
                          : item.action === "failed"
                          ? "var(--color-danger)"
                          : "var(--color-text-primary)",
                    }}
                  >
                    {ACID_ACTION_LABELS[item.action] || item.action}
                  </span>
                  {item.acid_number && (
                    <span
                      dir="ltr"
                      style={{
                        fontFamily: "var(--font-family-mono)",
                        fontWeight: "bold",
                        backgroundColor: "var(--color-success-bg)",
                        color: "var(--color-success)",
                        padding: "0.1rem 0.375rem",
                        borderRadius: "4px",
                      }}
                    >
                      {item.acid_number}
                    </span>
                  )}
                  {item.notes && (
                    <span style={{ color: "var(--color-text-secondary)" }}>
                      ({item.notes})
                    </span>
                  )}
                </div>

                <div style={{ color: "var(--color-text-muted)" }}>
                  <span>بواسطة: {item.performed_by_name || "النظام"}</span>
                  <span style={{ margin: "0 0.375rem" }}>•</span>
                  <span>{formatDateAr(item.performed_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
