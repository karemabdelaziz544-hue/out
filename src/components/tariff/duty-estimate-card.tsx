"use client";

import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import type { DutyEstimateWarning, ShipmentDutyEstimate } from "@/types";

export interface DutyEstimateCardData {
  hs_code: string | null;
  hs_description_ar: string | null;
  classification_status: "confirmed" | "pending_review";
  goods_value: number;
  goods_currency: string;
  fx_rate: number;
  fx_rate_date: string;
  freight_amount: number | null;
  insurance_amount: number | null;
  cif_egp: number;
  net_weight_kg: number | null;
  duty_rate_text: string | null;
  duty_amount: number;
  schedule_tax_rate_text: string | null;
  schedule_tax_note?: string | null;
  schedule_tax_amount: number;
  vat_rate_text?: string | null;
  vat_rate_pct: number;
  vat_amount: number;
  chamber_fee_text?: string | null;
  chamber_fee_amount: number;
  health_insurance_text?: string | null;
  health_insurance_amount: number;
  withholding_1pct_amount: number;
  service_fees_min: number;
  service_fees_max: number;
  total_estimated_cash_at_release: number;
  total_estimated_cost: number;
  origin_country: string | null;
  origin_country_code?: string | null;
  notes?: string | null;
}

interface DutyEstimateCardProps {
  estimate: ShipmentDutyEstimate | DutyEstimateCardData;
  warnings?: DutyEstimateWarning[];
  canEdit?: boolean;
  onEditClick?: () => void;
  title?: string;
}

function fmtEgp(n: number): string {
  return `${Number(n || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ج.م`;
}

function fmtMoney(n: number, currency: string): string {
  return `${Number(n || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export function DutyEstimateCard({
  estimate,
  warnings = [],
  canEdit = false,
  onEditClick,
  title = "التقدير الجمركي الاسترشادي",
}: DutyEstimateCardProps) {
  const isPendingReview = estimate.classification_status === "pending_review";
  const linkedLine = "tariff_line" in estimate ? estimate.tariff_line : null;
  const scheduleNote =
    ("schedule_tax_note" in estimate ? estimate.schedule_tax_note : null) ??
    linkedLine?.schedule_tax_note ??
    null;
  const vatRateText =
    ("vat_rate_text" in estimate ? estimate.vat_rate_text : null) ??
    linkedLine?.vat_rate_text ??
    null;
  const chamberText =
    ("chamber_fee_text" in estimate ? estimate.chamber_fee_text : null) ??
    linkedLine?.chamber_fee_text ??
    null;
  const healthText =
    ("health_insurance_text" in estimate ? estimate.health_insurance_text : null) ??
    linkedLine?.health_insurance_text ??
    null;

  return (
    <section
      className="ship-card ship-stack ship-stack--md"
      dir="rtl"
      aria-label={title}
      style={{
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
      }}
    >
      {/* Header */}
      <div className="ship-row ship-row--between ship-row--wrap">
        <div className="ship-row" style={{ gap: "0.65rem" }}>
          <div className="ship-icon-box ship-icon-box--accent">
            <DynamicIcon name="Calculator" size={18} />
          </div>
          <div>
            <h3 className="ship-section-title" style={{ margin: 0 }}>
              {title}
            </h3>
            <p className="ship-label-muted" style={{ margin: 0 }}>
              حساب تقديري للرسوم الجمركية وضريبة القيمة المضافة
            </p>
          </div>
        </div>

        <div className="ship-row ship-row--wrap" style={{ gap: "0.5rem" }}>
          <span
            className="ship-badge"
            style={{
              backgroundColor: isPendingReview
                ? "var(--color-warning-bg)"
                : "var(--color-success-bg)",
              color: isPendingReview ? "var(--color-warning)" : "var(--color-success)",
              border: `1px solid ${
                isPendingReview
                  ? "var(--color-warning-border)"
                  : "var(--color-success-border)"
              }`,
            }}
          >
            {isPendingReview ? "بانتظار مراجعة البند (مش عارف الصنف)" : "بند تعريفة محدد"}
          </span>

          {canEdit && onEditClick && (
            <Button type="button" variant="secondary" size="sm" onClick={onEditClick}>
              <DynamicIcon name="RotateCw" size={14} />
              <span>تعديل التقدير</span>
            </Button>
          )}
        </div>
      </div>

      {/* HS Code & Description */}
      <div
        className="ship-card--subtle"
        style={{
          padding: "var(--space-3) var(--space-4)",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--color-surface-raised)",
        }}
      >
        <div className="ship-row ship-row--between ship-row--wrap" style={{ gap: "0.5rem" }}>
          <span className="ship-label-muted">البند الجمركي (HS Code)</span>
          {estimate.hs_code ? (
            <strong
              dir="ltr"
              className="ship-ltr"
              style={{
                fontFamily: "var(--font-family-mono)",
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
              }}
            >
              {estimate.hs_code}
            </strong>
          ) : (
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-warning)",
                fontWeight: 700,
              }}
            >
              قيد التحديد الجمركي
            </span>
          )}
        </div>
        {estimate.hs_description_ar && (
          <p
            style={{
              margin: "0.35rem 0 0",
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-primary)",
              fontWeight: 600,
              lineHeight: 1.5,
            }}
          >
            {estimate.hs_description_ar}
          </p>
        )}
      </div>

      {/* Inputs Summary */}
      <div className="ship-grid ship-grid--3">
        <div
          style={{
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
          }}
        >
          <span className="ship-label-muted" style={{ display: "block" }}>
            قيمة البضاعة
          </span>
          <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
            {fmtMoney(estimate.goods_value, estimate.goods_currency)}
          </strong>
        </div>

        <div
          style={{
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
          }}
        >
          <span className="ship-label-muted" style={{ display: "block" }}>
            الشحن + التأمين
          </span>
          <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
            {fmtMoney(
              (estimate.freight_amount || 0) + (estimate.insurance_amount || 0),
              estimate.goods_currency,
            )}
          </strong>
        </div>

        <div
          style={{
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
          }}
        >
          <span className="ship-label-muted" style={{ display: "block" }}>
            سعر الصرف ({estimate.fx_rate_date})
          </span>
          <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
            {estimate.fx_rate} EGP
          </strong>
        </div>
      </div>

      {(estimate.origin_country || estimate.origin_country_code || estimate.net_weight_kg != null) && (
        <div
          className="ship-row ship-row--wrap"
          style={{ gap: "1rem", fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}
        >
          {(estimate.origin_country || estimate.origin_country_code) && (
            <span>
              بلد المنشأ:{" "}
              <strong style={{ color: "var(--color-text-primary)" }}>
                {estimate.origin_country || "—"}
                {estimate.origin_country_code ? (
                  <span dir="ltr" className="ship-ltr" style={{ marginInlineStart: "0.35rem" }}>
                    ({estimate.origin_country_code})
                  </span>
                ) : null}
              </strong>
            </span>
          )}
          {estimate.net_weight_kg != null && (
            <span>
              الوزن الصافي:{" "}
              <strong style={{ color: "var(--color-text-primary)" }}>
                {estimate.net_weight_kg} كجم
              </strong>
            </span>
          )}
        </div>
      )}

      {/* Breakdown Table */}
      <div
        style={{
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          overflow: "hidden",
        }}
      >
        <div
          className="ship-row ship-row--between"
          style={{
            padding: "var(--space-3) var(--space-4)",
            backgroundColor: "var(--color-surface-raised)",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-sm)", fontWeight: 700 }}>
            القيمة للأغراض الجمركية (CIF بالجنيه)
          </span>
          <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
            {fmtEgp(estimate.cif_egp)}
          </strong>
        </div>

        <div style={{ padding: "var(--space-3) var(--space-4)" }} className="ship-stack ship-stack--sm">
          <div className="ship-row ship-row--between">
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
              رسم الوارد الجمركي ({estimate.duty_rate_text || "غير محدد"})
            </span>
            <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
              {fmtEgp(estimate.duty_amount)}
            </strong>
          </div>

          {(estimate.schedule_tax_amount > 0 || estimate.schedule_tax_rate_text) && (
            <div className="ship-row ship-row--between">
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                ضريبة الجدول ({estimate.schedule_tax_rate_text || "0%"}
                {scheduleNote ? ` — ${scheduleNote}` : ""})
              </span>
              <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
                {fmtEgp(estimate.schedule_tax_amount)}
              </strong>
            </div>
          )}

          <div className="ship-row ship-row--between">
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
              ضريبة القيمة المضافة ({vatRateText || `${estimate.vat_rate_pct}%`})
            </span>
            <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
              {fmtEgp(estimate.vat_amount)}
            </strong>
          </div>

          {(estimate.chamber_fee_amount > 0 || chamberText) && (
            <div className="ship-row ship-row--between">
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                رسم الغرفة التجارية {chamberText ? `(${chamberText})` : ""}
              </span>
              <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
                {fmtEgp(estimate.chamber_fee_amount)}
              </strong>
            </div>
          )}

          {(estimate.health_insurance_amount > 0 || healthText) && (
            <div className="ship-row ship-row--between">
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                مساهمة التأمين الصحي الشامل {healthText ? `(${healthText})` : ""}
              </span>
              <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-sm)" }}>
                {fmtEgp(estimate.health_insurance_amount)}
              </strong>
            </div>
          )}

          <div
            className="ship-row ship-row--between"
            style={{
              paddingTop: "var(--space-2)",
              borderTop: "1px dashed var(--color-border)",
            }}
          >
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
              خصم من المنبع 1% أرباح تجارية (رصيد ضريبي يُخصم من ضريبة دخلك)
            </span>
            <strong
              dir="ltr"
              className="ship-ltr"
              style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}
            >
              {fmtEgp(estimate.withholding_1pct_amount)}
            </strong>
          </div>
        </div>
      </div>

      {/* Summary Totals */}
      <div className="ship-grid ship-grid--2">
        <div
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-accent-subtle)",
            border: "1px solid var(--color-accent-border)",
          }}
        >
          <span className="ship-label-muted" style={{ display: "block", color: "var(--color-accent-ink)" }}>
            إجمالي الكاش التقديري عند الإفراج (شامل 1% أرباح تجارية)
          </span>
          <strong
            dir="ltr"
            className="ship-ltr"
            style={{
              display: "block",
              marginTop: "0.25rem",
              fontSize: "var(--font-size-lg)",
              fontWeight: 800,
              color: "var(--color-text-primary)",
            }}
          >
            {fmtEgp(estimate.total_estimated_cash_at_release)}
          </strong>
        </div>

        <div
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-surface-raised)",
            border: "1px solid var(--color-border)",
          }}
        >
          <span className="ship-label-muted" style={{ display: "block" }}>
            صافي التكلفة التقديرية (بدون 1% المستردة ضريبيًا)
          </span>
          <strong
            dir="ltr"
            className="ship-ltr"
            style={{
              display: "block",
              marginTop: "0.25rem",
              fontSize: "var(--font-size-lg)",
              fontWeight: 800,
              color: "var(--color-text-primary)",
            }}
          >
            {fmtEgp(estimate.total_estimated_cost)}
          </strong>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-muted)",
              display: "block",
              marginTop: "0.25rem",
            }}
          >
            + نطاق رسوم ثابتة ومصاريف إدارية:{" "}
            <span dir="ltr" className="ship-ltr">
              {estimate.service_fees_min.toLocaleString("ar-EG")} –{" "}
              {estimate.service_fees_max.toLocaleString("ar-EG")} ج.م
            </span>
          </span>
        </div>
      </div>

      {/* Calculation Warnings */}
      {warnings.length > 0 && (
        <div
          role="status"
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-warning-bg)",
            border: "1px solid var(--color-warning-border)",
            color: "var(--color-warning)",
            fontSize: "var(--font-size-xs)",
          }}
        >
          <ul style={{ margin: 0, paddingInlineStart: "1.1rem" }}>
            {warnings.map((w, idx) => (
              <li key={`${w.code}-${idx}`}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Mandatory Disclaimer */}
      <div
        style={{
          padding: "var(--space-3) var(--space-4)",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--color-surface-raised)",
          border: "1px solid var(--color-border)",
          fontSize: "var(--font-size-xs)",
          color: "var(--color-text-secondary)",
          lineHeight: 1.6,
        }}
      >
        <strong style={{ color: "var(--color-text-primary)" }}>تنويه هام (تقديري):</strong>{" "}
        هذا الحساب <strong>تقديري</strong> للاسترشاد فقط ولا يُعد مطالبة جمركية نهائية؛ إذ تتحدد
        القيمة النهائية فعليًا عند الإفراج بناءً على <strong>التصنيف الجمركي</strong> المعتمد،
        و<strong>التقييم الجمركي</strong>، و<strong>بلد المنشأ</strong> (ومدى انطباق الاتفاقيات
        التفضيلية)، و<strong>سعر الصرف المعلن من البنك المركزي المصري في يوم تسجيل البيان
        الجمركي</strong>.
      </div>
    </section>
  );
}
