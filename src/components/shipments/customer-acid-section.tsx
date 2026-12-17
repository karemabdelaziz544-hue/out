"use client";

/**
 * Customer ACID Section (Step 7)
 *
 * Dedicated section in the customer shipment details view:
 *  - Displays visual 5-step clearance progress timeline
 *  - Shows current ACID stage (pending, processing, issued, failed)
 *  - Prominently showcases the verified ACID number when issued with quick copy
 *  - Strictly read-only for customer with zero mutation capabilities
 */

import React, { useState } from "react";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { formatDateAr } from "@/lib/utils";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import type { Shipment, ShipmentAcid } from "@/types";
import { ACID_STATUS_LABELS } from "@/types";

interface CustomerAcidSectionProps {
  shipment: Shipment;
  acid?: ShipmentAcid | null;
  isLoading?: boolean;
}

export function CustomerAcidSection({
  shipment,
  acid = null,
  isLoading = false,
}: CustomerAcidSectionProps) {
  const [copied, setCopied] = useState(false);

  // If shipment has acid record attached on shipment object, use it as fallback
  const acidRecord = acid || shipment.acid || null;

  // Determine stage eligibility:
  // Render if shipment is in invoice_approved, acid_processing, acid_issued, or has an acid record
  const isEligible =
    shipment.status === "invoice_approved" ||
    shipment.status === "acid_processing" ||
    shipment.status === "acid_issued" ||
    Boolean(acidRecord);

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  if (!isEligible) {
    return null;
  }

  const currentStatus =
    acidRecord?.status ||
    (shipment.status === "acid_issued"
      ? "issued"
      : shipment.status === "acid_processing"
      ? "processing"
      : "pending");

  const isIssued = currentStatus === "issued";
  const isProcessing = currentStatus === "processing";
  const isPending = currentStatus === "pending";
  const isFailed = currentStatus === "failed";

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
              name={
                isIssued
                  ? "CheckCircle"
                  : isProcessing
                  ? "Loader"
                  : isFailed
                  ? "AlertTriangle"
                  : "Clock"
              }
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
                الرقم الجمركي المبدئي (ACID)
              </h2>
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
            </div>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "0.25rem 0 0 0",
              }}
            >
              متابعة استخراج وإصدار رقم ACID المعتمد لشحنتك
            </p>
          </div>
        </div>
      </div>

      {/* Visual Workflow Steps (Section 19) */}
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
          مراحل معالجة طلبك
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
              تم إنشاء الطلب
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 2 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              تم التسعير
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 3 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              تمت الموافقة على التسعير
            </span>
          </div>

          <span style={{ color: "var(--color-text-muted)" }}>←</span>

          {/* Step 4 */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
            <span style={{ color: "var(--color-success)", fontWeight: "bold" }}>✓</span>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
              تم اعتماد الفاتورة المبدئية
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

      {/* Status Details */}
      {isPending && (
        <div
          style={{
            padding: "1.25rem 1.5rem",
            backgroundColor: "var(--color-warning-bg)",
            border: "1px solid var(--color-warning-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
          }}
        >
          <div style={{ color: "var(--color-warning)", marginTop: "0.125rem" }}>
            <DynamicIcon name="Clock" size={20} />
          </div>
          <div>
            <strong
              style={{
                display: "block",
                color: "var(--color-warning)",
                fontSize: "var(--font-size-sm)",
                marginBottom: "0.25rem",
              }}
            >
              بانتظار المعالجة
            </strong>
            <p
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-secondary)",
                margin: 0,
                lineHeight: 1.5,
              }}
            >
              تم اعتماد الفاتورة المبدئية بنجاح، وسيتم قريباً بدء إجراءات استخراج وتجهيز رقم الـ ACID الخاص بشحنتك بواسطة فريق العمل.
            </p>
          </div>
        </div>
      )}

      {isProcessing && (
        <div
          style={{
            padding: "1.25rem 1.5rem",
            backgroundColor: "var(--color-purple-bg)",
            border: "1px solid var(--color-purple-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
          }}
        >
          <div style={{ color: "var(--color-purple)", marginTop: "0.125rem" }}>
            <DynamicIcon name="Loader" size={20} />
          </div>
          <div>
            <strong
              style={{
                display: "block",
                color: "var(--color-purple)",
                fontSize: "var(--font-size-sm)",
                marginBottom: "0.25rem",
              }}
            >
              جاري معالجة ACID
            </strong>
            <p
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-secondary)",
                margin: 0,
                lineHeight: 1.5,
              }}
            >
              يقوم فريق العمل حالياً بإجراءات استخراج وتجهيز رقم الـ ACID لشحنتك. سيظهر الرقم هنا فور صدوره واعتماده.
            </p>
          </div>
        </div>
      )}

      {isIssued && (
        <div
          style={{
            padding: "1.5rem",
            backgroundColor: "var(--color-success-bg)",
            border: "1px solid var(--color-success-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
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
            <div>
              <strong
                style={{
                  display: "block",
                  color: "var(--color-success)",
                  fontSize: "var(--font-size-base)",
                }}
              >
                تم إصدار ACID بنجاح ✅
              </strong>
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                الرقم مسجل ومعتمد رسميًا لهذه الشحنة
              </span>
            </div>
          </div>

          {/* Large Monospace Box with Copy Button */}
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
                رقم ACID:
              </span>
              <span
                dir="ltr"
                style={{
                  fontSize: "var(--font-size-2xl)",
                  fontFamily: "var(--font-family-mono)",
                  fontWeight: "var(--font-weight-bold)",
                  letterSpacing: "0.08em",
                  color: acidRecord?.acid_number && !isValidAcidNumber(acidRecord.acid_number) ? "var(--color-danger)" : "var(--color-text-primary)",
                }}
              >
                {acidRecord?.acid_number}
              </span>
              {acidRecord?.acid_number && !isValidAcidNumber(acidRecord.acid_number) && (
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

            {acidRecord?.acid_number && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleCopy(acidRecord.acid_number!)}
              >
                <DynamicIcon name={copied ? "Check" : "Copy"} size={15} />
                <span>{copied ? "تم النسخ!" : "نسخ الرقم"}</span>
              </Button>
            )}
          </div>

          {acidRecord?.issued_at && (
            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
              <span>تاريخ الإصدار: </span>
              <strong>{formatDateAr(acidRecord.issued_at)}</strong>
            </div>
          )}
        </div>
      )}

      {isFailed && (
        <div
          style={{
            padding: "1.25rem 1.5rem",
            backgroundColor: "var(--color-danger-bg)",
            border: "1px solid var(--color-danger-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
          }}
        >
          <div style={{ color: "var(--color-danger)", marginTop: "0.125rem" }}>
            <DynamicIcon name="AlertTriangle" size={20} />
          </div>
          <div>
            <strong
              style={{
                display: "block",
                color: "var(--color-danger)",
                fontSize: "var(--font-size-sm)",
                marginBottom: "0.25rem",
              }}
            >
              حدثت مشكلة في معالجة ACID
            </strong>
            <p
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-secondary)",
                margin: 0,
                lineHeight: 1.5,
              }}
            >
              يواجه فريق العمل مسألة إجرائية في استخراج رقم ACID، وجاري المتابعة والمعالجة من قبل الإدارة لاستكمال الإجراءات بأقرب وقت.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
