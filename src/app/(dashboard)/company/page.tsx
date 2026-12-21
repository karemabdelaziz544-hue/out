/**
 * Customer Company Page
 *
 * Route: /company
 * Dedicated view for managing the authenticated customer's company information.
 * Strictly limited to customer role.
 */

import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth/guards";
import { routes } from "@/config/app";
import { getCustomerCompany } from "@/lib/company/queries";
import { getCustomerCompanyDocumentsSummary } from "@/lib/company-documents/queries";
import { getCustomerExpiringDocuments } from "@/lib/documents/queries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import {
  CompanyHeader,
  CompanyPageClient,
} from "@/components/company";

export const instant = false;

export const metadata: Metadata = {
  title: "بيانات الشركة",
};

export default async function CompanyPage() {
  await connection();

  // 1. Enforce authentication server-side
  const currentUser = await requireAuth();

  // 2. Role authorization: only customers access this page
  if (currentUser.role !== "customer") {
    redirect(routes.dashboard);
  }

  // 3. Fetch the customer's linked company, company documents, and expiring uploaded documents
  const [company, docsSummary, customerExpiringDocs] = await Promise.all([
    getCustomerCompany(),
    getCustomerCompanyDocumentsSummary(),
    getCustomerExpiringDocuments(currentUser.id),
  ]);
  const todayCairoIso = getCairoTodayIso();

  return (
    <div className="customers-container">
      {/* 1. Header */}
      <CompanyHeader />

      {/* 2–4. Live-synced Status Banner, Expiry Warning Strip, Company Form & Documents */}
      <CompanyPageClient
        initialCompany={company}
        initialDocumentsMap={docsSummary.documents}
        totalCount={docsSummary.totalCount}
        todayCairoIso={todayCairoIso}
        customerDocuments={customerExpiringDocs}
      />
    </div>
  );
}

