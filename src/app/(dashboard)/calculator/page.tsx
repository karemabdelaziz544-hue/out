import type { Metadata } from "next";
import { connection } from "next/server";
import { requireAuth } from "@/lib/auth/guards";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { getActiveTariffImportMetadata } from "@/lib/tariff/queries";
import { DutyEstimateForm } from "@/components/tariff";
import { DynamicIcon } from "@/components/ui/icon";

export const metadata: Metadata = {
  title: "حاسبة الجمارك والتعريفة",
  description: "تقدير استرشادي للرسوم الجمركية وضريبة القيمة المضافة وفق التعريفة المصرية.",
};

export default async function CalculatorPage() {
  await connection();
  await requireAuth();

  const [todayCairo, activeImport] = await Promise.all([
    Promise.resolve(getCairoTodayIso()),
    getActiveTariffImportMetadata(),
  ]);

  return (
    <div className="dashboard-content ship-stack ship-stack--lg" dir="rtl">
      <div
        className="ship-card ship-row ship-row--between ship-row--wrap"
        style={{ backgroundColor: "var(--color-surface)", border: "1px solid var(--color-border)" }}
      >
        <div className="ship-row" style={{ gap: "0.85rem" }}>
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="Calculator" size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "var(--font-size-xl)", fontWeight: 800 }}>
              حاسبة الجمارك المصرية التقديرية
            </h1>
            <p className="ship-label-muted" style={{ margin: "0.2rem 0 0" }}>
              ابحث في بنود التعريفة الجمركية واحسب الرسوم التقديرية وضريبة القيمة المضافة دون إنشاء شحنة.
            </p>
          </div>
        </div>

        {activeImport && (
          <span className="ship-badge">
            مرجع التعريفة النشط: {activeImport.lines_count.toLocaleString("ar-EG")} بند
          </span>
        )}
      </div>

      <DutyEstimateForm mode="standalone" defaultFxDate={todayCairo} />
    </div>
  );
}
