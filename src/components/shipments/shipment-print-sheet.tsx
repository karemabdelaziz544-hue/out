/**
 * Shipment Print Sheet & Pure View-Model Builder
 *
 * Dedicated A4 printable summary for both Admin and Customer shipment detail pages.
 * Strictly audience-scoped:
 *  - Never accepts or renders internal notes, team assignments, or internal checklists.
 *  - Numbers mirror the exact screen values from `shipment`, `pricing`, `financialSummary`,
 *    and `dutyEstimate`.
 */

import { formatDateAr } from "@/lib/utils";
import { SHIPMENT_STATUS_LABELS } from "@/types/shipment";
import type {
  Shipment,
  ShipmentPricing,
  ShipmentDutyEstimate,
} from "@/types";
import type { ShipmentFinancialSummary } from "@/types/financial";

export type ShipmentPrintAudience = "admin" | "customer";

export interface ShipmentPrintInput {
  audience: ShipmentPrintAudience;
  shipment: Shipment;
  customerName?: string | null;
  companyName?: string | null;
  currentStageLabel: string;
  categoryLabel: string;
  acidNumber?: string | null;
  form46Number?: string | null;
  pricing?: ShipmentPricing | null;
  financialSummary?: ShipmentFinancialSummary | null;
  dutyEstimate?: ShipmentDutyEstimate | null;
  canViewFinancials?: boolean;
  printedAtIso?: string;
}

export interface ShipmentPrintField {
  label: string;
  value: string;
  ltr?: boolean;
}

export interface ShipmentPrintModel {
  audience: ShipmentPrintAudience;
  referenceNumber: string;
  statusLabel: string;
  printedAtLabel: string;
  createdAtLabel: string;
  customerName: string;
  companyName: string;
  originPort: string;
  destinationPort: string;
  goodsDescription: string;
  weightLabel: string;
  packagesLabel: string;
  currentStageLabel: string;
  categoryLabel: string;
  acidNumber: string;
  form46Number: string | null;
  supplierName: string;
  customsValueFields: ShipmentPrintField[];
  showFinancialSummary: boolean;
  financialSummary: {
    serviceFeeLabel: string;
    totalReceivableLabel: string;
    collectedLabel: string;
    outstandingLabel: string;
    assessedCustomsLabel: string | null;
  };
  /** Explicitly empty for customer safety verification */
  internalNotesIncluded: false;
  teamAssignmentsIncluded: false;
  internalChecklistsIncluded: false;
}

function formatMoney(amount: number, currency = "EGP"): string {
  return `${amount.toLocaleString("ar-EG")} ${currency}`;
}

export function buildShipmentPrintModel(
  input: ShipmentPrintInput,
): ShipmentPrintModel {
  const {
    audience,
    shipment,
    customerName,
    companyName,
    currentStageLabel,
    categoryLabel,
    acidNumber,
    form46Number,
    pricing = null,
    financialSummary = null,
    dutyEstimate = null,
    canViewFinancials = true,
    printedAtIso,
  } = input;

  const currency = financialSummary?.currency || pricing?.currency || "EGP";

  const packagesParts: string[] = [];
  if (shipment.packages_count != null) {
    packagesParts.push(shipment.packages_count.toLocaleString("ar-EG"));
  }
  if (shipment.package_type?.trim()) {
    packagesParts.push(shipment.package_type.trim());
  }

  const customsValueFields: ShipmentPrintField[] = [];
  if (dutyEstimate) {
    customsValueFields.push({
      label: "قيمة البضاعة",
      value: formatMoney(dutyEstimate.goods_value, dutyEstimate.goods_currency),
      ltr: true,
    });
    customsValueFields.push({
      label: "القيمة الجمركية (CIF)",
      value: formatMoney(dutyEstimate.cif_egp, "EGP"),
      ltr: true,
    });
    if (dutyEstimate.hs_code) {
      customsValueFields.push({
        label: "البند الجمركي (HS Code)",
        value: dutyEstimate.hs_code,
        ltr: true,
      });
    }
    customsValueFields.push({
      label: "إجمالي التقدير الجمركي عند الإفراج",
      value: formatMoney(dutyEstimate.total_estimated_cash_at_release, "EGP"),
      ltr: true,
    });
  } else if (financialSummary && financialSummary.assessed_customs_obligation > 0) {
    customsValueFields.push({
      label: "الرسوم الجمركية المقررة",
      value: formatMoney(financialSummary.assessed_customs_obligation, currency),
      ltr: true,
    });
  }

  let serviceFeeLabel = "لم يُحدد بعد";
  if (financialSummary?.has_confirmed_final_price) {
    serviceFeeLabel = formatMoney(
      financialSummary.confirmed_out_service_fee,
      currency,
    );
  } else if (pricing?.final_price != null && pricing.final_price > 0) {
    serviceFeeLabel = formatMoney(pricing.final_price, pricing.currency || currency);
  } else if (
    pricing?.estimated_min_price != null &&
    pricing?.estimated_max_price != null
  ) {
    serviceFeeLabel = `${pricing.estimated_min_price.toLocaleString("ar-EG")} - ${pricing.estimated_max_price.toLocaleString("ar-EG")} ${pricing.currency || currency} (تقديري)`;
  }

  const totalReceivableLabel = financialSummary
    ? formatMoney(financialSummary.total_customer_receivable_to_out, currency)
    : "—";

  const collectedLabel = financialSummary
    ? formatMoney(financialSummary.total_received_by_out, currency)
    : "—";

  const outstandingLabel = financialSummary
    ? formatMoney(financialSummary.outstanding_balance_to_out, currency)
    : "—";

  const assessedCustomsLabel =
    financialSummary && financialSummary.assessed_customs_obligation > 0
      ? formatMoney(financialSummary.assessed_customs_obligation, currency)
      : null;

  return {
    audience,
    referenceNumber: shipment.reference_number || shipment.id.slice(0, 8),
    statusLabel: SHIPMENT_STATUS_LABELS[shipment.status] || shipment.status,
    printedAtLabel: formatDateAr(printedAtIso || new Date().toISOString()),
    createdAtLabel: shipment.created_at ? formatDateAr(shipment.created_at) : "—",
    customerName: customerName?.trim() || "—",
    companyName: companyName?.trim() || "—",
    originPort:
      shipment.country_of_origin?.trim() ||
      dutyEstimate?.origin_country?.trim() ||
      "—",
    destinationPort: shipment.port_of_arrival?.trim() || "—",
    goodsDescription: shipment.goods_description?.trim() || "—",
    weightLabel:
      shipment.gross_weight != null
        ? `${shipment.gross_weight.toLocaleString("ar-EG")} كجم`
        : "—",
    packagesLabel: packagesParts.length > 0 ? packagesParts.join(" ") : "—",
    currentStageLabel: currentStageLabel || "—",
    categoryLabel: categoryLabel || "بضائع عامة",
    acidNumber: acidNumber?.trim() || "—",
    form46Number: form46Number?.trim() || null,
    supplierName: shipment.supplier_name?.trim() || "—",
    customsValueFields,
    showFinancialSummary: canViewFinancials,
    financialSummary: {
      serviceFeeLabel,
      totalReceivableLabel,
      collectedLabel,
      outstandingLabel,
      assessedCustomsLabel,
    },
    internalNotesIncluded: false,
    teamAssignmentsIncluded: false,
    internalChecklistsIncluded: false,
  };
}

export function ShipmentPrintSheet(props: ShipmentPrintInput) {
  const model = buildShipmentPrintModel(props);

  return (
    <section
      className="ship-print-sheet"
      aria-label="نسخة الطباعة لبيان الشحنة"
      dir="rtl"
    >
      {/* Print Header with OUT Brand Logo */}
      <header className="ship-print-sheet__header">
        <div className="ship-print-sheet__brand">
          <div className="ship-print-sheet__logo" aria-hidden="true">
            <svg width="56" height="56" viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="56" height="56" rx="12" fill="currentColor" className="ship-print-logo-bg" />
              <rect x="6" y="42" width="44" height="6" rx="3" className="ship-print-logo-accent" />
              <text
                x="28"
                y="31"
                textAnchor="middle"
                fontFamily="IBM Plex Sans Arabic, Arial, sans-serif"
                fontWeight="800"
                fontSize="20"
                letterSpacing="1"
                className="ship-print-logo-text"
              >
                OUT
              </text>
            </svg>
          </div>
          <div>
            <div className="ship-print-sheet__brand-title">
              OUT — منصة التخليص الجمركي والخدمات اللوجستية
            </div>
            <h1 className="ship-print-sheet__doc-title">
              {model.audience === "customer"
                ? "ملخص بيانات الشحنة"
                : "بيان تفاصيل الشحنة"}
            </h1>
          </div>
        </div>

        <div className="ship-print-sheet__header-meta">
          <div className="ship-print-sheet__ref" dir="ltr">
            {model.referenceNumber}
          </div>
          <div className="ship-print-sheet__status">{model.statusLabel}</div>
          <div className="ship-print-sheet__date">
            تاريخ الطباعة: {model.printedAtLabel}
          </div>
        </div>
      </header>

      {/* Section 1: Core Identification & Customer */}
      <div className="ship-print-sheet__section">
        <h2 className="ship-print-sheet__section-title">بيانات الشحنة والعميل</h2>
        <div className="ship-print-sheet__grid">
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">رقم الشحنة</span>
            <span className="ship-print-sheet__value ship-ltr" dir="ltr">
              {model.referenceNumber}
            </span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">تاريخ الإنشاء</span>
            <span className="ship-print-sheet__value">{model.createdAtLabel}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">العميل</span>
            <span className="ship-print-sheet__value">{model.customerName}</span>
          </div>
          {model.audience === "admin" && (
            <div className="ship-print-sheet__field">
              <span className="ship-print-sheet__label">الشركة</span>
              <span className="ship-print-sheet__value">{model.companyName}</span>
            </div>
          )}
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">المرحلة الحالية</span>
            <span className="ship-print-sheet__value">{model.currentStageLabel}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">رقم ACID</span>
            <span className="ship-print-sheet__value ship-ltr" dir="ltr">
              {model.acidNumber}
            </span>
          </div>
          {model.form46Number && (
            <div className="ship-print-sheet__field">
              <span className="ship-print-sheet__label">رقم 46 الجمركي</span>
              <span className="ship-print-sheet__value ship-ltr" dir="ltr">
                {model.form46Number}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Section 2: Ports & Cargo Specifications */}
      <div className="ship-print-sheet__section">
        <h2 className="ship-print-sheet__section-title">الموانئ ومواصفات البضاعة</h2>
        <div className="ship-print-sheet__grid">
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">ميناء / بلد المنشأ</span>
            <span className="ship-print-sheet__value">{model.originPort}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">ميناء الوصول</span>
            <span className="ship-print-sheet__value">{model.destinationPort}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">تصنيف البضاعة</span>
            <span className="ship-print-sheet__value">{model.categoryLabel}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">المورّد</span>
            <span className="ship-print-sheet__value">{model.supplierName}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">الوزن الإجمالي</span>
            <span className="ship-print-sheet__value">{model.weightLabel}</span>
          </div>
          <div className="ship-print-sheet__field">
            <span className="ship-print-sheet__label">الطرود</span>
            <span className="ship-print-sheet__value">{model.packagesLabel}</span>
          </div>
          <div className="ship-print-sheet__field ship-print-sheet__field--full">
            <span className="ship-print-sheet__label">وصف البضاعة</span>
            <span className="ship-print-sheet__value">{model.goodsDescription}</span>
          </div>
        </div>
      </div>

      {/* Section 3: Customs Value */}
      <div className="ship-print-sheet__section">
        <h2 className="ship-print-sheet__section-title">القيمة الجمركية</h2>
        {model.customsValueFields.length > 0 ? (
          <div className="ship-print-sheet__grid">
            {model.customsValueFields.map((field) => (
              <div key={field.label} className="ship-print-sheet__field">
                <span className="ship-print-sheet__label">{field.label}</span>
                <span
                  className={`ship-print-sheet__value${field.ltr ? " ship-ltr" : ""}`}
                  dir={field.ltr ? "ltr" : undefined}
                >
                  {field.value}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="ship-print-sheet__empty">
            لم يتم تسجيل القيمة الجمركية لهذه الشحنة بعد.
          </p>
        )}
      </div>

      {/* Section 4: Financial Summary */}
      {model.showFinancialSummary && (
        <div className="ship-print-sheet__section">
          <h2 className="ship-print-sheet__section-title">الملخص المالي</h2>
          <div className="ship-print-sheet__kpi-row">
            <div className="ship-print-sheet__kpi">
              <span className="ship-print-sheet__label">أتعاب الخدمة</span>
              <strong className="ship-print-sheet__kpi-val">
                {model.financialSummary.serviceFeeLabel}
              </strong>
            </div>
            <div className="ship-print-sheet__kpi">
              <span className="ship-print-sheet__label">إجمالي المستحق</span>
              <strong className="ship-print-sheet__kpi-val">
                {model.financialSummary.totalReceivableLabel}
              </strong>
            </div>
            <div className="ship-print-sheet__kpi">
              <span className="ship-print-sheet__label">إجمالي المحصّل</span>
              <strong className="ship-print-sheet__kpi-val">
                {model.financialSummary.collectedLabel}
              </strong>
            </div>
            <div className="ship-print-sheet__kpi ship-print-sheet__kpi--accent">
              <span className="ship-print-sheet__label">المتبقي</span>
              <strong className="ship-print-sheet__kpi-val">
                {model.financialSummary.outstandingLabel}
              </strong>
            </div>
          </div>
          {model.financialSummary.assessedCustomsLabel && (
            <div className="ship-print-sheet__note-row">
              <span>الرسوم الجمركية المقررة:</span>
              <strong>{model.financialSummary.assessedCustomsLabel}</strong>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <footer className="ship-print-sheet__footer">
        <span>تم إصدار هذا البيان إلكترونيًا عبر منصة OUT للتخليص الجمركي.</span>
        <span>{model.printedAtLabel}</span>
      </footer>
    </section>
  );
}
