import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { getAdminShipments } from "@/lib/shipments/queries";
import { normalizeShipmentSort } from "@/lib/shipments/search";
import { AdminShipmentsTable } from "@/components/shipments";

export const instant = false;

export const metadata: Metadata = {
  title: "إدارة الشحنات",
  description: "المركز الإداري لمتابعة طلبات التخليص الجمركي وإدارة الشحنات.",
};

interface ShipmentsPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    sort?: string;
    dir?: string;
    page?: string;
  }>;
}

export default async function ShipmentsPage({
  searchParams,
}: ShipmentsPageProps) {
  await connection();
  const currentUser = await requireRole(["admin", "manager", "data_entry", "inspector", "scout"]);

  const { q, status, sort, dir, page } = await searchParams;
  const currentPage = Math.max(1, Number(page) || 1);
  const { field: currentSort, dir: currentDir } = normalizeShipmentSort(sort, dir);

  const { shipments, totalCount, totalPages } = await getAdminShipments({
    query: q,
    status: status || "all",
    sort: currentSort,
    dir: currentDir,
    page: currentPage,
    pageSize: 10,
  });

  return (
    <div className="dashboard-content ship-list-page">
      <AdminShipmentsTable
        showHeader
        shipments={shipments}
        totalCount={totalCount}
        currentPage={currentPage}
        totalPages={totalPages}
        currentQuery={q || ""}
        currentStatus={status || "all"}
        currentSort={currentSort}
        currentDir={currentDir}
        currentUserRole={currentUser.role}
      />
    </div>
  );
}
