import { createAdminClient } from "@/lib/supabase/admin";

export interface AuthoritativeStage2CompletionContext {
  isPricingApproved: boolean;
  hasPriorPriceApproval: boolean;
  hasOpenInitialPricing: boolean;
  pricingStatus: string | null;
  customerApprovedAt: string | null;
}

/**
 * Fetches ONLY non-monetary Stage 02 approval status for a shipment whose
 * caller-side RLS read access has already been verified.
 *
 * Never returns prices, currencies, or financial figures.
 */
export async function getAuthoritativeStage2CompletionContext(
  shipmentId: string,
): Promise<AuthoritativeStage2CompletionContext | null> {
  if (!shipmentId) return null;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  try {
    const [pricingRes, pricingHistoryRes, stageHistoryRes] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("shipment_pricing") as any)
        .select("status, customer_approved_at")
        .eq("shipment_id", shipmentId)
        .maybeSingle(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("shipment_pricing_history") as any)
        .select("action")
        .eq("shipment_id", shipmentId)
        .eq("action", "customer_approved")
        .limit(1),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("shipment_stage_history") as any)
        .select("action")
        .eq("shipment_id", shipmentId)
        .in("action", ["customer_approved", "price_approved"])
        .limit(1),
    ]);

    const pricingRow = pricingRes?.data as {
      status?: string | null;
      customer_approved_at?: string | null;
    } | null;

    const pricingStatus = pricingRow?.status ?? null;
    const customerApprovedAt = pricingRow?.customer_approved_at ?? null;
    const isPricingApproved =
      pricingStatus === "customer_approved" || Boolean(customerApprovedAt);
    const hasPriorPriceApproval =
      (Array.isArray(pricingHistoryRes?.data) && pricingHistoryRes.data.length > 0) ||
      (Array.isArray(stageHistoryRes?.data) && stageHistoryRes.data.length > 0);
    const hasOpenInitialPricing =
      !hasPriorPriceApproval &&
      Boolean(pricingRow) &&
      pricingStatus !== "customer_approved";

    return {
      isPricingApproved,
      hasPriorPriceApproval,
      hasOpenInitialPricing,
      pricingStatus,
      customerApprovedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Best-effort persistence of `stage_2_pricing` completion once a customer
 * approves pricing, so the stage table itself stays authoritative for all roles.
 */
export async function persistStage2PricingCompleted(params: {
  shipmentId: string;
  completedAt: string;
  completedBy: string;
  note?: string;
}): Promise<void> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existing } = await (admin.from("shipment_customs_stages") as any)
      .select("id, status, completed_at, completed_by")
      .eq("shipment_id", params.shipmentId)
      .eq("stage_key", "stage_2_pricing")
      .maybeSingle();

    if (existing?.id) {
      if (existing.status === "completed") return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (admin.from("shipment_customs_stages") as any)
        .update({
          status: "completed",
          completed_at: existing.completed_at || params.completedAt,
          completed_by: existing.completed_by || params.completedBy,
          updated_by: params.completedBy,
        })
        .eq("id", existing.id);
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (admin.from("shipment_customs_stages") as any).upsert(
        {
          shipment_id: params.shipmentId,
          stage_key: "stage_2_pricing",
          stage_order: 2,
          title: "التسعير وموافقة العميل",
          status: "completed",
          is_applicable: true,
          outcome: params.note || "تم اعتماد التسعير",
          completed_at: params.completedAt,
          completed_by: params.completedBy,
          updated_by: params.completedBy,
        },
        { onConflict: "shipment_id,stage_key" },
      );
    }
  } catch {
    // Non-fatal: stage completion can still be derived from approval history.
  }
}
