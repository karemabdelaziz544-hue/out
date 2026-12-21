/**
 * Quote Leads Queries — Server Side
 */

import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { QuoteLeadRecord } from "./validation";

export async function getDashboardQuoteLeads(
  limit = 15,
): Promise<QuoteLeadRecord[]> {
  const currentUser = await getCurrentUser();
  if (
    !currentUser ||
    (currentUser.role !== "admin" &&
      currentUser.role !== "manager" &&
      currentUser.role !== "data_entry")
  ) {
    return [];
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
      console.warn("[quote/queries] getDashboardQuoteLeads warning:", error.message);
    }
    return [];
  }

  return (data as QuoteLeadRecord[]).map((row) => ({
    ...row,
    approx_weight_kg:
      row.approx_weight_kg != null ? Number(row.approx_weight_kg) : null,
    packages_count:
      row.packages_count != null ? Number(row.packages_count) : null,
  }));
}
