export interface DisplayNameLookupMaps {
  companyNames: Map<string, string>;
  customerNames: Map<string, string>;
}

export interface ShipmentDisplayRow {
  company_id?: string | null;
  customer_id?: string | null;
  company_name?: string | null;
  customer_name?: string | null;
}

const MISSING_COMPANY_LABEL = "شركة غير محددة";

/**
 * Pure helper to enrich shipment rows with read-only company and customer
 * display names when RLS hides joined relation rows from field roles
 * (e.g., scout / inspector).
 */
export function resolveMissingShipmentDisplayNames<T extends ShipmentDisplayRow>(
  rows: T[],
  lookups: DisplayNameLookupMaps,
): T[] {
  return rows.map((row) => {
    const hasCompany =
      Boolean(row.company_name) && row.company_name !== MISSING_COMPANY_LABEL;
    const resolvedCompany = hasCompany
      ? row.company_name!
      : (row.company_id ? lookups.companyNames.get(row.company_id) : null) ||
        MISSING_COMPANY_LABEL;

    const resolvedCustomer =
      row.customer_name ||
      (row.customer_id ? lookups.customerNames.get(row.customer_id) : null) ||
      null;

    return {
      ...row,
      company_name: resolvedCompany,
      customer_name: resolvedCustomer,
    };
  });
}
