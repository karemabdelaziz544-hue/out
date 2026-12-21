/**
 * Unified Shipment Activity Log Helpers
 *
 * Ensures pricing events are written into `shipment_stage_history` and that
 * historical `shipment_pricing_history` entries are merged without duplication
 * when rendering the shipment activity log ("سجل النشاط والمراحل").
 */

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { inspectServiceRoleKey } from "@/lib/notifications/queries";
import { formatShipmentActivityActionLabel } from "./price-correction";
import type { Database } from "@/types/database";
import type { ShipmentPricingHistoryItem, ShipmentStageHistoryItem } from "@/types";

export { formatShipmentActivityActionLabel };

const DEDUPE_WINDOW_MS = 10_000;

export function buildPricingActivityNote(item: {
  action: string;
  estimated_min_price?: number | null;
  estimated_max_price?: number | null;
  final_price?: number | null;
  currency?: string | null;
  notes?: string | null;
}): string {
  if (item.notes?.trim()) return item.notes.trim();
  const currency = item.currency || "EGP";
  switch (item.action) {
    case "estimate_created":
      return `تم تقديم تقدير مبدئي للسعر (${item.estimated_min_price ?? "—"} – ${item.estimated_max_price ?? "—"} ${currency})`;
    case "negotiation_requested":
      return "طلب العميل التفاوض على عرض السعر";
    case "final_price_set":
      return `تم تحديد السعر النهائي (${item.final_price ?? "—"} ${currency})`;
    case "customer_approved":
      return item.final_price !== null && item.final_price !== undefined
        ? `تم اعتماد السعر النهائي (${item.final_price} ${currency})`
        : "تم اعتماد عرض السعر من العميل";
    case "price_corrected_after_settlement":
      return item.final_price !== null && item.final_price !== undefined
        ? `تم تصحيح سعر الخدمة بعد التسوية إلى (${item.final_price} ${currency})`
        : "تم تصحيح سعر الخدمة بعد التسوية";
    default:
      return formatShipmentActivityActionLabel(item.action);
  }
}

/**
 * Merge `shipment_pricing_history` into `shipment_stage_history` chronologically,
 * deduplicating any pricing event already recorded in `shipment_stage_history`.
 */
export function mergePricingIntoStageHistory(
  stageHistory: ShipmentStageHistoryItem[],
  pricingHistory: ShipmentPricingHistoryItem[],
): ShipmentStageHistoryItem[] {
  const merged: ShipmentStageHistoryItem[] = [...stageHistory];

  for (const ph of pricingHistory) {
    const phTime = new Date(ph.performed_at).getTime();
    const alreadyPresent = stageHistory.some((sh) => {
      if (sh.action !== ph.action) return false;
      const shTime = new Date(sh.performed_at).getTime();
      if (Number.isNaN(phTime) || Number.isNaN(shTime)) return true;
      return Math.abs(shTime - phTime) <= DEDUPE_WINDOW_MS;
    });

    if (!alreadyPresent) {
      merged.push({
        id: `pricing-${ph.id}`,
        shipment_id: ph.shipment_id,
        action: ph.action,
        note: buildPricingActivityNote(ph),
        performed_by: ph.performed_by,
        performed_by_name: ph.performed_by_name ?? null,
        performed_by_email: ph.performed_by_email ?? null,
        performed_at: ph.performed_at,
      });
    }
  }

  return merged.sort((a, b) => {
    const ta = new Date(a.performed_at).getTime();
    const tb = new Date(b.performed_at).getTime();
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });
}

/**
 * Record an event in `shipment_stage_history`.
 * Uses the validated service-role client when `useAdminClient` is true (e.g. customer-triggered
 * pricing actions where table RLS restricts direct customer inserts to `shipment_stage_history`).
 */
export async function recordShipmentActivityEvent({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase,
  shipmentId,
  action,
  note,
  performedBy,
  useAdminClient = false,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  shipmentId: string;
  action: string;
  note: string | null;
  performedBy: string | null;
  useAdminClient?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    let writer = supabase;
    if (useAdminClient) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      const keyCheck = inspectServiceRoleKey(serviceKey);
      if (url && keyCheck.valid) {
        writer = createSupabaseClient<Database>(url, serviceKey!, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (writer.from("shipment_stage_history") as any).insert({
      shipment_id: shipmentId,
      action,
      note,
      performed_by: performedBy,
      performed_at: new Date().toISOString(),
    });

    if (error) {
      console.error("[activity-log] Failed to insert shipment_stage_history event:", {
        shipmentId,
        action,
        code: error.code,
        message: error.message,
      });
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[activity-log] Unexpected error recording activity event:", {
      shipmentId,
      action,
      error: message,
    });
    return { ok: false, error: message };
  }
}
