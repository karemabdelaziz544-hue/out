import { Suspense } from "react";
import { connection } from "next/server";
import { requireAuth } from "@/lib/auth/guards";
import { getUnreadNotificationCount } from "@/lib/notifications/queries";
import { getUnreadContactMessagesCount } from "@/lib/contact/queries";
import { getAdminCompanyExpiryList, getCustomerCompany } from "@/lib/company/queries";
import { getCustomerCompanyDocuments } from "@/lib/company-documents/queries";
import { getCustomerExpiringDocuments } from "@/lib/documents/queries";
import {
  buildAdminHeaderExpiryAlert,
  buildHeaderExpiryAlertFromAlerts,
  countCompanyExpiryFilters,
  getCairoTodayIso,
  getCompanyExpiryAlerts,
  type HeaderExpiryAlert,
} from "@/lib/company/expiry";
import { AppShell } from "@/components/layout";
import { DashboardSkeleton } from "@/components/ui";
import type { Metadata } from "next";

export const instant = false;

export const metadata: Metadata = {
  title: "لوحة التحكم",
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();

  // Enforces authentication and single source of truth database role
  const currentUser = await requireAuth();
  const todayCairoIso = getCairoTodayIso();

  const resolveHeaderExpiryAlert = async (): Promise<HeaderExpiryAlert | null> => {
    try {
      if (currentUser.role === "customer") {
        const company = await getCustomerCompany();
        if (!company) return null;
        const [docs, customerDocs] = await Promise.all([
          getCustomerCompanyDocuments(),
          getCustomerExpiringDocuments(currentUser.id),
        ]);
        return buildHeaderExpiryAlertFromAlerts(
          getCompanyExpiryAlerts(company, docs, todayCairoIso, customerDocs),
          "/company",
        );
      }

      if (["admin", "manager", "data_entry"].includes(currentUser.role)) {
        const rows = await getAdminCompanyExpiryList(todayCairoIso);
        return buildAdminHeaderExpiryAlert(
          countCompanyExpiryFilters(rows),
          "/company-expiry",
        );
      }
    } catch (err) {
      console.error("[DashboardLayout] expiry alert check failed:", err);
    }
    return null;
  };

  const [unreadNotificationsCount, unreadMessagesCount, headerExpiryAlert] =
    await Promise.all([
      getUnreadNotificationCount(currentUser.id),
      currentUser.role === "admin" || currentUser.role === "manager"
        ? getUnreadContactMessagesCount()
        : Promise.resolve(0),
      resolveHeaderExpiryAlert(),
    ]);

  return (
    <AppShell
      role={currentUser.role}
      currentUser={currentUser}
      userEmail={currentUser.email}
      unreadNotificationsCount={unreadNotificationsCount}
      unreadMessagesCount={unreadMessagesCount}
      expiryAlert={headerExpiryAlert}
    >
      <Suspense fallback={<DashboardSkeleton />}>
        {children}
      </Suspense>
    </AppShell>
  );
}
