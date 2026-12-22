import { Suspense } from "react";
import { connection } from "next/server";
import { requireAuth } from "@/lib/auth/guards";
import { getRoleLabel } from "@/lib/utils";
import { getCustomerCompany } from "@/lib/company/queries";
import { getCustomerCompanyDocuments } from "@/lib/company-documents/queries";
import { getCustomerExpiringDocuments } from "@/lib/documents/queries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { getCustomerShipments, getAdminShipments } from "@/lib/shipments/queries";
import { createClient } from "@/lib/supabase/server";
import { CustomerDashboardView, AdminDashboardView } from "@/components/dashboard";
import { QuoteLeadsCard } from "@/components/dashboard/quote-leads-card";
import { MyManualTasksCard } from "@/components/tasks";
import { getMyAssignedManualTasks } from "@/lib/tasks/queries";
import { getDashboardQuoteLeadsBuckets } from "@/lib/quote/queries";
import { DashboardSkeleton } from "@/components/ui";
import type { CurrentUser } from "@/types";
import type { Metadata } from "next";

export const instant = false;

export const metadata: Metadata = {
  title: "الرئيسية",
  description: "لوحة العمليات الرئيسية لمتابعة طلبات التخليص الجمركي والشحنات والمستندات.",
};

async function DashboardContent({ currentUser }: { currentUser: CurrentUser }) {
  const displayName = currentUser.fullName || currentUser.email || "المستخدم";
  const roleLabel = getRoleLabel(currentUser.role);

  // ─── 1. Customer View ────────────────────────────────────────────────────────
  if (currentUser.role === "customer") {
    const [company, companyDocuments, customerExpiringDocs, shipments] = await Promise.all([
      getCustomerCompany(),
      getCustomerCompanyDocuments(),
      getCustomerExpiringDocuments(currentUser.id),
      getCustomerShipments(),
    ]);
    const todayCairoIso = getCairoTodayIso();

    return (
      <div className="dashboard-content">
        <CustomerDashboardView
          displayName={displayName}
          company={company}
          companyDocuments={companyDocuments}
          customerDocuments={customerExpiringDocs}
          todayCairoIso={todayCairoIso}
          shipments={shipments}
        />
      </div>
    );
  }

  // ─── 2. Admin & Staff Operational View ───────────────────────────────────────
  const supabase = await createClient();

  const [
    adminShipmentsResult,
    totalShipmentsRes,
    awaitingPricingRes,
    awaitingInvoiceRes,
    acidProcessingRes,
    awaitingDocsRes,
    readyExternalRes,
    customersCountRes,
    myManualTasks,
    quoteLeadBuckets,
  ] = await Promise.all([
    getAdminShipments({ page: 1, pageSize: 5 }),
    supabase.from("shipments").select("id", { count: "exact", head: true }).neq("status", "cancelled"),
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "awaiting_pricing"),
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "awaiting_invoice_review"),
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "acid_processing"),
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "awaiting_shipment_documents"),
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "ready_for_external_stage"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "customer"),
    getMyAssignedManualTasks(),
    getDashboardQuoteLeadsBuckets(50),
  ]);

  const stats = {
    totalShipments: totalShipmentsRes.count || 0,
    awaitingPricing: awaitingPricingRes.count || 0,
    awaitingInvoiceReview: awaitingInvoiceRes.count || 0,
    acidProcessing: acidProcessingRes.count || 0,
    awaitingDocuments: awaitingDocsRes.count || 0,
    readyForExternal: readyExternalRes.count || 0,
    totalCustomers: customersCountRes.count || 0,
  };

  return (
    <div className="dashboard-content ship-stack ship-stack--lg">
      <AdminDashboardView
        displayName={displayName}
        roleLabel={roleLabel}
        stats={stats}
        recentShipments={adminShipmentsResult.shipments}
      />
      <QuoteLeadsCard
        leads={quoteLeadBuckets.activeLeads}
        archivedLeads={quoteLeadBuckets.archivedLeads}
        canUpdateStatus={
          currentUser.role === "admin" || currentUser.role === "data_entry"
        }
        canDeleteAny={currentUser.role === "admin"}
        canDeleteArchived={
          currentUser.role === "admin" || currentUser.role === "data_entry"
        }
      />
      <MyManualTasksCard tasks={myManualTasks} />
    </div>
  );
}

export default async function DashboardPage() {
  await connection();
  const currentUser = await requireAuth();

  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent currentUser={currentUser} />
    </Suspense>
  );
}
