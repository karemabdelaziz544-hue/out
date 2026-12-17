/**
 * Reconciled Customer Shipment Counters
 *
 * Single source of truth shared by `/dashboard` (`CustomerDashboardView`) and
 * `/my-shipments` (`MyShipmentsList`) so summary cards, list tabs, and raw
 * shipment statuses always partition into the exact same mutually exclusive
 * buckets: `in_progress + ready_for_external + delivered + draft === total`.
 */

import type { Shipment, ShipmentStatus } from "@/types";

export type CustomerShipmentBucket =
  | "draft"
  | "in_progress"
  | "ready_for_external"
  | "delivered";

export const CUSTOMER_ACTION_REQUIRED_STATUSES: readonly ShipmentStatus[] = [
  "price_proposed",
  "invoice_revision_required",
  "awaiting_shipment_documents",
] as const;

export interface CustomerShipmentsSummary {
  total: number;
  inProgress: number;
  readyForExternal: number;
  delivered: number;
  draft: number;
  actionRequired: number;
}

export function getCustomerShipmentBucket(
  status: string,
): CustomerShipmentBucket | null {
  if (status === "cancelled") return null;
  if (status === "draft") return "draft";
  if (status === "ready_for_external_stage") return "ready_for_external";
  if (status === "delivered") return "delivered";
  return "in_progress";
}

export function summarizeCustomerShipments(
  shipments: readonly Pick<Shipment, "status">[],
): CustomerShipmentsSummary {
  let inProgress = 0;
  let readyForExternal = 0;
  let delivered = 0;
  let draft = 0;
  let actionRequired = 0;

  for (const s of shipments) {
    const bucket = getCustomerShipmentBucket(s.status);
    if (!bucket) continue;
    if (bucket === "draft") draft++;
    else if (bucket === "ready_for_external") readyForExternal++;
    else if (bucket === "delivered") delivered++;
    else inProgress++;

    if ((CUSTOMER_ACTION_REQUIRED_STATUSES as readonly string[]).includes(s.status)) {
      actionRequired++;
    }
  }

  const total = inProgress + readyForExternal + delivered + draft;

  return {
    total,
    inProgress,
    readyForExternal,
    delivered,
    draft,
    actionRequired,
  };
}
