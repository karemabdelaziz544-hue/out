import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ShipmentDutyEstimate, TariffImport, TariffLineSearchResult } from "@/types";

function mapEstimateRow(raw: Record<string, unknown>): ShipmentDutyEstimate {
  return {
    id: String(raw.id),
    shipment_id: raw.shipment_id ? String(raw.shipment_id) : null,
    company_id: raw.company_id ? String(raw.company_id) : null,
    created_by: raw.created_by ? String(raw.created_by) : null,
    hs_code: raw.hs_code ? String(raw.hs_code) : null,
    hs_description_ar: raw.hs_description_ar ? String(raw.hs_description_ar) : null,
    tariff_line_id: raw.tariff_line_id ? String(raw.tariff_line_id) : null,
    tariff_import_id: raw.tariff_import_id ? String(raw.tariff_import_id) : null,
    classification_status:
      raw.classification_status === "pending_review" ? "pending_review" : "confirmed",
    goods_value: Number(raw.goods_value ?? 0),
    goods_currency: String(raw.goods_currency ?? "EGP"),
    fx_rate: Number(raw.fx_rate ?? 1),
    fx_rate_date: String(raw.fx_rate_date ?? ""),
    freight_amount:
      raw.freight_amount !== null && raw.freight_amount !== undefined
        ? Number(raw.freight_amount)
        : null,
    insurance_amount:
      raw.insurance_amount !== null && raw.insurance_amount !== undefined
        ? Number(raw.insurance_amount)
        : null,
    cif_egp: Number(raw.cif_egp ?? 0),
    net_weight_kg:
      raw.net_weight_kg !== null && raw.net_weight_kg !== undefined
        ? Number(raw.net_weight_kg)
        : null,
    duty_rate_text: raw.duty_rate_text ? String(raw.duty_rate_text) : null,
    duty_amount: Number(raw.duty_amount ?? 0),
    schedule_tax_rate_text: raw.schedule_tax_rate_text
      ? String(raw.schedule_tax_rate_text)
      : null,
    schedule_tax_amount: Number(raw.schedule_tax_amount ?? 0),
    vat_rate_pct: Number(raw.vat_rate_pct ?? 14),
    vat_amount: Number(raw.vat_amount ?? 0),
    chamber_fee_amount: Number(raw.chamber_fee_amount ?? 0),
    health_insurance_amount: Number(raw.health_insurance_amount ?? 0),
    withholding_1pct_amount: Number(raw.withholding_1pct_amount ?? 0),
    service_fees_min: Number(raw.service_fees_min ?? 250),
    service_fees_max: Number(raw.service_fees_max ?? 10000),
    total_estimated_cash_at_release: Number(raw.total_estimated_cash_at_release ?? 0),
    total_estimated_cost: Number(raw.total_estimated_cost ?? 0),
    origin_country: raw.origin_country ? String(raw.origin_country) : null,
    origin_country_code: raw.origin_country_code ? String(raw.origin_country_code) : null,
    notes: raw.notes ? String(raw.notes) : null,
    is_current: Boolean(raw.is_current),
    superseded_by: raw.superseded_by ? String(raw.superseded_by) : null,
    created_at: String(raw.created_at ?? ""),
  };
}

export async function getCurrentDutyEstimateForShipment(
  shipmentId: string,
  options?: { useAdmin?: boolean },
): Promise<ShipmentDutyEstimate | null> {
  if (!shipmentId) return null;
  const db = options?.useAdmin ? createAdminClient() : await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db.from("shipment_duty_estimates") as any)
    .select("*")
    .eq("shipment_id", shipmentId)
    .eq("is_current", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    if (error) {
      console.error("[getCurrentDutyEstimateForShipment] Query error:", error.message);
    }
    return null;
  }

  const mapped = mapEstimateRow(data as Record<string, unknown>);
  if (mapped.tariff_line_id) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: lineData } = await (db.from("tariff_lines") as any)
      .select(
        "id, import_id, code, chapter, description_ar, duty_rate_text, duty_rate_pct, duty_rate_type, specific_unit_text, vat_rate_text, vat_rate_pct, schedule_tax_rate_text, schedule_tax_note, chamber_fee_text, health_insurance_text",
      )
      .eq("id", mapped.tariff_line_id)
      .maybeSingle();
    if (lineData) {
      mapped.tariff_line = lineData as TariffLineSearchResult;
    }
  }

  return mapped;
}

export async function getDutyEstimateHistoryForShipment(
  shipmentId: string,
  options?: { useAdmin?: boolean },
): Promise<ShipmentDutyEstimate[]> {
  if (!shipmentId) return [];
  const db = options?.useAdmin ? createAdminClient() : await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db.from("shipment_duty_estimates") as any)
    .select("*")
    .eq("shipment_id", shipmentId)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(mapEstimateRow);
}

export async function getActiveTariffImportMetadata(): Promise<TariffImport | null> {
  const db = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db.from("tariff_imports") as any)
    .select("*")
    .eq("is_active", true)
    .order("imported_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as TariffImport;
}

export async function searchTariffLinesWithClient(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  normalizedQuery: string,
  limit = 20,
): Promise<TariffLineSearchResult[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const { data, error } = await db.rpc("search_tariff_lines", {
    p_query: normalizedQuery,
    p_limit: safeLimit,
  });

  if (error || !Array.isArray(data)) {
    if (error) {
      console.error("[searchTariffLinesWithClient] RPC error:", error.message);
    }
    return [];
  }

  return (data as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    import_id: String(row.import_id),
    code: String(row.code),
    chapter: String(row.chapter),
    description_ar: String(row.description_ar),
    duty_rate_text: String(row.duty_rate_text ?? ""),
    duty_rate_pct:
      row.duty_rate_pct !== null && row.duty_rate_pct !== undefined
        ? Number(row.duty_rate_pct)
        : null,
    duty_rate_type: row.duty_rate_type as TariffLineSearchResult["duty_rate_type"],
    specific_unit_text: row.specific_unit_text ? String(row.specific_unit_text) : null,
    vat_rate_text: row.vat_rate_text ? String(row.vat_rate_text) : null,
    vat_rate_pct:
      row.vat_rate_pct !== null && row.vat_rate_pct !== undefined
        ? Number(row.vat_rate_pct)
        : null,
    schedule_tax_rate_text: row.schedule_tax_rate_text
      ? String(row.schedule_tax_rate_text)
      : null,
    schedule_tax_note: row.schedule_tax_note ? String(row.schedule_tax_note) : null,
    chamber_fee_text: row.chamber_fee_text ? String(row.chamber_fee_text) : null,
    health_insurance_text: row.health_insurance_text
      ? String(row.health_insurance_text)
      : null,
    similarity_score:
      row.similarity_score !== null && row.similarity_score !== undefined
        ? Number(row.similarity_score)
        : undefined,
  }));
}
