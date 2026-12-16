"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { CANONICAL_STAGE_TITLES } from "@/lib/reports/constants";
import { buildCsvContent, triggerCsvDownload } from "@/lib/reports/csv";
import { PRESET_OPTIONS } from "@/lib/reports/date-range";
import type {
  ReportPresetKey,
  ReportsDashboardData,
  ResolvedDateRange,
} from "@/lib/reports/types";
import { STAFF_ROLE_LABELS, type StaffRole } from "@/lib/team/types";
import type { UserRole } from "@/types";

interface ReportsViewProps {
  range: ResolvedDateRange;
  data: ReportsDashboardData;
  userRole: UserRole;
  stalledDaysThreshold: number;
  loadError?: string | null;
}

const intFormatter = new Intl.NumberFormat("ar-EG", {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat("ar-EG", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

const moneyFormatter = new Intl.NumberFormat("ar-EG", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatInt(n: number): string {
  return intFormatter.format(n);
}

function formatDays(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return `${decimalFormatter.format(n)} يوم`;
}

function formatMoney(n: number): string {
  return `${moneyFormatter.format(n)} ج.م`;
}

function getRoleLabel(role: string): string {
  if (role in STAFF_ROLE_LABELS) {
    return STAFF_ROLE_LABELS[role as StaffRole];
  }
  return role;
}

export function ReportsView({
  range,
  data,
  userRole,
  stalledDaysThreshold,
  loadError = null,
}: ReportsViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [showCustomForm, setShowCustomForm] = useState(range.preset === "custom");
  const [customStart, setCustomStart] = useState(range.start);
  const [customEnd, setCustomEnd] = useState(range.end);
  const [customError, setCustomError] = useState<string | null>(null);

  function navigateToPreset(preset: ReportPresetKey) {
    setCustomError(null);
    if (preset === "custom") {
      setShowCustomForm(true);
      setCustomStart(range.start);
      setCustomEnd(range.end);
      return;
    }

    setShowCustomForm(false);
    startTransition(() => {
      router.push(`/reports?preset=${encodeURIComponent(preset)}`);
    });
  }

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCustomError(null);

    if (!customStart || !customEnd) {
      setCustomError("يرجى اختيار تاريخ البداية وتاريخ النهاية.");
      return;
    }

    const startVal = customStart <= customEnd ? customStart : customEnd;
    const endVal = customStart <= customEnd ? customEnd : customStart;

    startTransition(() => {
      router.push(
        `/reports?preset=custom&start=${encodeURIComponent(startVal)}&end=${encodeURIComponent(endVal)}`,
      );
    });
  }

  function exportCollectionsCsv() {
    const col = data.collections;
    const headers = ["البند المالي", "القيمة (ج.م)", "المصدر في النظام"];
    const rows: Array<Array<string | number>> = [
      [
        "إجمالي أتعاب OUT المتفق عليها (السعر النهائي المعتمد)",
        col.agreed_service_fees.toFixed(2),
        "shipment_pricing.final_price (customer_approved + final_fixed)",
      ],
      [
        "صافي المدفوعات الجمركية والرسوم المحمّلة عبر OUT",
        col.billable_disbursements_and_charges.toFixed(2),
        "shipment_financial_transactions (posted billable out_disbursement + customer_charge - credit_adjustment)",
      ],
      [
        "إجمالي المستحق لصالح OUT",
        col.total_receivable.toFixed(2),
        "get_shipment_financial_summary.total_customer_receivable_to_out",
      ],
      [
        "إجمالي المحصّل لصالح OUT",
        col.total_collected.toFixed(2),
        "shipment_financial_transactions (posted customer_payment_to_out)",
      ],
      [
        "المتبقي للتحصيل",
        col.total_remaining.toFixed(2),
        "total_receivable - total_collected",
      ],
      [
        "عدد الشحنات التي عليها رصيد متبقي",
        col.unpaid_shipments_count,
        "outstanding_balance_to_out > 0",
      ],
      [
        `شحنات عليها رصيد متبقي ومتوقفة أكثر من ${stalledDaysThreshold} أيام`,
        col.overdue_unpaid_shipments_count,
        `outstanding_balance_to_out > 0 & days_in_stage > ${stalledDaysThreshold}`,
      ],
    ];
    triggerCsvDownload(
      `out-collections-${range.start}-to-${range.end}.csv`,
      buildCsvContent(headers, rows),
    );
  }

  function exportStagesCsv() {
    const headers = [
      "الترتيب",
      "المرحلة",
      "عدد الشحنات",
      "الجارية",
      "المكتملة",
      "النسبة من الفترة",
    ];
    const total = data.overview.created_count;
    const rows = data.by_stage.map((row) => {
      const pct = total > 0 ? Math.round((row.total_count / total) * 100) : 0;
      return [
        row.stage_order,
        CANONICAL_STAGE_TITLES[row.stage_key] || row.stage_key,
        row.total_count,
        row.active_count,
        row.completed_count,
        `${pct}%`,
      ];
    });
    triggerCsvDownload(
      `out-stages-${range.start}-to-${range.end}.csv`,
      buildCsvContent(headers, rows),
    );
  }

  function exportStalledCsv() {
    const headers = [
      "رقم الشحنة",
      "العميل / الشركة",
      "المرحلة الحالية",
      "المدة في المرحلة (أيام)",
      "الحالة",
    ];
    const rows = data.stalled_shipments.map((row) => [
      row.reference_number,
      row.display_customer,
      CANONICAL_STAGE_TITLES[row.current_stage_key] || row.current_stage_key,
      row.days_in_stage,
      row.is_delayed ? "متأخرة" : "ضمن المهلة",
    ]);
    triggerCsvDownload(
      `out-stalled-shipments-${range.start}-to-${range.end}.csv`,
      buildCsvContent(headers, rows),
    );
  }

  function exportTeamCsv() {
    const headers = [
      "عضو الفريق",
      "الدور الوظيفي",
      "الشحنات المعيّنة في الفترة",
      "الشحنات المكتملة",
      "المراحل المكتملة",
      "متوسط مدة إنجاز المرحلة (أيام)",
    ];
    const rows = data.team_performance.map((row) => [
      row.full_name,
      getRoleLabel(row.role),
      row.assigned_shipments_count,
      row.completed_shipments_count,
      row.completed_stages_count,
      row.avg_completion_days ?? "—",
    ]);
    triggerCsvDownload(
      `out-team-performance-${range.start}-to-${range.end}.csv`,
      buildCsvContent(headers, rows),
    );
  }

  function exportTopCustomersCsv() {
    const headers = [
      "الترتيب",
      "العميل / الشركة",
      "عدد الشحنات",
      "إجمالي الرسوم المتفق عليها (ج.م)",
    ];
    const rows = data.top_customers.map((row, idx) => [
      idx + 1,
      row.display_name,
      row.shipment_count,
      row.total_agreed_fees.toFixed(2),
    ]);
    triggerCsvDownload(
      `out-top-customers-${range.start}-to-${range.end}.csv`,
      buildCsvContent(headers, rows),
    );
  }

  const totalCreated = data.overview.created_count;
  const maxStageCount = Math.max(
    1,
    ...data.by_stage.map((s) => s.total_count),
  );

  return (
    <div className="reports-container" dir="rtl">
      {/* Header */}
      <div className="customers-header">
        <div>
          <div className="ship-row ship-row--sm ship-row--wrap">
            <h1 className="customers-header__title">التقارير والإحصائيات</h1>
            <Badge variant="outline">
              {userRole === "manager" ? "صلاحية مدير — للقراءة فقط" : "تقارير العمليات — للقراءة فقط"}
            </Badge>
          </div>
          <p className="customers-header__desc">
            مؤشرات الأداء، توزيع المراحل، أطول الشحنات توقفاً، التحصيل المالي، وأداء الفريق حسب النطاق الزمني.
          </p>
        </div>
      </div>

      {/* Date Range & Quick Presets */}
      <section className="reports-range-card" aria-label="اختيار الفترة الزمنية للتقارير">
        <div className="reports-range-summary">
          <div className="reports-range-label">
            <DynamicIcon name="Calendar" size={16} />
            <span>النطاق النشط:</span>
            <span>{range.rangeLabelAr}</span>
          </div>
          {isPending && (
            <span className="ship-muted">جاري تحديث التقارير...</span>
          )}
        </div>

        <div className="reports-presets-bar" role="group" aria-label="الفترات الزمنية السريعة">
          {PRESET_OPTIONS.map((opt) => {
            const isActive =
              opt.key === "custom"
                ? range.preset === "custom" || showCustomForm
                : range.preset === opt.key && !showCustomForm;
            return (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={isActive ? "primary" : "secondary"}
                disabled={isPending}
                onClick={() => navigateToPreset(opt.key)}
              >
                {opt.label}
              </Button>
            );
          })}
        </div>

        {showCustomForm && (
          <form className="reports-custom-form" noValidate onSubmit={handleCustomSubmit}>
            <div className="reports-custom-field">
              <label htmlFor="report-start-date" className="reports-custom-field__label">
                من تاريخ
              </label>
              <input
                id="report-start-date"
                type="date"
                className="ship-input"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="reports-custom-field">
              <label htmlFor="report-end-date" className="reports-custom-field__label">
                إلى تاريخ
              </label>
              <input
                id="report-end-date"
                type="date"
                className="ship-input"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                disabled={isPending}
              />
            </div>

            <Button type="submit" size="md" variant="primary" isLoading={isPending}>
              تطبيق الفترة
            </Button>

            {customError && (
              <p className="ship-error" role="alert">
                {customError}
              </p>
            )}
          </form>
        )}
      </section>

      {loadError && (
        <div className="ship-alert ship-alert--accent" role="alert">
          <DynamicIcon name="AlertTriangle" size={16} />
          <span>{loadError}</span>
        </div>
      )}

      {/* Section 1: Overview Cards */}
      <section aria-label="ملخص الشحنات في الفترة">
        <div className="ship-grid ship-grid--4">
          <div className="ship-kpi-card">
            <span className="ship-kpi-card__label">الشحنات المنشأة في الفترة</span>
            <span className="ship-kpi-card__value">{formatInt(data.overview.created_count)}</span>
            <p className="ship-kpi-card__sub">إجمالي الشحنات المسجلة ضمن الفترة</p>
          </div>

          <div className="ship-kpi-card">
            <span className="ship-kpi-card__label">الشحنات الجارية</span>
            <span className="ship-kpi-card__value">{formatInt(data.overview.in_progress_count)}</span>
            <p className="ship-kpi-card__sub">لم تستكمل كافة مراحل الإفراج بعد</p>
          </div>

          <div className="ship-kpi-card">
            <span className="ship-kpi-card__label">الشحنات المكتملة</span>
            <span className="ship-kpi-card__value">{formatInt(data.overview.completed_count)}</span>
            <p className="ship-kpi-card__sub">استوفت التخليص والإفراج النهائي</p>
          </div>

          <div className="ship-kpi-card">
            <span className="ship-kpi-card__label">متوسط مدة الإنجاز (أيام)</span>
            <span className="ship-kpi-card__value">
              {formatDays(data.overview.avg_completion_days)}
            </span>
            <p className="ship-kpi-card__sub">للشحنات المكتملة من الإنشاء حتى الإفراج</p>
          </div>
        </div>
      </section>

      {/* Section 2: Financial Collections */}
      <section className="ship-card" aria-label="تقرير التحصيل والمستحقات">
        <div className="reports-section-header">
          <div className="reports-section-title-wrap">
            <h2 className="reports-section-title">التحصيل والمستحقات المالية</h2>
            <p className="reports-section-sub">
              ملخص الأتعاب المتفق عليها، المدفوعات المحمّلة عبر OUT، المحصّل، والمتبقي للشحنات المنشأة في الفترة.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={totalCreated === 0}
            onClick={exportCollectionsCsv}
          >
            <DynamicIcon name="Download" size={14} />
            <span>تصدير CSV</span>
          </Button>
        </div>

        {totalCreated === 0 ? (
          <div className="reports-empty">
            <DynamicIcon name="Wallet" size={24} />
            <span>لا توجد شحنات في الفترة المحددة لحساب أرقام التحصيل.</span>
          </div>
        ) : (
          <>
            <div className="ship-grid ship-grid--4">
              <div className="ship-box">
                <span className="ship-kpi-card__label">إجمالي الرسوم المتفق عليها (أتعاب OUT)</span>
                <span className="ship-kpi-card__value">
                  {formatMoney(data.collections.agreed_service_fees)}
                </span>
                <span className="ship-kpi-card__sub">
                  {formatInt(data.collections.priced_shipments_count)} شحنة بسعر نهائي معتمد
                </span>
              </div>

              <div className="ship-box">
                <span className="ship-kpi-card__label">إجمالي المستحق لصالح OUT</span>
                <span className="ship-kpi-card__value">
                  {formatMoney(data.collections.total_receivable)}
                </span>
                <span className="ship-kpi-card__sub">
                  يشمل {formatMoney(data.collections.billable_disbursements_and_charges)} مدفوعات/رسوم محمّلة
                </span>
              </div>

              <div className="ship-box">
                <span className="ship-kpi-card__label">المحصّل فعلياً</span>
                <span className="ship-kpi-card__value">
                  {formatMoney(data.collections.total_collected)}
                </span>
                <span className="ship-kpi-card__sub">دفعات مرحّلة لصالح OUT</span>
              </div>

              <div className="ship-box">
                <span className="ship-kpi-card__label">المتبقي للتحصيل</span>
                <span className="ship-kpi-card__value">
                  {formatMoney(data.collections.total_remaining)}
                </span>
                <span className="ship-kpi-card__sub">
                  {formatInt(data.collections.unpaid_shipments_count)} شحنة عليها رصيد غير محصّل (منها{" "}
                  {formatInt(data.collections.overdue_unpaid_shipments_count)} متوقفة &gt;{" "}
                  {formatInt(stalledDaysThreshold)} أيام)
                </span>
              </div>
            </div>

            <div className="ship-table-wrap">
              <table className="ship-table">
                <thead>
                  <tr>
                    <th>البند المالي</th>
                    <th>القيمة</th>
                    <th>المصدر والمعادلة (مطابق لصفحة الشحنة)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>إجمالي الرسوم المتفق عليها (أتعاب خدمة OUT)</td>
                    <td>{formatMoney(data.collections.agreed_service_fees)}</td>
                    <td className="ship-muted">
                      <code>shipment_pricing.final_price</code> عندما <code>status = customer_approved</code> و<code>approval_type = final_fixed</code> فقط
                    </td>
                  </tr>
                  <tr>
                    <td>صافي المدفوعات الجمركية والرسوم المحمّلة على العميل</td>
                    <td>{formatMoney(data.collections.billable_disbursements_and_charges)}</td>
                    <td className="ship-muted">
                      <code>shipment_financial_transactions</code> المرحّلة (<code>out_disbursement</code> القابلة للفوترة + <code>customer_charge</code> − <code>credit_adjustment</code>)
                    </td>
                  </tr>
                  <tr>
                    <td>إجمالي المستحق لصالح OUT</td>
                    <td>{formatMoney(data.collections.total_receivable)}</td>
                    <td className="ship-muted">
                      نفس معادلة <code>get_shipment_financial_summary</code>: الأتعاب النهائية المعتمدة + المدفوعات المحمّلة والرسوم − الخصومات
                    </td>
                  </tr>
                  <tr>
                    <td>المحصّل لصالح OUT</td>
                    <td>{formatMoney(data.collections.total_collected)}</td>
                    <td className="ship-muted">
                      <code>shipment_financial_transactions</code> (<code>entry_category = customer_payment_to_out</code>، <code>entry_status = posted</code>، صافي <code>direction × amount</code>)
                    </td>
                  </tr>
                  <tr>
                    <td>المتبقي للتحصيل</td>
                    <td>{formatMoney(data.collections.total_remaining)}</td>
                    <td className="ship-muted">
                      إجمالي المستحق لصالح OUT − إجمالي المحصّل لصالح OUT
                    </td>
                  </tr>
                  <tr>
                    <td>عدد الشحنات التي عليها رصيد متأخر / غير محصّل</td>
                    <td>
                      {formatInt(data.collections.unpaid_shipments_count)} شحنة
                      {data.collections.overdue_unpaid_shipments_count > 0
                        ? ` (${formatInt(data.collections.overdue_unpaid_shipments_count)} متوقفة > ${formatInt(stalledDaysThreshold)} أيام)`
                        : ""}
                    </td>
                    <td className="ship-muted">
                      الشحنات ذات <code>outstanding_balance_to_out &gt; 0</code> (لا يوجد عمود استحقاق منفصل في القاعدة، لذا يُعرض إجمالي الشحنات غير المسددة بجانب المتوقفة &gt; {formatInt(stalledDaysThreshold)} أيام)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="reports-source-note">
              <DynamicIcon name="Info" size={16} />
              <span>
                <strong>مصدر الأرقام المالية:</strong> تُحسب جميع المبالغ في قاعدة البيانات من{" "}
                <code>shipment_pricing</code> و<code>shipment_financial_transactions</code> بنفس منطق{" "}
                <code>get_shipment_financial_summary</code> في صفحة الشحنة تماماً. الشحنات الموافَق فيها على النطاق التقديري فقط بدون سعر نهائي معتمد (
                {formatInt(data.collections.estimated_only_shipments_count)} شحنة في الفترة) لا تدخل في «الرسوم المتفق عليها» حتى لا تتعارض الأرقام مع صفحة الشحنة.
              </span>
            </div>
          </>
        )}
      </section>

      {/* Section 3: Shipments by Current Stage */}
      <section className="ship-card" aria-label="الشحنات حسب المرحلة الحالية">
        <div className="reports-section-header">
          <div className="reports-section-title-wrap">
            <h2 className="reports-section-title">الشحنات حسب المرحلة الحالية</h2>
            <p className="reports-section-sub">
              توزيع الشحنات المنشأة في الفترة عبر المراحل العشر المعتمدة بترتيبها الرسمي.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={totalCreated === 0}
            onClick={exportStagesCsv}
          >
            <DynamicIcon name="Download" size={14} />
            <span>تصدير CSV</span>
          </Button>
        </div>

        {totalCreated === 0 ? (
          <div className="reports-empty">
            <DynamicIcon name="Layers" size={24} />
            <span>لا توجد شحنات في الفترة المحددة لعرض توزيع المراحل.</span>
          </div>
        ) : (
          <div className="ship-table-wrap">
            <table className="ship-table">
              <thead>
                <tr>
                  <th>المرحلة المعتمدة</th>
                  <th>إجمالي الشحنات</th>
                  <th>الجارية</th>
                  <th>المكتملة</th>
                  <th>التوزيع</th>
                </tr>
              </thead>
              <tbody>
                {data.by_stage.map((row) => {
                  const pct =
                    totalCreated > 0
                      ? Math.round((row.total_count / totalCreated) * 100)
                      : 0;
                  const barWidth =
                    maxStageCount > 0
                      ? Math.round((row.total_count / maxStageCount) * 100)
                      : 0;
                  return (
                    <tr key={row.stage_key}>
                      <td>{CANONICAL_STAGE_TITLES[row.stage_key] || row.stage_key}</td>
                      <td>{formatInt(row.total_count)}</td>
                      <td>{formatInt(row.active_count)}</td>
                      <td>{formatInt(row.completed_count)}</td>
                      <td>
                        <div className="reports-stage-bar-cell">
                          <div className="reports-stage-bar-track" aria-hidden="true">
                            <div
                              className={`reports-stage-bar-fill ${
                                row.stage_key === "10_clearance_release" &&
                                row.completed_count > 0 &&
                                row.active_count === 0
                                  ? "reports-stage-bar-fill--done"
                                  : ""
                              }`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                          <span>{formatInt(pct)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 4: Top 10 Stalled Unfinished Shipments */}
      <section className="ship-card" aria-label="أطول الشحنات توقفاً">
        <div className="reports-section-header">
          <div className="reports-section-title-wrap">
            <h2 className="reports-section-title">أطول الشحنات توقفاً (أعلى ١٠)</h2>
            <p className="reports-section-sub">
              الشحنات غير المكتملة في الفترة مرتبة تنازلياً حسب عدد الأيام في مرحلتها الحالية.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={data.stalled_shipments.length === 0}
            onClick={exportStalledCsv}
          >
            <DynamicIcon name="Download" size={14} />
            <span>تصدير CSV</span>
          </Button>
        </div>

        <div className="reports-source-note">
          <DynamicIcon name="Clock" size={16} />
          <span>
            <strong>قاعدة التأخير:</strong> تُعلَّم الشحنة كـ <strong>«متأخرة»</strong> فقط إذا كانت غير مكتملة وبقيت في مرحلتها الحالية أكثر من{" "}
            <strong>{formatInt(stalledDaysThreshold)} أيام</strong>.
          </span>
        </div>

        {data.stalled_shipments.length === 0 ? (
          <div className="reports-empty">
            <DynamicIcon name="CheckCircle2" size={24} />
            <span>لا توجد شحنات غير مكتملة في الفترة المحددة.</span>
          </div>
        ) : (
          <div className="ship-table-wrap">
            <table className="ship-table">
              <thead>
                <tr>
                  <th>رقم الشحنة</th>
                  <th>العميل / الشركة</th>
                  <th>المرحلة الحالية</th>
                  <th>المدة في المرحلة الحالية</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {data.stalled_shipments.map((row) => (
                  <tr key={row.shipment_id}>
                    <td>
                      <Link
                        href={`/shipments/${row.shipment_id}`}
                        className="reports-shipment-link ship-ltr"
                        dir="ltr"
                      >
                        {row.reference_number}
                      </Link>
                    </td>
                    <td>{row.display_customer}</td>
                    <td>{CANONICAL_STAGE_TITLES[row.current_stage_key] || row.current_stage_key}</td>
                    <td>{formatDays(row.days_in_stage)}</td>
                    <td>
                      <span
                        className={`badge ${
                          row.is_delayed ? "reports-badge-danger" : "reports-badge-ok"
                        }`}
                      >
                        {row.is_delayed ? "متأخرة" : "ضمن المهلة"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 5 & 6: Team Performance + Top 10 Customers */}
      <div className="ship-grid ship-grid--2">
        {/* Team Performance */}
        <section className="ship-card" aria-label="أداء الفريق">
          <div className="reports-section-header">
            <div className="reports-section-title-wrap">
              <h2 className="reports-section-title">أداء الفريق</h2>
              <p className="reports-section-sub">
                التكليفات والمراحل المكتملة خلال الفترة لكل عضو في فريق العمل.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={data.team_performance.length === 0}
              onClick={exportTeamCsv}
            >
              <DynamicIcon name="Download" size={14} />
              <span>تصدير CSV</span>
            </Button>
          </div>

          {data.team_performance.length === 0 ? (
            <div className="reports-empty">
              <DynamicIcon name="Users" size={24} />
              <span>لا يوجد نشاط تعيين أو إتمام مراحل مسجَّل لأعضاء الفريق خلال هذه الفترة.</span>
            </div>
          ) : (
            <div className="ship-table-wrap">
              <table className="ship-table">
                <thead>
                  <tr>
                    <th>العضو</th>
                    <th>الدور</th>
                    <th>الشحنات المعيّنة</th>
                    <th>الشحنات المكتملة</th>
                    <th>المراحل المكتملة</th>
                    <th>متوسط الإنجاز</th>
                  </tr>
                </thead>
                <tbody>
                  {data.team_performance.map((member) => (
                    <tr key={member.member_id}>
                      <td>{member.full_name}</td>
                      <td>
                        <Badge variant="default">{getRoleLabel(member.role)}</Badge>
                      </td>
                      <td>{formatInt(member.assigned_shipments_count)}</td>
                      <td>{formatInt(member.completed_shipments_count)}</td>
                      <td>{formatInt(member.completed_stages_count)}</td>
                      <td>{formatDays(member.avg_completion_days)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="reports-source-note">
            <DynamicIcon name="Info" size={16} />
            <span>
              <strong>مصدر أداء الفريق:</strong> الشحنات المعيّنة تُحسب من{" "}
              <code>shipment_customs_stages.assigned_to</code>، والمراحل/الشحنات المكتملة ومتوسط المدة من{" "}
              <code>shipment_customs_stages</code> (<code>completed_at</code> / <code>completed_by</code>) وسجل{" "}
              <code>shipment_customs_stage_history</code>.
            </span>
          </div>
        </section>

        {/* Top 10 Customers */}
        <section className="ship-card" aria-label="أعلى ١٠ عملاء">
          <div className="reports-section-header">
            <div className="reports-section-title-wrap">
              <h2 className="reports-section-title">أعلى ١٠ عملاء</h2>
              <p className="reports-section-sub">
                الأكثر شحناتٍ وإجمالي أتعاب متفق عليها خلال الفترة المحددة.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={data.top_customers.length === 0}
              onClick={exportTopCustomersCsv}
            >
              <DynamicIcon name="Download" size={14} />
              <span>تصدير CSV</span>
            </Button>
          </div>

          {data.top_customers.length === 0 ? (
            <div className="reports-empty">
              <DynamicIcon name="Building2" size={24} />
              <span>لا توجد شحنات لعملاء في الفترة المحددة.</span>
            </div>
          ) : (
            <div className="ship-table-wrap">
              <table className="ship-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>العميل / الشركة</th>
                    <th>عدد الشحنات</th>
                    <th>إجمالي الرسوم المتفق عليها</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_customers.map((customer, index) => (
                    <tr key={customer.entity_key}>
                      <td>{formatInt(index + 1)}</td>
                      <td>{customer.display_name}</td>
                      <td>{formatInt(customer.shipment_count)}</td>
                      <td>{formatMoney(customer.total_agreed_fees)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="reports-source-note">
            <DynamicIcon name="Info" size={16} />
            <span>
              <strong>مصدر الرسوم:</strong> إجمالي <code>shipment_pricing.final_price</code> للشحنات ذات السعر النهائي المعتمد (<code>customer_approved</code> و<code>final_fixed</code>) ضمن الفترة.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
