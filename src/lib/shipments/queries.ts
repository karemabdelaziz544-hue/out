/**
 * Shipment Data Queries — Server Side
 *
 * Secure database queries for Customer and Admin shipments.
 * Enforces customer isolation, role authorization, and attaches signed URLs for shipment documents.
 */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth, requireRole } from "@/lib/auth/guards";
import { resolveMissingShipmentDisplayNames } from "./display-names";
import { isValidShipmentUuid } from "./access-outcome";

export { resolveMissingShipmentDisplayNames } from "./display-names";
import { getCustomerCompany, getCompanyById } from "@/lib/company/queries";
import type {
  Shipment,
  AdminShipmentItem,
  ShipmentFilters,
  DocumentItem,
  DocumentStatus,
  Company,
  Customer,
  ShipmentPricing,
  ShipmentPricingHistoryItem,
  ShipmentInvoiceReview,
  ShipmentAcid,
  ShipmentAcidHistoryItem,
  ShipmentDocumentReviewItem,
  ShipmentDocumentProgress,
  FinalShipmentDocumentType,
  ShipmentStageHistoryItem,
  ShipmentExternalOperation,
} from "@/types";
import { matchFinalDocumentType } from "@/types/document";
import { getShipmentExternalOperations } from "./external-operations-queries";
import { getShipmentCustomsJourney } from "./journey-queries";
import {
  getShipmentFinancialSummaryQuery,
  getShipmentCustomsObligationsQuery,
  getShipmentFinancialTransactionsQuery,
} from "./financial-queries";
import { mergePricingIntoStageHistory } from "./activity-log";
import {
  buildShipmentSearchOrClause,
  normalizeShipmentSort,
  sanitizeShipmentSearchTerm,
  sortJoinedShipmentRows,
} from "./search";
import type { ShipmentCustomsJourney } from "@/types/journey";
import type {
  ShipmentCustomsObligation,
  ShipmentFinancialSummary,
  ShipmentFinancialTransaction,
} from "@/types/financial";

/**
 * Helper to generate signed URLs for a batch of documents from the 'documents' bucket.
 */
async function attachSignedUrls(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  documents: DocumentItem[],
): Promise<DocumentItem[]> {
  if (documents.length === 0) return [];

  const promises = documents.map(async (doc) => {
    if (!doc.file_path) return doc;
    try {
      const { data } = await supabase.storage
        .from("documents")
        .createSignedUrl(doc.file_path, 3600);
      return {
        ...doc,
        file_url: data?.signedUrl || doc.file_url || null,
      };
    } catch {
      return doc;
    }
  });

  return Promise.all(promises);
}

/**
 * Fetch all shipments belonging to the authenticated customer's company.
 * Returns an empty array if the customer has no linked company.
 */
export async function getCustomerShipments(): Promise<Shipment[]> {
  await requireAuth();
  const company = await getCustomerCompany();

  if (!company) {
    return [];
  }

  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipments") as any)
    .select(`
      *,
      shipment_pricing (*),
      shipment_acids (*)
    `)
    .eq("company_id", company.id)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });

  if (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[getCustomerShipments] Query error:", error.message);
    }
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((row: any) => {
    const pricingRaw = Array.isArray(row.shipment_pricing)
      ? row.shipment_pricing[0]
      : row.shipment_pricing;
    const pricing = pricingRaw
      ? {
          ...pricingRaw,
          estimated_min_price: Number(pricingRaw.estimated_min_price),
          estimated_max_price: Number(pricingRaw.estimated_max_price),
          final_price:
            pricingRaw.final_price !== null ? Number(pricingRaw.final_price) : null,
        }
      : null;

    const acidRaw = Array.isArray(row.shipment_acids)
      ? row.shipment_acids[0]
      : row.shipment_acids;
    const acid: ShipmentAcid | null = acidRaw ? (acidRaw as ShipmentAcid) : null;

    return {
      ...row,
      pricing,
      acid,
    } as Shipment;
  });
}

/**
 * Fetch a single shipment by ID for the current authenticated user.
 * Ensures customer can only view shipments belonging to their company.
 */
export async function getShipmentById(id: string): Promise<Shipment | null> {
  if (!id) return null;
  const currentUser = await requireAuth();
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipments") as any)
    .select(`
      *,
      shipment_acids (*)
    `)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.error("[getShipmentById] Query error:", error.message);
    }
    return null;
  }

  const acidRaw = Array.isArray(data.shipment_acids)
    ? data.shipment_acids[0]
    : data.shipment_acids;
  const acid: ShipmentAcid | null = acidRaw ? (acidRaw as ShipmentAcid) : null;

  const shipment: Shipment = {
    ...data,
    acid,
  };

  // If user is a customer, verify ownership via company or customer_id
  if (currentUser.role === "customer") {
    const company = await getCustomerCompany();
    if (!company || shipment.company_id !== company.id) {
      return null;
    }
  }

  return shipment;
}

/**
 * Fetch shipment documents from the existing 'documents' table for a given shipment,
 * and attach secure signed URLs.
 */
export async function getShipmentDocuments(
  shipmentId: string,
): Promise<DocumentItem[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("documents") as any)
    .select(`
      *,
      profiles:customer_id ( full_name, email, phone )
    `)
    .eq("shipment_id", shipmentId)
    .order("created_at", { ascending: false });

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.error("[getShipmentDocuments] Query error:", error.message);
    }
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawDocs: DocumentItem[] = (data || []).map((row: any) => ({
    id: row.id,
    title: row.title || row.file_name || "مستند شحنة",
    file_name: row.file_name,
    file_path: row.file_path,
    file_url: null,
    file_type: row.mime_type ?? null,
    file_size: row.file_size ? Number(row.file_size) : null,
    document_type: row.document_type ?? null,
    status: (row.status as DocumentStatus) || "pending",
    approved_at: row.approved_at ?? null,
    approved_by: row.approved_by ?? null,
    review_note: row.review_note ?? null,
    reviewed_at: row.reviewed_at ?? null,
    reviewed_by: row.reviewed_by ?? null,
    customer_id: row.customer_id,
    customer_name: row.profiles?.full_name ?? null,
    customer_email: row.profiles?.email ?? null,
    customer_phone: row.profiles?.phone ?? null,
    company_id: row.company_id ?? null,
    shipment_id: row.shipment_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  return attachSignedUrls(supabase, rawDocs);
}

export interface AdminShipmentsResult {
  shipments: AdminShipmentItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Fetch all shipments for Admin with pagination, search, and status filter.
 * Includes joined company name and customer contact details.
 */
export async function getAdminShipments({
  query,
  status = "all",
  sort,
  dir,
  page = 1,
  pageSize = 10,
}: ShipmentFilters = {}): Promise<AdminShipmentsResult> {
  const currentUser = await requireRole(["admin", "manager", "data_entry", "inspector", "scout"]);
  const isSuperAdmin = currentUser.role === "admin" || currentUser.role === "manager";
  const isFieldRole = currentUser.role === "scout" || currentUser.role === "inspector";
  const supabase = await createClient();

  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(50, Math.max(1, Number(pageSize) || 10));
  const from = (safePage - 1) * safePageSize;
  const to = from + safePageSize - 1;
  const normalizedSort = normalizeShipmentSort(sort, dir);

  // Scouts and inspectors see ONLY shipments where they are explicitly assigned
  let assignedShipmentIds: string[] | null = null;
  if (isFieldRole) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: stageRows } = await (supabase.from("shipment_customs_stages") as any)
      .select("shipment_id")
      .eq("assigned_to", currentUser.id);

    assignedShipmentIds = Array.from(
      new Set(
        ((stageRows || []) as Array<{ shipment_id?: string | null }>)
          .map((r) => r.shipment_id)
          .filter((sid): sid is string => typeof sid === "string" && sid.length > 0),
      ),
    );

    if (assignedShipmentIds.length === 0) {
      return {
        shipments: [],
        totalCount: 0,
        page: safePage,
        pageSize: safePageSize,
        totalPages: 1,
      };
    }
  }

  // Helper client for read-only display name lookups scoped strictly to already-authorized rows
  let adminLookup: ReturnType<typeof createAdminClient> | null = null;
  const getAdminLookup = () => {
    if (adminLookup) return adminLookup;
    try {
      adminLookup = createAdminClient();
    } catch {
      adminLookup = null;
    }
    return adminLookup;
  };

  // Resolve matching companies & customers (name + email) so shipment search covers joined entities
  let searchOrClause: string | null = null;
  const cleanQ = query ? sanitizeShipmentSearchTerm(query) : "";
  if (cleanQ.length > 0) {
    let matchingCompanyIds: string[] = [];
    let matchingCustomerIds: string[] = [];

    if (isFieldRole && assignedShipmentIds) {
      // For scout/inspector, scope search to companies/customers of their assigned shipments only
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: assignedMeta } = await (supabase.from("shipments") as any)
        .select("company_id, customer_id")
        .in("id", assignedShipmentIds);
      const allowedCompIds = Array.from(
        new Set(
          ((assignedMeta || []) as Array<{ company_id?: string | null }>)
            .map((r) => r.company_id)
            .filter((cid): cid is string => Boolean(cid)),
        ),
      );
      const allowedCustIds = Array.from(
        new Set(
          ((assignedMeta || []) as Array<{ customer_id?: string | null }>)
            .map((r) => r.customer_id)
            .filter((cid): cid is string => Boolean(cid)),
        ),
      );
      const lookupClient = getAdminLookup();
      if (lookupClient) {
        const [compRes, custRes] = await Promise.all([
          allowedCompIds.length > 0
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("companies") as any)
                .select("id")
                .in("id", allowedCompIds)
                .ilike("name", `%${cleanQ}%`)
            : Promise.resolve({ data: [] }),
          allowedCustIds.length > 0
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("profiles") as any)
                .select("id")
                .in("id", allowedCustIds)
                .ilike("full_name", `%${cleanQ}%`)
            : Promise.resolve({ data: [] }),
        ]);
        matchingCompanyIds = ((compRes?.data || []) as Array<{ id?: string }>)
          .map((c) => c.id)
          .filter((cid): cid is string => typeof cid === "string" && cid.length > 0);
        matchingCustomerIds = ((custRes?.data || []) as Array<{ id?: string }>)
          .map((p) => p.id)
          .filter((cid): cid is string => typeof cid === "string" && cid.length > 0);
      }
    } else {
      const [matchingCompaniesRes, matchingProfilesRes] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase.from("companies") as any)
          .select("id")
          .ilike("name", `%${cleanQ}%`)
          .limit(500),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase.from("profiles") as any)
          .select("id")
          .or(`full_name.ilike.%${cleanQ}%,email.ilike.%${cleanQ}%`)
          .limit(500),
      ]);

      matchingCompanyIds = ((matchingCompaniesRes?.data || []) as Array<{ id?: string }>)
        .map((c) => c.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);
      matchingCustomerIds = ((matchingProfilesRes?.data || []) as Array<{ id?: string }>)
        .map((p) => p.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);
    }

    searchOrClause = buildShipmentSearchOrClause({
      query: cleanQ,
      matchingCompanyIds,
      matchingCustomerIds,
    });
  }

  const baseSelect = `
      *,
      companies:company_id ( name ),
      profiles:customer_id ( full_name, email, phone ),
      shipment_pricing (*),
      shipment_acids (*)
    `;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any[] | null = null;
  let count: number | null = null;
  let error: { message: string } | null = null;

  if (normalizedSort.field === "company" || normalizedSort.field === "customer") {
    // PostgREST cannot sort parent rows by a joined relation's column, so sort lightweight keys first.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let sortIndexQuery = (supabase.from("shipments") as any).select(
      `id, created_at, company_id, customer_id, companies:company_id ( name ), profiles:customer_id ( full_name, email )`,
    );

    if (assignedShipmentIds) {
      sortIndexQuery = sortIndexQuery.in("id", assignedShipmentIds);
    }
    if (status && status !== "all") {
      sortIndexQuery = sortIndexQuery.eq("status", status);
    } else {
      sortIndexQuery = sortIndexQuery.neq("status", "cancelled");
    }
    if (searchOrClause) {
      sortIndexQuery = sortIndexQuery.or(searchOrClause);
    }

    const sortIndexRes = await sortIndexQuery.range(0, 4999);
    if (sortIndexRes.error) {
      error = sortIndexRes.error;
    } else {
      let sortCandidates = (sortIndexRes.data || []) as Array<{
        id: string;
        created_at: string;
        company_id?: string | null;
        customer_id?: string | null;
        companies?: { name?: string | null } | null;
        profiles?: { full_name?: string | null; email?: string | null } | null;
      }>;

      if (isFieldRole) {
        const lookupClient = getAdminLookup();
        if (lookupClient) {
          const cIds = Array.from(new Set(sortCandidates.map((r) => r.company_id).filter((v): v is string => Boolean(v))));
          const pIds = Array.from(new Set(sortCandidates.map((r) => r.customer_id).filter((v): v is string => Boolean(v))));
          const [cRes, pRes] = await Promise.all([
            cIds.length > 0
              ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (lookupClient.from("companies") as any).select("id, name").in("id", cIds)
              : Promise.resolve({ data: [] }),
            pIds.length > 0
              ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (lookupClient.from("profiles") as any).select("id, full_name").in("id", pIds)
              : Promise.resolve({ data: [] }),
          ]);
          const compMap = new Map<string, string>(
            ((cRes?.data || []) as Array<{ id: string; name?: string | null }>)
              .filter((r) => r.name)
              .map((r) => [r.id, r.name as string]),
          );
          const custMap = new Map<string, string>(
            ((pRes?.data || []) as Array<{ id: string; full_name?: string | null }>)
              .filter((r) => r.full_name)
              .map((r) => [r.id, r.full_name as string]),
          );
          sortCandidates = sortCandidates.map((r) => ({
            ...r,
            companies: r.companies?.name
              ? r.companies
              : r.company_id && compMap.get(r.company_id)
                ? { name: compMap.get(r.company_id) }
                : r.companies,
            profiles: r.profiles?.full_name
              ? r.profiles
              : r.customer_id && custMap.get(r.customer_id)
                ? { full_name: custMap.get(r.customer_id), email: null }
                : r.profiles,
          }));
        }
      }

      const sortedRows = sortJoinedShipmentRows(
        sortCandidates,
        normalizedSort.field,
        normalizedSort.dir,
      );

      count = sortedRows.length;
      const pageIds = sortedRows.slice(from, to + 1).map((r) => r.id);

      if (pageIds.length === 0) {
        data = [];
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const pageRes = await (supabase.from("shipments") as any)
          .select(baseSelect)
          .in("id", pageIds);
        if (pageRes.error) {
          error = pageRes.error;
        } else {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const byId = new Map<string, any>((pageRes.data || []).map((r: any) => [r.id, r]));
          data = pageIds.map((id) => byId.get(id)).filter(Boolean);
        }
      }
    }
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let dbQuery = (supabase.from("shipments") as any).select(baseSelect, { count: "exact" });

    if (assignedShipmentIds) {
      dbQuery = dbQuery.in("id", assignedShipmentIds);
    }

    if (status && status !== "all") {
      dbQuery = dbQuery.eq("status", status);
    } else {
      dbQuery = dbQuery.neq("status", "cancelled");
    }

    if (searchOrClause) {
      dbQuery = dbQuery.or(searchOrClause);
    }

    const directColumn =
      normalizedSort.field === "reference"
        ? "reference_number"
        : normalizedSort.field === "status"
          ? "status"
          : "created_at";

    dbQuery = dbQuery.order(directColumn, { ascending: normalizedSort.dir === "asc" });
    if (directColumn !== "created_at") {
      dbQuery = dbQuery.order("created_at", { ascending: false });
    }
    dbQuery = dbQuery.range(from, to);

    const res = await dbQuery;
    data = res.data;
    count = res.count;
    error = res.error;
  }

  if (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[getAdminShipments] Query error:", error.message);
    }
    return {
      shipments: [],
      totalCount: 0,
      page: safePage,
      pageSize: safePageSize,
      totalPages: 1,
    };
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mappedShipments: AdminShipmentItem[] = (data || []).map((row: any) => {
    const pricingRaw = Array.isArray(row.shipment_pricing)
      ? row.shipment_pricing[0]
      : row.shipment_pricing;
    const pricing = isSuperAdmin && pricingRaw
      ? {
          ...pricingRaw,
          estimated_min_price: Number(pricingRaw.estimated_min_price),
          estimated_max_price: Number(pricingRaw.estimated_max_price),
          final_price:
            pricingRaw.final_price !== null ? Number(pricingRaw.final_price) : null,
        }
      : null;

    const acidRaw = Array.isArray(row.shipment_acids)
      ? row.shipment_acids[0]
      : row.shipment_acids;
    const acid: ShipmentAcid | null = acidRaw ? (acidRaw as ShipmentAcid) : null;

    return {
      id: row.id,
      company_id: row.company_id,
      customer_id: row.customer_id,
      created_by: row.created_by,
      reference_number: row.reference_number,
      status: row.status,
      supplier_name: row.supplier_name,
      country_of_origin: row.country_of_origin,
      port_of_arrival: row.port_of_arrival,
      goods_description: row.goods_description,
      packages_count: row.packages_count,
      package_type: row.package_type,
      gross_weight: row.gross_weight,
      notes: row.notes,
      created_at: row.created_at,
      updated_at: row.updated_at,
      company_name: row.companies?.name || "شركة غير محددة",
      customer_name: row.profiles?.full_name || null,
      customer_email: isFieldRole ? null : row.profiles?.email || null,
      customer_phone: isFieldRole ? null : row.profiles?.phone || null,
      pricing,
      acid,
    };
  });

  // Read-only display name enrichment for field roles (RLS hides joined company/profile rows)
  let shipments = mappedShipments;
  if (isFieldRole && mappedShipments.length > 0) {
    const missingCompanyIds = Array.from(
      new Set(
        mappedShipments
          .filter((r) => (!r.company_name || r.company_name === "شركة غير محددة") && r.company_id)
          .map((r) => r.company_id),
      ),
    );
    const missingCustomerIds = Array.from(
      new Set(
        mappedShipments
          .filter((r) => !r.customer_name && r.customer_id)
          .map((r) => r.customer_id),
      ),
    );

    if (missingCompanyIds.length > 0 || missingCustomerIds.length > 0) {
      const lookupClient = getAdminLookup();
      if (lookupClient) {
        const [compLookupRes, custLookupRes] = await Promise.all([
          missingCompanyIds.length > 0
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("companies") as any)
                .select("id, name")
                .in("id", missingCompanyIds)
            : Promise.resolve({ data: [] }),
          missingCustomerIds.length > 0
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("profiles") as any)
                .select("id, full_name")
                .in("id", missingCustomerIds)
            : Promise.resolve({ data: [] }),
        ]);

        const companyNames = new Map<string, string>(
          ((compLookupRes?.data || []) as Array<{ id: string; name?: string | null }>)
            .filter((r) => Boolean(r.name))
            .map((r) => [r.id, r.name as string]),
        );
        const customerNames = new Map<string, string>(
          ((custLookupRes?.data || []) as Array<{ id: string; full_name?: string | null }>)
            .filter((r) => Boolean(r.full_name))
            .map((r) => [r.id, r.full_name as string]),
        );

        shipments = resolveMissingShipmentDisplayNames(mappedShipments, {
          companyNames,
          customerNames,
        });
      }
    }
  }

  return {
    shipments,
    totalCount,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
  };
}

export interface AdminShipmentDetailsResult {
  shipment: Shipment;
  company: Company | null;
  customer: Customer | null;
  documents: DocumentItem[];
  pricing: ShipmentPricing | null;
  pricingHistory: ShipmentPricingHistoryItem[];
  invoiceReviews: ShipmentInvoiceReview[];
  acid: ShipmentAcid | null;
  acidHistory: ShipmentAcidHistoryItem[];
  documentReviews: ShipmentDocumentReviewItem[];
  stageHistory: ShipmentStageHistoryItem[];
  externalOperations: ShipmentExternalOperation[];
  journey?: ShipmentCustomsJourney | null;
  financialSummary?: ShipmentFinancialSummary | null;
  customsObligations?: ShipmentCustomsObligation[];
  financialTransactions?: ShipmentFinancialTransaction[];
}

/**
 * Fetch the audit trail history of invoice reviews for a shipment.
 */
export async function getShipmentInvoiceReviews(
  shipmentId: string,
): Promise<ShipmentInvoiceReview[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_invoice_reviews") as any)
    .select(`
      *,
      profiles:performed_by ( full_name )
    `)
    .eq("shipment_id", shipmentId)
    .order("performed_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((row: any) => ({
    id: row.id,
    shipment_id: row.shipment_id,
    document_id: row.document_id,
    action: row.action,
    note: row.note,
    performed_by: row.performed_by,
    performed_by_name: row.profiles?.full_name || null,
    performed_at: row.performed_at,
  }));
}

/**
 * Fetch the pricing record for a given shipment.
 */
export async function getShipmentPricing(
  shipmentId: string,
): Promise<ShipmentPricing | null> {
  if (!shipmentId) return null;
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_pricing") as any)
    .select(`
      *,
      approver:customer_approved_by ( full_name )
    `)
    .eq("shipment_id", shipmentId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return {
    ...data,
    estimated_min_price: Number(data.estimated_min_price),
    estimated_max_price: Number(data.estimated_max_price),
    final_price: data.final_price !== null ? Number(data.final_price) : null,
    customer_approved_by_name: data.approver?.full_name || null,
  } as ShipmentPricing;
}

/**
 * Fetch the audit trail history of pricing events for a shipment.
 */
export async function getShipmentPricingHistory(
  shipmentId: string,
): Promise<ShipmentPricingHistoryItem[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_pricing_history") as any)
    .select(`
      *,
      profiles:performed_by ( full_name, email )
    `)
    .eq("shipment_id", shipmentId)
    .order("performed_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((row: any) => ({
    id: row.id,
    shipment_id: row.shipment_id,
    pricing_id: row.pricing_id,
    action: row.action,
    estimated_min_price:
      row.estimated_min_price !== null ? Number(row.estimated_min_price) : null,
    estimated_max_price:
      row.estimated_max_price !== null ? Number(row.estimated_max_price) : null,
    final_price: row.final_price !== null ? Number(row.final_price) : null,
    currency: row.currency || "EGP",
    performed_by: row.performed_by,
    performed_by_name: row.profiles?.full_name || null,
    performed_by_email: row.profiles?.email || null,
    performed_at: row.performed_at,
    notes: row.notes,
  }));
}

/**
 * Fetch the ACID record for a given shipment.
 */
export async function getShipmentAcid(
  shipmentId: string,
): Promise<ShipmentAcid | null> {
  if (!shipmentId) return null;
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_acids") as any)
    .select(`
      *,
      creator:created_by ( full_name ),
      updater:updated_by ( full_name )
    `)
    .eq("shipment_id", shipmentId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return {
    ...data,
    created_by_name: data.creator?.full_name || null,
    updated_by_name: data.updater?.full_name || null,
  } as ShipmentAcid;
}

/**
 * Fetch the audit trail history of ACID events for a shipment.
 */
export async function getShipmentAcidHistory(
  shipmentId: string,
): Promise<ShipmentAcidHistoryItem[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_acid_history") as any)
    .select(`
      *,
      profiles:performed_by ( full_name )
    `)
    .eq("shipment_id", shipmentId)
    .order("performed_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((row: any) => ({
    id: row.id,
    shipment_acid_id: row.shipment_acid_id,
    shipment_id: row.shipment_id,
    action: row.action,
    old_status: row.old_status,
    new_status: row.new_status,
    acid_number: row.acid_number,
    notes: row.notes,
    performed_by: row.performed_by,
    performed_by_name: row.profiles?.full_name || null,
    performed_at: row.performed_at,
  }));
}

/**
 * Fetch comprehensive shipment details for Admin view:
 * Shipment data + Company details + Customer details + Shipment Documents + Pricing + History + Invoice Reviews + ACID.
 */
export async function getAdminShipmentDetails(
  id: string,
): Promise<AdminShipmentDetailsResult | null> {
  const currentUser = await requireRole(["admin", "manager", "data_entry", "inspector", "scout"]);
  const isSuperAdmin = currentUser.role === "admin" || currentUser.role === "manager";
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: shipmentRow, error } = await (supabase.from("shipments") as any)
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !shipmentRow) {
    if (process.env.NODE_ENV === "development" && error) {
      console.error("[getAdminShipmentDetails] Query error:", error.message);
    }
    return null;
  }

  const shipment = shipmentRow as Shipment;

  const [
    company,
    customerRes,
    documents,
    pricing,
    pricingHistory,
    invoiceReviews,
    acid,
    acidHistory,
    documentReviews,
    stageHistory,
    externalOperations,
    journey,
    financialSummaryRes,
    customsObligationsRes,
    financialTransactionsRes,
  ] = await Promise.all([
    getCompanyById(shipment.company_id),
    supabase
      .from("profiles")
      .select("*")
      .eq("id", shipment.customer_id)
      .maybeSingle(),
    getShipmentDocuments(shipment.id),
    isSuperAdmin ? getShipmentPricing(shipment.id) : Promise.resolve(null),
    isSuperAdmin ? getShipmentPricingHistory(shipment.id) : Promise.resolve([]),
    getShipmentInvoiceReviews(shipment.id),
    getShipmentAcid(shipment.id),
    getShipmentAcidHistory(shipment.id),
    getShipmentDocumentReviews(shipment.id),
    getShipmentStageHistory(shipment.id),
    getShipmentExternalOperations(shipment.id),
    getShipmentCustomsJourney(shipment.id),
    isSuperAdmin
      ? getShipmentFinancialSummaryQuery(shipment.id)
      : Promise.resolve({ success: false as const }),
    isSuperAdmin
      ? getShipmentCustomsObligationsQuery(shipment.id)
      : Promise.resolve({ success: false as const }),
    isSuperAdmin
      ? getShipmentFinancialTransactionsQuery(shipment.id)
      : Promise.resolve({ success: false as const }),
  ]);

  const financialSummary =
    financialSummaryRes.success && "data" in financialSummaryRes && financialSummaryRes.data
      ? financialSummaryRes.data
      : null;

  const customsObligations =
    customsObligationsRes.success && "data" in customsObligationsRes && customsObligationsRes.data
      ? customsObligationsRes.data
      : [];

  const financialTransactions =
    financialTransactionsRes.success &&
    "data" in financialTransactionsRes &&
    financialTransactionsRes.data?.scope === "staff_full"
      ? financialTransactionsRes.data.transactions
      : [];

  // Read-only display name fallback for field roles when RLS hides company/profile rows
  let resolvedCompany = company;
  let resolvedCustomer = (customerRes.data as unknown as Customer) || null;
  if ((!resolvedCompany && shipment.company_id) || (!resolvedCustomer && shipment.customer_id)) {
    const isFieldRole = currentUser.role === "scout" || currentUser.role === "inspector";
    if (isFieldRole) {
      try {
        const lookupClient = createAdminClient();
        const [compFallbackRes, custFallbackRes] = await Promise.all([
          !resolvedCompany && shipment.company_id
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("companies") as any)
                .select("id, name, created_at, updated_at")
                .eq("id", shipment.company_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          !resolvedCustomer && shipment.customer_id
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (lookupClient.from("profiles") as any)
                .select("id, full_name, role, is_active, created_at, updated_at")
                .eq("id", shipment.customer_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        if (!resolvedCompany && compFallbackRes?.data) {
          resolvedCompany = {
            id: compFallbackRes.data.id,
            name: compFallbackRes.data.name,
            commercial_registration_number: null,
            tax_card_number: null,
            import_card_number: null,
            vat_number: null,
            address: null,
            phone: null,
            email: null,
            created_at: compFallbackRes.data.created_at,
            updated_at: compFallbackRes.data.updated_at,
          };
        }
        if (!resolvedCustomer && custFallbackRes?.data) {
          resolvedCustomer = {
            id: custFallbackRes.data.id,
            full_name: custFallbackRes.data.full_name,
            email: "",
            phone: null,
            avatar_url: null,
            role: "customer",
            is_active: Boolean(custFallbackRes.data.is_active),
            company_id: shipment.company_id || null,
            created_at: custFallbackRes.data.created_at,
            updated_at: custFallbackRes.data.updated_at,
          };
        }
      } catch {
        // Ignore lookup error and fall back gracefully
      }
    }
  }

  return {
    shipment,
    company: resolvedCompany,
    customer: resolvedCustomer,
    documents,
    pricing,
    pricingHistory,
    invoiceReviews,
    acid,
    acidHistory,
    documentReviews,
    stageHistory,
    externalOperations,
    journey,
    financialSummary,
    customsObligations,
    financialTransactions,
  };
}

/**
 * Fetch the audit trail history of final shipment document reviews.
 */
export async function getShipmentDocumentReviews(
  shipmentId: string,
): Promise<ShipmentDocumentReviewItem[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("shipment_document_reviews") as any)
    .select(`
      *,
      profiles:performed_by ( full_name )
    `)
    .eq("shipment_id", shipmentId)
    .order("performed_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((row: any) => ({
    id: row.id,
    document_id: row.document_id,
    shipment_id: row.shipment_id,
    document_type: row.document_type,
    action: row.action,
    note: row.note,
    performed_by: row.performed_by,
    performed_by_name: row.profiles?.full_name || null,
    performed_at: row.performed_at,
  }));
}

/**
 * Fetch the unified audit trail history of shipment stage transitions & pricing events.
 */
export async function getShipmentStageHistory(
  shipmentId: string,
): Promise<ShipmentStageHistoryItem[]> {
  if (!shipmentId) return [];
  const supabase = await createClient();

  const [stageRes, pricingHistory] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from("shipment_stage_history") as any)
      .select(`
        *,
        profiles:performed_by ( full_name, email )
      `)
      .eq("shipment_id", shipmentId)
      .order("performed_at", { ascending: true }),
    getShipmentPricingHistory(shipmentId),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stageItems: ShipmentStageHistoryItem[] = ((stageRes?.data || []) as any[]).map((row: any) => ({
    id: row.id,
    shipment_id: row.shipment_id,
    action: row.action,
    note: row.note,
    performed_by: row.performed_by,
    performed_by_name: row.profiles?.full_name || null,
    performed_by_email: row.profiles?.email || null,
    performed_at: row.performed_at,
  }));

  return mergePricingIntoStageHistory(stageItems, pricingHistory);
}

/**
 * Calculate the progress metrics for the 4 core final shipment documents.
 */
export function calculateShipmentDocumentProgress(
  documents: DocumentItem[],
): ShipmentDocumentProgress {
  const finalDocs = new Map<FinalShipmentDocumentType, DocumentItem>();

  for (const doc of documents) {
    const matched = matchFinalDocumentType(doc.document_type);
    if (matched) {
      finalDocs.set(matched, doc);
    }
  }

  let approvedCount = 0;
  let pendingCount = 0;
  let revisionCount = 0;

  for (const doc of finalDocs.values()) {
    if (doc.status === "approved") {
      approvedCount++;
    } else if (doc.status === "revision_required") {
      revisionCount++;
    } else {
      pendingCount++;
    }
  }

  const uploadedCount = finalDocs.size;
  const totalRequired = 4;
  const missingCount = Math.max(0, totalRequired - uploadedCount);

  return {
    totalRequired,
    uploadedCount,
    approvedCount,
    pendingCount,
    revisionCount,
    missingCount,
    isAllUploaded: uploadedCount >= totalRequired,
    isAllApproved: approvedCount >= totalRequired,
  };
}

/**
 * Minimal existence check using the admin client so shipment detail pages can
 * show the 403 unauthorized page instead of 404 when a signed-in user lacks
 * access to an existing shipment. Returns ONLY a boolean and leaks zero fields.
 */
export async function shipmentExistsById(id: string): Promise<boolean> {
  if (!id || !isValidShipmentUuid(id)) {
    return false;
  }

  try {
    const admin = createAdminClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (admin.from("shipments") as any)
      .select("id")
      .eq("id", id.trim())
      .maybeSingle();

    if (error || !data?.id) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
