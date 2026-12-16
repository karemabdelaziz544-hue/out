import type { AuthoritativeStageKey } from "@/types/journey";
import type { StaffRole } from "@/lib/team/types";

export type ReportPresetKey =
  | "today"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

export interface ReportPresetOption {
  key: ReportPresetKey;
  label: string;
}

export interface ResolvedDateRange {
  preset: ReportPresetKey;
  start: string;
  end: string;
  rangeLabelAr: string;
  presetLabelAr: string;
}

export interface ReportOverview {
  created_count: number;
  in_progress_count: number;
  completed_count: number;
  avg_completion_days: number | null;
}

export interface ReportStageRow {
  stage_order: number;
  stage_key: AuthoritativeStageKey;
  total_count: number;
  active_count: number;
  completed_count: number;
}

export interface ReportStalledShipment {
  shipment_id: string;
  reference_number: string;
  company_name: string | null;
  customer_name: string | null;
  display_customer: string;
  current_stage_key: AuthoritativeStageKey;
  stage_entered_at: string | null;
  days_in_stage: number;
  is_delayed: boolean;
}

export interface ReportCollections {
  currency: string;
  agreed_service_fees: number;
  billable_disbursements_and_charges: number;
  total_receivable: number;
  total_collected: number;
  total_remaining: number;
  unpaid_shipments_count: number;
  overdue_unpaid_shipments_count: number;
  priced_shipments_count: number;
  estimated_only_shipments_count: number;
}

export interface ReportTeamMemberRow {
  member_id: string;
  full_name: string;
  role: StaffRole | string;
  is_active: boolean;
  assigned_shipments_count: number;
  completed_shipments_count: number;
  completed_stages_count: number;
  avg_completion_days: number | null;
}

export interface ReportTopCustomerRow {
  entity_key: string;
  company_id: string | null;
  customer_id: string | null;
  company_name: string | null;
  customer_name: string | null;
  display_name: string;
  shipment_count: number;
  total_agreed_fees: number;
}

export interface ReportsDashboardData {
  start_date: string;
  end_date: string;
  stalled_days_threshold: number;
  overview: ReportOverview;
  by_stage: ReportStageRow[];
  stalled_shipments: ReportStalledShipment[];
  collections: ReportCollections;
  team_performance: ReportTeamMemberRow[];
  top_customers: ReportTopCustomerRow[];
}
