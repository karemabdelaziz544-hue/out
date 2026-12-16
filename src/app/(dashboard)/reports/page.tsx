import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { STALLED_STAGE_DAYS_THRESHOLD } from "@/lib/reports/constants";
import { resolveReportDateRange } from "@/lib/reports/date-range";
import { getReportsDashboard } from "@/lib/reports/queries";
import type { ReportsDashboardData } from "@/lib/reports/types";
import { CANONICAL_STAGE_LIST } from "@/lib/reports/constants";
import { ReportsView } from "@/components/reports/reports-view";

export const metadata: Metadata = {
  title: "التقارير والإحصائيات | OUT",
  description: "تقارير الأداء والتحصيل والمراحل وأعلى العملاء خلال فترة زمنية محددة.",
};

interface ReportsPageProps {
  searchParams: Promise<{
    start?: string;
    end?: string;
    preset?: string;
  }>;
}

function buildEmptyDashboard(start: string, end: string): ReportsDashboardData {
  return {
    start_date: start,
    end_date: end,
    stalled_days_threshold: STALLED_STAGE_DAYS_THRESHOLD,
    overview: {
      created_count: 0,
      in_progress_count: 0,
      completed_count: 0,
      avg_completion_days: null,
    },
    by_stage: CANONICAL_STAGE_LIST.map((stage, idx) => ({
      stage_order: idx + 1,
      stage_key: stage.key,
      total_count: 0,
      active_count: 0,
      completed_count: 0,
    })),
    stalled_shipments: [],
    collections: {
      currency: "EGP",
      agreed_service_fees: 0,
      billable_disbursements_and_charges: 0,
      total_receivable: 0,
      total_collected: 0,
      total_remaining: 0,
      unpaid_shipments_count: 0,
      overdue_unpaid_shipments_count: 0,
      priced_shipments_count: 0,
      estimated_only_shipments_count: 0,
    },
    team_performance: [],
    top_customers: [],
  };
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  await connection();
  const profile = await requireRole(["admin", "manager"]);

  const resolvedSearchParams = await searchParams;
  const range = resolveReportDateRange(resolvedSearchParams);

  const { data, error } = await getReportsDashboard({
    start: range.start,
    end: range.end,
  });

  return (
    <ReportsView
      range={range}
      data={data ?? buildEmptyDashboard(range.start, range.end)}
      userRole={profile.role}
      stalledDaysThreshold={STALLED_STAGE_DAYS_THRESHOLD}
      loadError={error}
    />
  );
}
