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
    <div className="dashboard-content ship-stack--md">
      {/* Header Banner */}
      <div className="ship-card ship-row--between ship-row--wrap">
        <div className="ship-row">
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="Package" size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-950 m-0">
              إدارة الشحنات
            </h1>
            <p className="text-sm text-neutral-600 mt-1 m-0">
              متابعة جميع طلبات التخليص الجمركي والشحنات الواردة من العملاء
            </p>
          </div>
        </div>

        <div className="ship-row--tight">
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
