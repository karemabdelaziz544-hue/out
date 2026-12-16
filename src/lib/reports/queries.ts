import { createClient } from "@/lib/supabase/server";
import { STALLED_STAGE_DAYS_THRESHOLD } from "./constants";
import type {
  ReportCollections,
  ReportOverview,
  ReportsDashboardData,
  ReportStageRow,
  ReportStalledShipment,
  ReportTeamMemberRow,
  ReportTopCustomerRow,
} from "./types";

function toNum(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeDashboardPayload(
  raw: unknown,
  fallbackRange: { start: string; end: string },
): ReportsDashboardData {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ov = (obj.overview && typeof obj.overview === "object"
    ? obj.overview
    : {}) as Record<string, unknown>;
  const col = (obj.collections && typeof obj.collections === "object"
    ? obj.collections
    : {}) as Record<string, unknown>;

  const overview: ReportOverview = {
    created_count: Math.trunc(toNum(ov.created_count, 0)),
    in_progress_count: Math.trunc(toNum(ov.in_progress_count, 0)),
    completed_count: Math.trunc(toNum(ov.completed_count, 0)),
    avg_completion_days: toNullableNum(ov.avg_completion_days),
  };

  const rawByStage = Array.isArray(obj.by_stage) ? obj.by_stage : [];
  const by_stage: ReportStageRow[] = rawByStage.map((item) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      stage_order: Math.trunc(toNum(r.stage_order, 0)),
      stage_key: String(r.stage_key || "01_intake") as ReportStageRow["stage_key"],
      total_count: Math.trunc(toNum(r.total_count, 0)),
      active_count: Math.trunc(toNum(r.active_count, 0)),
      completed_count: Math.trunc(toNum(r.completed_count, 0)),
    };
  });

  const rawStalled = Array.isArray(obj.stalled_shipments) ? obj.stalled_shipments : [];
  const stalled_shipments: ReportStalledShipment[] = rawStalled.map((item) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      shipment_id: String(r.shipment_id || ""),
      reference_number: String(r.reference_number || ""),
      company_name: r.company_name ? String(r.company_name) : null,
      customer_name: r.customer_name ? String(r.customer_name) : null,
      display_customer: String(r.display_customer || "غير محدد"),
      current_stage_key: String(
        r.current_stage_key || "01_intake",
      ) as ReportStalledShipment["current_stage_key"],
      stage_entered_at: r.stage_entered_at ? String(r.stage_entered_at) : null,
      days_in_stage: toNum(r.days_in_stage, 0),
      is_delayed: Boolean(r.is_delayed),
    };
  });

  const collections: ReportCollections = {
    currency: String(col.currency || "EGP"),
    agreed_service_fees: toNum(col.agreed_service_fees, 0),
    billable_disbursements_and_charges: toNum(col.billable_disbursements_and_charges, 0),
    total_receivable: toNum(col.total_receivable, 0),
    total_collected: toNum(col.total_collected, 0),
    total_remaining: toNum(col.total_remaining, 0),
    unpaid_shipments_count: Math.trunc(toNum(col.unpaid_shipments_count, 0)),
    overdue_unpaid_shipments_count: Math.trunc(toNum(col.overdue_unpaid_shipments_count, 0)),
    priced_shipments_count: Math.trunc(toNum(col.priced_shipments_count, 0)),
    estimated_only_shipments_count: Math.trunc(toNum(col.estimated_only_shipments_count, 0)),
  };

  const rawTeam = Array.isArray(obj.team_performance) ? obj.team_performance : [];
  const team_performance: ReportTeamMemberRow[] = rawTeam.map((item) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      member_id: String(r.member_id || ""),
      full_name: String(r.full_name || ""),
      role: String(r.role || ""),
      is_active: r.is_active !== false,
      assigned_shipments_count: Math.trunc(toNum(r.assigned_shipments_count, 0)),
      completed_shipments_count: Math.trunc(toNum(r.completed_shipments_count, 0)),
      completed_stages_count: Math.trunc(toNum(r.completed_stages_count, 0)),
      avg_completion_days: toNullableNum(r.avg_completion_days),
    };
  });

  const rawCustomers = Array.isArray(obj.top_customers) ? obj.top_customers : [];
  const top_customers: ReportTopCustomerRow[] = rawCustomers.map((item) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      entity_key: String(r.entity_key || ""),
      company_id: r.company_id ? String(r.company_id) : null,
      customer_id: r.customer_id ? String(r.customer_id) : null,
      company_name: r.company_name ? String(r.company_name) : null,
      customer_name: r.customer_name ? String(r.customer_name) : null,
      display_name: String(r.display_name || "غير محدد"),
      shipment_count: Math.trunc(toNum(r.shipment_count, 0)),
      total_agreed_fees: toNum(r.total_agreed_fees, 0),
    };
  });

  return {
    start_date: String(obj.start_date || fallbackRange.start),
    end_date: String(obj.end_date || fallbackRange.end),
    stalled_days_threshold: Math.trunc(
      toNum(obj.stalled_days_threshold, STALLED_STAGE_DAYS_THRESHOLD),
    ),
    overview,
    by_stage,
    stalled_shipments,
    collections,
    team_performance,
    top_customers,
  };
}

type ReportsRpcClient = {
  rpc: (
    fn: "get_reports_dashboard",
    args: {
      p_start_date: string;
      p_end_date: string;
      p_stalled_days: number;
    },
  ) => Promise<{
    data: unknown;
    error: { message?: string; code?: string } | null;
  }>;
};

/**
 * Fetches read-only aggregated reports data from Postgres in a single RPC call.
 * Uses the authenticated caller's Supabase client (admin & manager allowed; zero writes).
 */
export async function getReportsDashboard(range: {
  start: string;
  end: string;
}): Promise<{ data: ReportsDashboardData | null; error: string | null }> {
  const supabase = await createClient();
  const rpcClient = supabase as unknown as ReportsRpcClient;

  const { data, error } = await rpcClient.rpc("get_reports_dashboard", {
    p_start_date: range.start,
    p_end_date: range.end,
    p_stalled_days: STALLED_STAGE_DAYS_THRESHOLD,
  });

  if (error) {
    console.error("[reports/getReportsDashboard] RPC error:", {
      message: error.message,
      code: error.code,
      start: range.start,
      end: range.end,
    });
    return {
      data: null,
      error: "تعذر تحميل بيانات التقارير حالياً. يرجى المحاولة مرة أخرى.",
    };
  }

  return {
    data: normalizeDashboardPayload(data, range),
    error: null,
  };
}
