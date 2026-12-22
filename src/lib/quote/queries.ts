/**
 * Quote Leads Queries — Server Side
 *
 * Archived leads are strictly excluded from default lists, counters, and
 * dashboard aggregates. They are returned separately only for explicit filtering.
 */

import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { QuoteLeadRecord } from "./validation";

function normalizeLeadRow(row: QuoteLeadRecord): QuoteLeadRecord {
  return {
    ...row,
    approx_weight_kg:
      row.approx_weight_kg != null ? Number(row.approx_weight_kg) : null,
    packages_count:
      row.packages_count != null ? Number(row.packages_count) : null,
  };
}

function canViewQuoteLeads(role?: string | null): boolean {
  return role === "admin" || role === "manager" || role === "data_entry";
}

export async function getDashboardQuoteLeads(
  limit = 15,
): Promise<QuoteLeadRecord[]> {
  const currentUser = await getCurrentUser();
  if (!currentUser || !canViewQuoteLeads(currentUser.role)) {
    return [];
  }

  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("quote_requests") as any)
    .select(
      "id, reference_code, shipment_direction, origin_country, destination_port, goods_type, approx_weight_kg, packages_count, goods_description, customer_name, customer_phone, customer_email, status, notified_admins_count, created_at, updated_at",
    )
    .neq("status", "archived")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.warn("[quote/queries] getDashboardQuoteLeads warning:", error.message);
    }
    return [];
  }

  return (data as QuoteLeadRecord[]).map(normalizeLeadRow);
}

export async function getDashboardQuoteLeadsBuckets(
  limit = 50,
): Promise<{
  activeLeads: QuoteLeadRecord[];
  archivedLeads: QuoteLeadRecord[];
}> {
  const currentUser = await getCurrentUser();
  if (!currentUser || !canViewQuoteLeads(currentUser.role)) {
    return { activeLeads: [], archivedLeads: [] };
  }

  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("quote_requests") as any)
    .select(
      "id, reference_code, shipment_direction, origin_country, destination_port, goods_type, approx_weight_kg, packages_count, goods_description, customer_name, customer_phone, customer_email, status, notified_admins_count, created_at, updated_at",
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.warn(
        "[quote/queries] getDashboardQuoteLeadsBuckets warning:",
        error.message,
      );
    }
    return { activeLeads: [], archivedLeads: [] };
  }

  const rows = (data as QuoteLeadRecord[]).map(normalizeLeadRow);
  return {
    activeLeads: rows.filter((row) => row.status !== "archived"),
    archivedLeads: rows.filter((row) => row.status === "archived"),
  };
}
