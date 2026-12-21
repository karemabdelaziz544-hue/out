/**
 * Documents Data Queries
 *
 * Server-side queries for the Documents Management Center and Customer Documents.
 * Directly queries Supabase and generates secure signed URLs for preview.
 */

import { createClient } from "@/lib/supabase/server";
import { buildDocumentSearchOrClause } from "./search";
import type {
  DocumentItem,
  DocumentStats,
  DocumentStatus,
  DocumentFilters,
  DocumentsData,
} from "@/types";

/**
 * Helper to generate signed URLs for a batch of documents.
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
 * Fetch documents summary statistics.
 */
export async function getDocumentStats(): Promise<DocumentStats> {
  try {
    const supabase = await createClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: total, error } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true });

    if (error) {
      return {
        totalDocuments: 0,
        pendingDocuments: 0,
        approvedDocuments: 0,
        revisionRequiredDocuments: 0,
        customerDocuments: 0,
        shipmentDocuments: 0,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: pendingCount } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true })
      .eq("status", "pending");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: approvedCount } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true })
      .eq("status", "approved");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: revisionRequiredCount } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true })
      .eq("status", "revision_required");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: customerCount } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true })
      .not("customer_id", "is", null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: shipmentCount } = await (supabase.from("documents") as any)
      .select("*", { count: "exact", head: true })
      .not("shipment_id", "is", null);

    return {
      totalDocuments: total ?? 0,
      pendingDocuments: pendingCount ?? 0,
      approvedDocuments: approvedCount ?? 0,
      revisionRequiredDocuments: revisionRequiredCount ?? 0,
      customerDocuments: customerCount ?? 0,
      shipmentDocuments: shipmentCount ?? 0,
    };
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[getDocumentStats] Exception:", err);
    }
    return {
      totalDocuments: 0,
      pendingDocuments: 0,
      approvedDocuments: 0,
      revisionRequiredDocuments: 0,
      customerDocuments: 0,
      shipmentDocuments: 0,
    };
  }
}

/**
 * Fetch all documents (for Admin Documents Center).
 */
export async function getDocuments(
  filters: DocumentFilters = {},
): Promise<DocumentsData> {
  const {
    query = "",
    documentType,
    status = "all",
    page = 1,
    pageSize = 10,
  } = filters;

  const sanitizedPage = Math.max(1, page);
  const from = (sanitizedPage - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const supabase = await createClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let dbQuery = (supabase.from("documents") as any)
      .select(
        `
        id,
        title,
        file_name,
        file_path,
        file_size,
        mime_type,
        document_type,
        status,
        approved_at,
        approved_by,
        customer_id,
        company_id,
        shipment_id,
        expires_at,
        uploaded_by,
        created_at,
        updated_at,
        profiles:customer_id (
          full_name,
          email,
          phone
        ),
        approver:approved_by (
          full_name
        )
      `,
        { count: "exact" },
      );

    if (status && status !== "all") {
      dbQuery = dbQuery.eq("status", status);
    }

    if (documentType && documentType !== "all") {
      dbQuery = dbQuery.eq("document_type", documentType);
    }

    const trimmed = query.trim();
    if (trimmed) {
      const safeLike = trimmed.replace(/[,()]/g, "");
      const [matchingProfilesRes, matchingShipmentsRes] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase.from("profiles") as any)
          .select("id")
          .or(`full_name.ilike.%${safeLike}%,email.ilike.%${safeLike}%`)
          .limit(200),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase.from("shipments") as any)
          .select("id")
          .ilike("reference_number", `%${safeLike}%`)
          .limit(200),
      ]);

      const matchingCustomerIds = (
        (matchingProfilesRes?.data || []) as Array<{ id?: string }>
      )
        .map((p) => p.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);

      const matchingShipmentIds = (
        (matchingShipmentsRes?.data || []) as Array<{ id?: string }>
      )
        .map((s) => s.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);

      const orClause = buildDocumentSearchOrClause({
        query: trimmed,
        matchingCustomerIds,
        matchingShipmentIds,
      });
      if (orClause) {
        dbQuery = dbQuery.or(orClause);
      }
    }

    dbQuery = dbQuery
      .order("created_at", { ascending: false })
      .range(from, to);

    const { data, count, error } = await dbQuery;

    if (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn("[getDocuments] Query error:", error.message);
      }
      return {
        documents: [],
        totalCount: 0,
        page: sanitizedPage,
        pageSize,
        totalPages: 1,
        availableTypes: [],
      };
    }

    const totalCount = count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    const rawRows = (data || []) as Array<Record<string, unknown>>;
    const shipmentIds = Array.from(
      new Set(
        rawRows
          .map((row) => row.shipment_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );

    const shipmentRefMap = new Map<string, string>();
    if (shipmentIds.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: shipRows } = await (supabase.from("shipments") as any)
        .select("id, reference_number")
        .in("id", shipmentIds);
      for (const s of (shipRows || []) as Array<{ id: string; reference_number?: string | null }>) {
        if (s.id && s.reference_number) {
          shipmentRefMap.set(s.id, s.reference_number);
        }
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawDocuments: DocumentItem[] = (data || []).map((row: any) => ({
      id: row.id,
      title: row.title || row.file_name || "مستند بدون عنوان",
      file_name: row.file_name,
      file_path: row.file_path,
      file_url: null,
      file_type: row.mime_type ?? null,
      file_size: row.file_size ? Number(row.file_size) : null,
      document_type: row.document_type ?? null,
      status: (row.status as DocumentStatus) || "pending",
      approved_at: row.approved_at ?? null,
      approved_by: row.approved_by ?? null,
      approver_name: row.approver?.full_name ?? null,
      customer_id: row.customer_id ?? null,
      customer_name: row.profiles?.full_name ?? null,
      customer_email: row.profiles?.email ?? null,
      customer_phone: row.profiles?.phone ?? null,
      company_id: row.company_id ?? null,
      shipment_id: row.shipment_id ?? null,
      shipment_number: row.shipment_id ? (shipmentRefMap.get(row.shipment_id) ?? null) : null,
      expires_at: row.expires_at ? String(row.expires_at).trim().slice(0, 10) : null,
      uploaded_by: row.uploaded_by ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));

    const documentsWithUrls = await attachSignedUrls(supabase, rawDocuments);

    return {
      documents: documentsWithUrls,
      totalCount,
      page: sanitizedPage,
      pageSize,
      totalPages,
      availableTypes: [],
    };
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[getDocuments] Exception:", err);
    }
    return {
      documents: [],
      totalCount: 0,
      page: sanitizedPage,
      pageSize,
      totalPages: 1,
      availableTypes: [],
    };
  }
}

/**
 * Fetch documents for a specific customer (for /my-documents and /customers/[id]).
 */
export async function getCustomerDocuments(
  customerId: string,
  filters: DocumentFilters = {},
): Promise<DocumentsData> {
  const {
    query = "",
    documentType,
    status = "all",
    page = 1,
    pageSize = 10,
  } = filters;

  const sanitizedPage = Math.max(1, page);
  const from = (sanitizedPage - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const supabase = await createClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let dbQuery = (supabase.from("documents") as any)
      .select(
        `
        id,
        title,
        file_name,
        file_path,
        file_size,
        mime_type,
        document_type,
        status,
        approved_at,
        approved_by,
        customer_id,
        company_id,
        shipment_id,
        expires_at,
        uploaded_by,
        created_at,
        updated_at,
        profiles:customer_id (
          full_name,
          email,
          phone
        )
      `,
        { count: "exact" },
      )
      .eq("customer_id", customerId);

    if (status && status !== "all") {
      dbQuery = dbQuery.eq("status", status);
    }

    if (documentType && documentType !== "all") {
      dbQuery = dbQuery.eq("document_type", documentType);
    }

    const trimmed = query.trim();
    if (trimmed) {
      const safeLike = trimmed.replace(/[,()]/g, "");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: matchingShipments } = await (supabase.from("shipments") as any)
        .select("id")
        .eq("customer_id", customerId)
        .ilike("reference_number", `%${safeLike}%`)
        .limit(200);

      const matchingShipmentIds = (
        (matchingShipments || []) as Array<{ id?: string }>
      )
        .map((s) => s.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);

      const orClause = buildDocumentSearchOrClause({
        query: trimmed,
        matchingShipmentIds,
      });
      if (orClause) {
        dbQuery = dbQuery.or(orClause);
      }
    }

    dbQuery = dbQuery
      .order("created_at", { ascending: false })
      .range(from, to);

    const { data, count, error } = await dbQuery;

    if (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn("[getCustomerDocuments] Query error:", error.message);
      }
      return {
        documents: [],
        totalCount: 0,
        page: sanitizedPage,
        pageSize,
        totalPages: 1,
        availableTypes: [],
      };
    }

    const totalCount = count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    const rawRows = (data || []) as Array<Record<string, unknown>>;
    const shipmentIds = Array.from(
      new Set(
        rawRows
          .map((row) => row.shipment_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );

    const shipmentRefMap = new Map<string, string>();
    if (shipmentIds.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: shipRows } = await (supabase.from("shipments") as any)
        .select("id, reference_number")
        .in("id", shipmentIds);
      for (const s of (shipRows || []) as Array<{ id: string; reference_number?: string | null }>) {
        if (s.id && s.reference_number) {
          shipmentRefMap.set(s.id, s.reference_number);
        }
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawDocuments: DocumentItem[] = (data || []).map((row: any) => ({
      id: row.id,
      title: row.title || row.file_name || "مستند بدون عنوان",
      file_name: row.file_name,
      file_path: row.file_path,
      file_url: null,
      file_type: row.mime_type ?? null,
      file_size: row.file_size ? Number(row.file_size) : null,
      document_type: row.document_type ?? null,
      status: (row.status as DocumentStatus) || "pending",
      approved_at: row.approved_at ?? null,
      approved_by: row.approved_by ?? null,
      approver_name: null,
      customer_id: row.customer_id,
      customer_name: row.profiles?.full_name ?? null,
      customer_email: row.profiles?.email ?? null,
      customer_phone: row.profiles?.phone ?? null,
      company_id: row.company_id ?? null,
      shipment_id: row.shipment_id ?? null,
      shipment_number: row.shipment_id ? (shipmentRefMap.get(row.shipment_id) ?? null) : null,
      expires_at: row.expires_at ? String(row.expires_at).trim().slice(0, 10) : null,
      uploaded_by: row.uploaded_by ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));

    const documentsWithUrls = await attachSignedUrls(supabase, rawDocuments);

    return {
      documents: documentsWithUrls,
      totalCount,
      page: sanitizedPage,
      pageSize,
      totalPages,
      availableTypes: [],
    };
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[getCustomerDocuments] Exception:", err);
    }
    return {
      documents: [],
      totalCount: 0,
      page: sanitizedPage,
      pageSize,
      totalPages: 1,
      availableTypes: [],
    };
  }
}

/**
 * Fetch uploaded customer documents that have an expiry date set,
 * used by the expiry warning strip and dashboard header badge.
 */
export interface ExpiringCustomerDocument {
  id: string;
  title: string | null;
  document_type: string | null;
  expires_at: string;
}

export async function getCustomerExpiringDocuments(
  customerId: string,
): Promise<ExpiringCustomerDocument[]> {
  if (!customerId) return [];
  try {
    const supabase = await createClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from("documents") as any)
      .select("id, title, document_type, expires_at")
      .eq("customer_id", customerId)
      .not("expires_at", "is", null);

    if (error || !data) {
      return [];
    }

    return (data as Array<{
      id: string;
      title?: string | null;
      document_type?: string | null;
      expires_at?: string | null;
    }>)
      .filter((d): d is { id: string; title?: string | null; document_type?: string | null; expires_at: string } =>
        Boolean(d.id && d.expires_at),
      )
      .map((d) => ({
        id: d.id,
        title: d.title ?? null,
        document_type: d.document_type ?? null,
        expires_at: String(d.expires_at).trim().slice(0, 10),
      }));
  } catch {
    return [];
  }
}

export interface AdminCustomerOption {
  id: string;
  full_name: string | null;
  email: string;
}

/**
 * Fetch active customer options for the Admin Documents upload selector.
 */
export async function getAdminCustomerOptions(): Promise<AdminCustomerOption[]> {
  try {
    const supabase = await createClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from("profiles") as any)
      .select("id, full_name, email")
      .eq("role", "customer")
      .order("created_at", { ascending: false })
      .limit(250);

    if (error || !data) {
      return [];
    }

    return data as AdminCustomerOption[];
  } catch {
    return [];
  }
}
