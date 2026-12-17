/**
 * Shipment Search & Sorting Helpers
 *
 * Pure helpers shared by `getAdminShipments` and `/shipments` UI so search
 * covers shipment columns plus joined company/customer fields, and sorting works
 * deterministically across direct and joined columns.
 */

import type {
  AdminShipmentItem,
  ShipmentSortField,
  SortDirection,
} from "@/types";

export const VALID_SHIPMENT_SORT_FIELDS: readonly ShipmentSortField[] = [
  "reference",
  "company",
  "customer",
  "status",
  "date",
] as const;

export function sanitizeShipmentSearchTerm(query: string): string {
  return query.trim().replace(/[%_,()*]/g, "").trim();
}

export function normalizeShipmentSort(
  sort?: string | null,
  dir?: string | null,
): { field: ShipmentSortField; dir: SortDirection } {
  const field: ShipmentSortField = VALID_SHIPMENT_SORT_FIELDS.includes(
    sort as ShipmentSortField,
  )
    ? (sort as ShipmentSortField)
    : "date";

  const normalizedDir: SortDirection =
    dir === "asc" || dir === "desc"
      ? dir
      : field === "date"
        ? "desc"
        : "asc";

  return { field, dir: normalizedDir };
}

export function buildShipmentSearchOrClause({
  query,
  matchingCompanyIds = [],
  matchingCustomerIds = [],
}: {
  query: string;
  matchingCompanyIds?: string[];
  matchingCustomerIds?: string[];
}): string | null {
  const cleanQ = sanitizeShipmentSearchTerm(query);
  if (!cleanQ) return null;

  const clauses = [
    `reference_number.ilike.%${cleanQ}%`,
    `goods_description.ilike.%${cleanQ}%`,
    `supplier_name.ilike.%${cleanQ}%`,
    `port_of_arrival.ilike.%${cleanQ}%`,
  ];

  const cleanCompanyIds = matchingCompanyIds.filter(
    (id) => typeof id === "string" && id.trim().length > 0,
  );
  if (cleanCompanyIds.length > 0) {
    clauses.push(`company_id.in.(${cleanCompanyIds.join(",")})`);
  }

  const cleanCustomerIds = matchingCustomerIds.filter(
    (id) => typeof id === "string" && id.trim().length > 0,
  );
  if (cleanCustomerIds.length > 0) {
    clauses.push(`customer_id.in.(${cleanCustomerIds.join(",")})`);
  }

  return clauses.join(",");
}

export function sortJoinedShipmentRows<
  T extends {
    created_at: string;
    companies?: { name?: string | null } | null;
    profiles?: { full_name?: string | null; email?: string | null } | null;
  },
>(rows: T[], field: "company" | "customer", dir: SortDirection): T[] {
  const multiplier = dir === "asc" ? 1 : -1;

  return [...rows].sort((a, b) => {
    const valA =
      field === "company"
        ? (a.companies?.name || "").trim()
        : (a.profiles?.full_name || a.profiles?.email || "").trim();
    const valB =
      field === "company"
        ? (b.companies?.name || "").trim()
        : (b.profiles?.full_name || b.profiles?.email || "").trim();

    if (!valA && valB) return 1;
    if (valA && !valB) return -1;

    const cmp = valA.localeCompare(valB, "ar", { sensitivity: "base" });
    if (cmp !== 0) {
      return cmp * multiplier;
    }

    return (
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  });
}

export function sortAdminShipmentsByJoinedField(
  rows: AdminShipmentItem[],
  field: "company" | "customer",
  dir: SortDirection,
): AdminShipmentItem[] {
  const multiplier = dir === "asc" ? 1 : -1;

  return [...rows].sort((a, b) => {
    const valA =
      field === "company"
        ? (a.company_name || "").trim()
        : (a.customer_name || a.customer_email || "").trim();
    const valB =
      field === "company"
        ? (b.company_name || "").trim()
        : (b.customer_name || b.customer_email || "").trim();

    if (!valA && valB) return 1;
    if (valA && !valB) return -1;

    const cmp = valA.localeCompare(valB, "ar", { sensitivity: "base" });
    if (cmp !== 0) {
      return cmp * multiplier;
    }

    return (
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  });
}
