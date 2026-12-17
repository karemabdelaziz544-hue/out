/**
 * Company Queries — Server Side
 *
 * Secure queries for fetching the current customer's company.
 * Enforces customer isolation via session and Supabase RLS.
 */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth, requireRole } from "@/lib/auth/guards";
import {
  COMPANY_EXPIRY_PAPER_DEFS,
  classifyExpiryDays,
  diffCalendarDays,
  getCairoTodayIso,
  type CompanyExpiryState,
} from "./expiry";
import type { Company } from "@/types";

/**
 * Fetch the company belonging to the currently authenticated user.
 * Returns null if the user has no linked company yet.
 */
export async function getCustomerCompany(): Promise<Company | null> {
  const currentUser = await requireAuth();
  const supabase = await createClient();

  // 1. Fetch user's profile to retrieve their company_id
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: profile, error: profileErr } = await (supabase.from("profiles") as any)
    .select("company_id")
    .eq("id", currentUser.id)
    .single();

  if (profileErr || !profile || !profile.company_id) {
    return null;
  }

  // 2. Fetch the company record protected by RLS
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: company, error: compErr } = await (supabase.from("companies") as any)
    .select("*")
    .eq("id", profile.company_id)
    .maybeSingle();

  if (compErr || !company) {
    if (process.env.NODE_ENV === "development" && compErr) {
      console.error("[getCustomerCompany] Query error:", compErr.message);
    }
    return null;
  }

  return company as Company;
}

/**
 * Fetch a company by ID (e.g. for Admin viewing customer's company).
 */
export async function getCompanyById(id: string): Promise<Company | null> {
  if (!id) return null;
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("companies") as any)
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.error("[getCompanyById] Query error:", error.message);
    }
    return null;
  }

  return data as Company;
}

/**
 * Check if the company has all essential clearance information.
 */
export function isCompanyComplete(company: Company | null): boolean {
  if (!company) return false;
  return Boolean(
    company.name?.trim() &&
      company.commercial_registration_number?.trim() &&
      company.tax_card_number?.trim() &&
      company.import_card_number?.trim() &&
      company.vat_number?.trim(),
  );
}

export interface StaffSelectableCompany {
  id: string;
  name: string;
  commercial_registration_number: string | null;
  commercial_registration_expiry: string | null;
  tax_card_number: string | null;
  tax_card_expiry: string | null;
  import_card_expiry: string | null;
  vat_expiry: string | null;
  address: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
}

/**
 * List all companies with their linked customer account for Admin / Data Entry
 * shipment creation (`/shipments/new`). Never accessible to customer roles.
 */
export async function getSelectableCompaniesForStaff(): Promise<StaffSelectableCompany[]> {
  const currentUser = await requireAuth();
  if (currentUser.role !== "admin" && currentUser.role !== "data_entry") {
    return [];
  }

  const admin = createAdminClient();

  const [{ data: companiesData, error: compErr }, { data: customersData, error: custErr }] =
    await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("companies") as any)
        .select(
          "id, name, commercial_registration_number, commercial_registration_expiry, tax_card_number, tax_card_expiry, import_card_expiry, vat_expiry, address",
        )
        .order("name", { ascending: true }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("profiles") as any)
        .select("id, company_id, full_name, email, is_active, created_at")
        .eq("role", "customer")
        .not("company_id", "is", null)
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true }),
    ]);

  if (compErr) {
    console.error("[getSelectableCompaniesForStaff] Companies query error:", compErr.message);
    return [];
  }
  if (custErr) {
    console.error("[getSelectableCompaniesForStaff] Profiles query error:", custErr.message);
  }

  const customerByCompanyId = new Map<
    string,
    { id: string; full_name: string | null; email: string | null }
  >();

  for (const row of (customersData ?? []) as Array<{
    id: string;
    company_id: string | null;
    full_name: string | null;
    email: string | null;
  }>) {
    if (row.company_id && !customerByCompanyId.has(row.company_id)) {
      customerByCompanyId.set(row.company_id, {
        id: row.id,
        full_name: row.full_name,
        email: row.email,
      });
    }
  }

  return ((companiesData ?? []) as Array<{
    id: string;
    name: string;
    commercial_registration_number: string | null;
    commercial_registration_expiry: string | null;
    tax_card_number: string | null;
    tax_card_expiry: string | null;
    import_card_expiry: string | null;
    vat_expiry: string | null;
    address: string | null;
  }>).map((company) => {
    const linked = customerByCompanyId.get(company.id);
    return {
      id: company.id,
      name: company.name,
      commercial_registration_number: company.commercial_registration_number,
      commercial_registration_expiry: company.commercial_registration_expiry ?? null,
      tax_card_number: company.tax_card_number,
      tax_card_expiry: company.tax_card_expiry ?? null,
      import_card_expiry: company.import_card_expiry ?? null,
      vat_expiry: company.vat_expiry ?? null,
      address: company.address,
      customer_id: linked?.id ?? null,
      customer_name: linked?.full_name ?? null,
      customer_email: linked?.email ?? null,
    };
  });
}

export interface AdminCompanyPaperExpiry {
  documentKey: string;
  labelAr: string;
  expiresOn: string | null;
  daysLeft: number | null;
  state: CompanyExpiryState;
}

export interface AdminCompanyExpiryRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
  papers: {
    commercial_registration: AdminCompanyPaperExpiry;
    tax_card: AdminCompanyPaperExpiry;
    import_card: AdminCompanyPaperExpiry;
    vat: AdminCompanyPaperExpiry;
  };
  overallState: "expired" | "expiring" | "valid";
  nearestExpiryDate: string | null;
  nearestExpiryDays: number | null;
}

export async function getAdminCompanyExpiryList(
  todayIso: string = getCairoTodayIso(),
): Promise<AdminCompanyExpiryRow[]> {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const [{ data: companiesData, error: compErr }, { data: customersData }] =
    await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("companies") as any)
        .select(
          "id, name, phone, email, commercial_registration_expiry, tax_card_expiry, import_card_expiry, vat_expiry",
        )
        .order("name", { ascending: true }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin.from("profiles") as any)
        .select("id, company_id, full_name, email, is_active, created_at")
        .eq("role", "customer")
        .not("company_id", "is", null)
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true }),
    ]);

  if (compErr) {
    console.error("[getAdminCompanyExpiryList] Query error:", compErr.message);
    return [];
  }

  const customerByCompanyId = new Map<
    string,
    { id: string; full_name: string | null; email: string | null }
  >();
  for (const row of (customersData ?? []) as Array<{
    id: string;
    company_id: string | null;
    full_name: string | null;
    email: string | null;
  }>) {
    if (row.company_id && !customerByCompanyId.has(row.company_id)) {
      customerByCompanyId.set(row.company_id, {
        id: row.id,
        full_name: row.full_name,
        email: row.email,
      });
    }
  }

  const rows: AdminCompanyExpiryRow[] = ((companiesData ?? []) as Company[]).map((company) => {
    const linked = customerByCompanyId.get(company.id);

    const paperEntries = COMPANY_EXPIRY_PAPER_DEFS.map((def) => {
      const rawDate = company[def.column] ? String(company[def.column]).trim().slice(0, 10) : null;
      const daysLeft = rawDate ? diffCalendarDays(rawDate, todayIso) : null;
      const state = classifyExpiryDays(daysLeft);
      return [
        def.documentKey,
        {
          documentKey: def.documentKey,
          labelAr: def.labelAr,
          expiresOn: rawDate,
          daysLeft,
          state,
        } satisfies AdminCompanyPaperExpiry,
      ] as const;
    });

    const byKey = Object.fromEntries(paperEntries) as AdminCompanyExpiryRow["papers"];
    const withDates = Object.values(byKey).filter((p) => p.daysLeft !== null);
    withDates.sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));

    const nearest = withDates[0] ?? null;
    const hasExpired = withDates.some((p) => p.state === "expired");
    const hasExpiring = withDates.some((p) => p.state === "expiring");
    const overallState: "expired" | "expiring" | "valid" = hasExpired
      ? "expired"
      : hasExpiring
        ? "expiring"
        : "valid";

    return {
      id: company.id,
      name: company.name,
      phone: company.phone ?? null,
      email: company.email ?? null,
      customer_id: linked?.id ?? null,
      customer_name: linked?.full_name ?? null,
      customer_email: linked?.email ?? null,
      papers: byKey,
      overallState,
      nearestExpiryDate: nearest?.expiresOn ?? null,
      nearestExpiryDays: nearest?.daysLeft ?? null,
    };
  });

  // Sort by nearest expiry ascending; undated companies sort at the end by name
  return rows.sort((a, b) => {
    if (a.nearestExpiryDays !== null && b.nearestExpiryDays !== null) {
      if (a.nearestExpiryDays !== b.nearestExpiryDays) {
        return a.nearestExpiryDays - b.nearestExpiryDays;
      }
      return a.name.localeCompare(b.name, "ar");
    }
    if (a.nearestExpiryDays !== null) return -1;
    if (b.nearestExpiryDays !== null) return 1;
    return a.name.localeCompare(b.name, "ar");
  });
}

