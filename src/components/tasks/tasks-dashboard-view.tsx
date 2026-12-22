"use client";

import React, { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { TasksKpiCards } from "./tasks-kpi-cards";
import { TasksFilters } from "./tasks-filters";
import { TasksTable } from "./tasks-table";
import { TasksMobileList } from "./tasks-mobile-list";
import { TaskDetailModal } from "./task-detail-modal";
import { CreateManualTaskModal } from "./create-manual-task-modal";
import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { computeActiveTasksCount } from "@/lib/tasks/stats";
import type {
  AdminTaskItem,
  ManualTaskMemberOption,
  ManualTaskShipmentOption,
  ManualTaskStatus,
  TaskStats,
} from "@/types/task";

interface TasksDashboardViewProps {
  tasks: AdminTaskItem[];
  stats: TaskStats;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  canCreateManualTask?: boolean;
  canCancelManualTask?: boolean;
  canDeleteManualTask?: boolean;
  shipmentOptions?: ManualTaskShipmentOption[];
  teamMembers?: ManualTaskMemberOption[];
}

export function TasksDashboardView({
  tasks,
  stats,
  totalCount,
  currentPage,
  totalPages,
  canCreateManualTask = false,
  canCancelManualTask = false,
  canDeleteManualTask = false,
  shipmentOptions = [],
  teamMembers = [],
}: TasksDashboardViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Render-time prop sync so created/updated manual tasks reflect immediately without reload
  const [prevTasksProp, setPrevTasksProp] = useState(tasks);
  const [taskList, setTaskList] = useState<AdminTaskItem[]>(tasks);
  if (tasks !== prevTasksProp) {
    setPrevTasksProp(tasks);
    setTaskList(tasks);
  }

  const [prevStatsProp, setPrevStatsProp] = useState(stats);
  const [taskStats, setTaskStats] = useState<TaskStats>(stats);
  if (stats !== prevStatsProp) {
    setPrevStatsProp(stats);
    setTaskStats(stats);
  }

  const currentQuery = searchParams.get("q") || "";
  const currentStatus = searchParams.get("status") || "all";
  const currentRole = searchParams.get("role") || "all";

  const [selectedTask, setSelectedTask] = useState<AdminTaskItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Update query params in URL
  const updateFilters = (params: { q?: string; status?: string; role?: string; page?: number }) => {
    const sp = new URLSearchParams(searchParams.toString());

    if (params.q !== undefined) {
      if (params.q.trim()) sp.set("q", params.q.trim());
      else sp.delete("q");
    }

    if (params.status !== undefined) {
      if (params.status && params.status !== "all") sp.set("status", params.status);
      else sp.delete("status");
    }

    if (params.role !== undefined) {
      if (params.role && params.role !== "all") sp.set("role", params.role);
      else sp.delete("role");
    }

    if (params.page !== undefined) {
      if (params.page > 1) sp.set("page", String(params.page));
      else sp.delete("page");
    } else {
      // Reset to page 1 on filter changes
      sp.delete("page");
    }

    const qs = sp.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const handleOpenTask = (task: AdminTaskItem) => {
    setSelectedTask(task);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedTask(null);
  };

  const handleManualTaskCreated = (newTask: AdminTaskItem) => {
    setTaskList((prev) => [newTask, ...prev]);
    setTaskStats((prev) => ({
      ...prev,
      totalTasks: prev.totalTasks + 1,
      pendingTasks: prev.pendingTasks + 1,
      overdueTasks: newTask.isOverdue ? prev.overdueTasks + 1 : prev.overdueTasks,
    }));
    router.refresh();
  };

  const handleManualTaskUpdated = (updated: {
    id: string;
    status: ManualTaskStatus;
    statusLabel: string;
    notes: string | null;
    completedAt: string | null;
    completedBy: string | null;
    completedByName: string | null;
    updatedAt: string;
  }) => {
    const existing = taskList.find((t) => t.id === updated.id);
    setTaskList((prev) =>
      prev.map((t) =>
        t.id === updated.id
          ? {
              ...t,
              status: updated.status,
              statusLabel: updated.statusLabel,
              notes: updated.notes,
              completedAt: updated.completedAt,
              completedBy: updated.completedBy,
              completedByName: updated.completedByName,
              updatedAt: updated.updatedAt,
              isOverdue: updated.status === "completed" ? false : t.isOverdue,
            }
          : t,
      ),
    );
    if (existing && existing.status !== updated.status) {
      setTaskStats((prev) => {
        const next = { ...prev };
        if (existing.status === "pending") next.pendingTasks = Math.max(0, next.pendingTasks - 1);
        else if (existing.status === "in_progress") next.inProgressTasks = Math.max(0, next.inProgressTasks - 1);
        else if (existing.status === "completed") next.completedTasks = Math.max(0, next.completedTasks - 1);

        if (updated.status === "cancelled" && existing.status !== "cancelled") {
          next.totalTasks = Math.max(0, next.totalTasks - 1);
          if (existing.isOverdue) next.overdueTasks = Math.max(0, next.overdueTasks - 1);
        } else {
          if (existing.status === "cancelled") next.totalTasks += 1;
          if (updated.status === "pending") next.pendingTasks += 1;
          else if (updated.status === "in_progress") next.inProgressTasks += 1;
          else if (updated.status === "completed") {
            next.completedTasks += 1;
            if (existing.isOverdue) next.overdueTasks = Math.max(0, next.overdueTasks - 1);
          }
        }
        return next;
      });
    }
  };

  const handleManualTaskDeleted = (deletedTaskId: string) => {
    const existing = taskList.find((t) => t.id === deletedTaskId);
    setTaskList((prev) => prev.filter((t) => t.id !== deletedTaskId));
    if (existing && existing.status !== "cancelled") {
      setTaskStats((prev) => {
        const next = { ...prev, totalTasks: Math.max(0, prev.totalTasks - 1) };
        if (existing.status === "pending") next.pendingTasks = Math.max(0, next.pendingTasks - 1);
        else if (existing.status === "in_progress") next.inProgressTasks = Math.max(0, next.inProgressTasks - 1);
        else if (existing.status === "completed") next.completedTasks = Math.max(0, next.completedTasks - 1);
        if (existing.isOverdue) next.overdueTasks = Math.max(0, next.overdueTasks - 1);
        return next;
      });
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
        direction: "rtl",
        width: "100%",
      }}
    >
      {/* ─── 1. Header Banner ─────────────────────────────────────────────────── */}
      <section className="dashboard-welcome-banner">
        <div className="dashboard-welcome-banner__content">
          <div className="dashboard-welcome-banner__badge">
            مركز متابعة العمليات والمهام الجمركية
          </div>
          <h1 className="dashboard-welcome-banner__title">
            المهام والعمليات التشغيلية
          </h1>
          <p className="dashboard-welcome-banner__desc">
            متابعة وإدارة كافة المراحل والمهام الجمركية المطلوبة عبر الشحنات، توزيع المسؤوليات، ومراقبة مواعيد الإنجاز (SLA).
          </p>
        </div>

        <div className="dashboard-welcome-banner__role-card" style={{ gap: "0.5rem" }}>
          <span className="dashboard-welcome-banner__role-label">إجمالي المهام النشطة</span>
          <span className="dashboard-welcome-banner__role-val" style={{ color: "var(--color-accent)" }}>
            {computeActiveTasksCount(taskStats)} مهمة
          </span>
          <span style={{ fontSize: "11px", color: "var(--color-sidebar-text-muted)" }}>
            من إجمالي {taskStats.totalTasks} (مكتملة: {taskStats.completedTasks})
          </span>
          {canCreateManualTask && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setIsCreateOpen(true)}
            >
              <DynamicIcon name="Plus" size={14} />
              <span>إنشاء مهمة</span>
            </Button>
          )}
        </div>
      </section>

      {/* ─── 2. KPI Summary Cards ─────────────────────────────────────────────── */}
      <TasksKpiCards
        stats={taskStats}
        activeStatus={currentStatus}
        onSelectStatus={(status) => updateFilters({ status, page: 1 })}
      />

      {/* ─── 3. Search and Filters Toolbar ────────────────────────────────────── */}
      <TasksFilters
        searchQuery={currentQuery}
        selectedStatus={currentStatus}
        selectedRole={currentRole}
        onSearchChange={(q) => updateFilters({ q, page: 1 })}
        onStatusChange={(status) => updateFilters({ status, page: 1 })}
        onRoleChange={(role) => updateFilters({ role, page: 1 })}
        onReset={() => router.push(pathname)}
      />

      {/* ─── 4. Tasks List (Desktop Table + Mobile Cards) ──────────────────────── */}
      {/* Desktop view (visible on screen widths > 768px) */}
      <div className="tasks-desktop-container">
        <TasksTable
          tasks={taskList}
          onOpenTask={handleOpenTask}
          onResetFilters={() => router.push(pathname)}
        />
      </div>

      {/* Mobile view (visible on screen widths <= 768px) */}
      <div className="tasks-mobile-container">
        <TasksMobileList tasks={taskList} onOpenTask={handleOpenTask} />
      </div>

      {/* ─── 5. Pagination Controls ───────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0.75rem 1rem",
            backgroundColor: "var(--color-surface)",
            borderRadius: "var(--radius-lg)",
            border: "1px solid var(--color-border)",
            fontSize: "var(--font-size-sm)",
          }}
        >
          <div style={{ color: "var(--color-text-muted)" }}>
            عرض صفحة {currentPage} من {totalPages} (إجمالي {totalCount} مهمة)
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => updateFilters({ page: currentPage - 1 })}
              style={{
                height: "36px",
                padding: "0 0.85rem",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border-strong)",
                backgroundColor: currentPage <= 1 ? "var(--color-disabled-bg)" : "var(--color-surface)",
                color: currentPage <= 1 ? "var(--color-disabled-text)" : "var(--color-text-primary)",
                cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "var(--font-size-xs)",
              }}
            >
              <DynamicIcon name="ChevronRight" size={14} />
              <span>السابق</span>
            </button>

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => updateFilters({ page: currentPage + 1 })}
              style={{
                height: "36px",
                padding: "0 0.85rem",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border-strong)",
                backgroundColor: currentPage >= totalPages ? "var(--color-disabled-bg)" : "var(--color-surface)",
                color: currentPage >= totalPages ? "var(--color-disabled-text)" : "var(--color-text-primary)",
                cursor: currentPage >= totalPages ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "var(--font-size-xs)",
              }}
            >
              <span>التالي</span>
              <DynamicIcon name="ChevronLeft" size={14} />
            </button>
          </div>
        </div>
      )}

      {/* ─── 6. Task Details and Update Modal ─────────────────────────────────── */}
      <TaskDetailModal
        task={selectedTask}
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onTaskUpdated={() => {
          router.refresh();
        }}
        canCancelManualTask={canCancelManualTask}
        canDeleteManualTask={canDeleteManualTask}
        onManualTaskUpdated={handleManualTaskUpdated}
        onManualTaskDeleted={handleManualTaskDeleted}
      />

      {/* ─── 7. Create Manual Task Modal ──────────────────────────────────────── */}
      {canCreateManualTask && (
        <CreateManualTaskModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          shipments={shipmentOptions}
          teamMembers={teamMembers}
          onCreated={handleManualTaskCreated}
        />
      )}
    </div>
  );
}
