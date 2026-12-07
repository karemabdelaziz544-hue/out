/**
 * Documents Search Filter Builder
 *
 * Ensures admin and customer document search covers every displayed column:
 * customer name, customer email, shipment reference, Arabic/English document type,
 * title, and file name.
 */

import { findMatchingDocumentTypeKeys } from "./formatters";

function sanitizeOrValue(val: string): string {
  // Remove commas and parentheses that could break PostgREST `.or(...)` syntax
  return val.replace(/[,()]/g, "").trim();
}

export function buildDocumentSearchOrClause({
  query,
  matchingCustomerIds = [],
  matchingShipmentIds = [],
}: {
  query: string;
  matchingCustomerIds?: string[];
  matchingShipmentIds?: string[];
}): string | null {
  const clean = sanitizeOrValue(query);
  if (!clean) return null;

  const clauses: string[] = [
    `title.ilike.%${clean}%`,
    `file_name.ilike.%${clean}%`,
    `document_type.ilike.%${clean}%`,
  ];

  const typeKeys = findMatchingDocumentTypeKeys(clean)
    .map(sanitizeOrValue)
    .filter(Boolean);
  if (typeKeys.length > 0) {
    clauses.push(`document_type.in.(${typeKeys.join(",")})`);
  }

  const safeCustomerIds = matchingCustomerIds
    .map(sanitizeOrValue)
    .filter(Boolean);
  if (safeCustomerIds.length > 0) {
    clauses.push(`customer_id.in.(${safeCustomerIds.join(",")})`);
  }

  const safeShipmentIds = matchingShipmentIds
    .map(sanitizeOrValue)
    .filter(Boolean);
  if (safeShipmentIds.length > 0) {
    clauses.push(`shipment_id.in.(${safeShipmentIds.join(",")})`);
  }

  return clauses.join(",");
}
