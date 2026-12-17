/**
 * Company Queries — Server Side
 *
 * Secure queries for fetching the current customer's company.
 * Enforces customer isolation via session and Supabase RLS.
 */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/auth/guards";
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
  tax_card_number: string | null;
  governorate: string | null;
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
        .select("id, name, commercial_registration_number, tax_card_number, governorate")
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
    tax_card_number: string | null;
    governorate: string | null;
  }>).map((company) => {
    const linked = customerByCompanyId.get(company.id);
    return {
      id: company.id,
      name: company.name,
      commercial_registration_number: company.commercial_registration_number,
      tax_card_number: company.tax_card_number,
      governorate: company.governorate,
      customer_id: linked?.id ?? null,
      customer_name: linked?.full_name ?? null,
      customer_email: linked?.email ?? null,
    };
  });
}

