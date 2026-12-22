import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { getAdminTasks, getManualTaskFormOptions } from "@/lib/tasks/queries";
import { TasksDashboardView } from "@/components/tasks";

export const metadata: Metadata = {
  title: "إدارة المهام والعمليات",
  description: "المركز الإداري لمتابعة وإدارة المهام والعمليات التشغيلية للتخليص الجمركي.",
};

interface TasksPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    role?: string;
    page?: string;
  }>;
}

export default async function TasksPage({ searchParams }: TasksPageProps) {
  await connection();
  // Standalone /tasks is reserved for admin and manager; operational staff see tasks inside their assigned shipments
  const currentUser = await requireRole(["admin", "manager"]);

  const { q, status, role, page } = await searchParams;
  const currentPage = Math.max(1, Number(page) || 1);

  const [{ tasks, stats, totalCount, totalPages }, formOptions] = await Promise.all([
    getAdminTasks({
      query: q,
      status: status || "all",
      role: role || "all",
      page: currentPage,
      pageSize: 15,
    }),
    getManualTaskFormOptions(),
  ]);

  return (
    <div className="dashboard-content">
      <TasksDashboardView
        tasks={tasks}
        stats={stats}
        totalCount={totalCount}
        currentPage={currentPage}
        totalPages={totalPages}
        canCreateManualTask={
          currentUser.role === "admin" || currentUser.role === "manager"
        }
        canCancelManualTask={
          currentUser.role === "admin" || currentUser.role === "manager"
        }
        canDeleteManualTask={currentUser.role === "admin"}
        shipmentOptions={formOptions.shipments}
        teamMembers={formOptions.teamMembers}
      />
    </div>
  );
}
