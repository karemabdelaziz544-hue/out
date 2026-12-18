/**
 * Tariff Reference & Customs Duty Estimate Types
 */

export type DutyRateType = "ad_valorem" | "specific" | "discount" | "none";
export type DutyClassificationStatus = "confirmed" | "pending_review";

export interface TariffImport {
  id: string;
  source: string;
  source_url: string | null;
  lines_count: number;
  imported_by: string | null;
  imported_at: string;
  notes: string | null;
  file_checksum: string | null;
  is_active: boolean;
}

export interface TariffLineSearchResult {
  id: string;
  import_id: string;
  code: string;
  chapter: string;
  description_ar: string;
  duty_rate_text: string;
  duty_rate_pct: number | null;
  duty_rate_type: DutyRateType;
  specific_unit_text: string | null;
  vat_rate_text: string | null;
  vat_rate_pct: number | null;
  schedule_tax_rate_text: string | null;
  schedule_tax_note: string | null;
  chamber_fee_text: string | null;
  health_insurance_text: string | null;
  similarity_score?: number;
}

export interface ShipmentDutyEstimate {
  id: string;
  shipment_id: string | null;
  company_id: string | null;
  created_by: string | null;
  hs_code: string | null;
  hs_description_ar: string | null;
  tariff_line_id: string | null;
  tariff_import_id: string | null;
  classification_status: DutyClassificationStatus;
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
  schedule_tax_amount: number;
  vat_rate_pct: number;
  vat_amount: number;
  chamber_fee_amount: number;
  health_insurance_amount: number;
  withholding_1pct_amount: number;
  service_fees_min: number;
  service_fees_max: number;
  total_estimated_cash_at_release: number;
  total_estimated_cost: number;
  origin_country: string | null;
  origin_country_code: string | null;
  tariff_line?: TariffLineSearchResult | null;
  notes: string | null;
  is_current: boolean;
  superseded_by: string | null;
  created_at: string;
}

export type DutyEstimateWarningCode =
  | "general_vat_applied"
  | "duty_discount_not_computed"
  | "duty_none_or_exempt"
  | "schedule_tax_manual_review"
  | "manual_levy_review";

export interface DutyEstimateWarning {
  code: DutyEstimateWarningCode;
  message: string;
}
