import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { getAdminShipments } from "@/lib/shipments/queries";
import { AdminShipmentsTable } from "@/components/shipments";
import { DynamicIcon } from "@/components/ui/icon";

export const metadata: Metadata = {
  title: "إدارة الشحنات",
  description: "المركز الإداري لمتابعة طلبات التخليص الجمركي وإدارة الشحنات.",
};

interface ShipmentsPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
  }>;
}

export default async function ShipmentsPage({
  searchParams,
}: ShipmentsPageProps) {
  await connection();
  await requireRole(["admin", "manager", "data_entry", "inspector", "scout"]);

  const { q, status, page } = await searchParams;
  const currentPage = Math.max(1, Number(page) || 1);

  const { shipments, totalCount, totalPages } = await getAdminShipments({
    query: q,
    status: status || "all",
    page: currentPage,
    pageSize: 10,
  });

  return (
    <div className="dashboard-content ship-list-page">
      {/* Header Banner */}
      <div className="ship-list-header">
        <div className="ship-list-header__brand">
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="Package" size={22} />
          </div>
          <div>
            <h1 className="ship-list-header__title">
              إدارة الشحنات
            </h1>
            <p className="ship-list-header__subtitle">
              متابعة جميع طلبات التخليص الجمركي والشحنات الواردة من العملاء
            </p>
          </div>
        </div>

        <div className="ship-list-header__actions">
          <span className="ship-badge ship-badge--pill ship-badge--neutral">
            إجمالي الطلبات: {totalCount}
          </span>
        </div>
      </div>

      <AdminShipmentsTable
        shipments={shipments}
        totalCount={totalCount}
        currentPage={currentPage}
        totalPages={totalPages}
        currentQuery={q || ""}
        currentStatus={status || "all"}
      />
    </div>
  );
}
