import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { getAdminCompanyExpiryList } from "@/lib/company/queries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { AdminCompanyExpiryView } from "@/components/company/admin-company-expiry-view";

export const instant = false;

export const metadata: Metadata = {
  title: "صلاحية مستندات الشركات",
  description: "متابعة تواريخ انتهاء مستندات الشركات وتنبيهات التجديد.",
};

export default async function AdminCompanyExpiryPage() {
  await connection();
  await requireRole(["admin"]);

  const todayCairoIso = getCairoTodayIso();
  const rows = await getAdminCompanyExpiryList(todayCairoIso);

  return (
    <div className="dashboard-content">
      <AdminCompanyExpiryView rows={rows} todayCairoIso={todayCairoIso} />
    </div>
  );
}
