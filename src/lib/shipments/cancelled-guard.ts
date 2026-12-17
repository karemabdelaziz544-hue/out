/**
 * Pure Shipment Lifecycle & Cancellation Guards
 *
 * Kept separate from "use server" modules so synchronous helpers can be
 * imported cleanly by client components, server queries, and unit tests.
 */

export const CANCELLED_SHIPMENT_ERROR =
  "لا يمكن تنفيذ أي إجراء على شحنة ملغاة.";

export function isShipmentCancelled(status: string | null | undefined): boolean {
  return status === "cancelled";
}

export interface ShipmentDeleteFacts {
  status: string;
  documentsCount: number;
  completedStagesCount: number;
  pricingCount: number;
  obligationsCount: number;
  transactionsCount: number;
}

export interface ShipmentDeleteEligibility {
  eligible: boolean;
  blockers: string[];
  errorMessage?: string;
}

/**
 * Evaluates strict admin-delete eligibility (zero activity, draft only).
 */
export function evaluateShipmentDeleteEligibility(
  facts: ShipmentDeleteFacts,
): ShipmentDeleteEligibility {
  const blockers: string[] = [];

  if (facts.status !== "draft") {
    blockers.push("حالة الشحنة ليست مسودة (draft)");
  }
  if (facts.documentsCount > 0) {
    blockers.push(`يوجد ${facts.documentsCount} مستندات مرفقة بالشحنة`);
  }
  if (facts.completedStagesCount > 0) {
    blockers.push(`يوجد ${facts.completedStagesCount} مراحل مكتملة`);
  }

  const financialRows =
    facts.pricingCount + facts.obligationsCount + facts.transactionsCount;
  if (financialRows > 0) {
    const parts: string[] = [];
    if (facts.pricingCount > 0) parts.push("تسعير");
    if (facts.obligationsCount > 0) parts.push("مطالبات جمركية");
    if (facts.transactionsCount > 0) parts.push("قيود مالية");
    blockers.push(`يوجد سجلات مالية أو تسوية (${parts.join("، ")})`);
  }

  if (blockers.length === 0) {
    return { eligible: true, blockers: [] };
  }

  return {
    eligible: false,
    blockers,
    errorMessage: `لا يمكن حذف هذه الشحنة نهائيًا للأسباب التالية: ${blockers.join("؛ ")}. يمكنك استخدام «إلغاء الشحنة» بدلًا من الحذف.`,
  };
}
