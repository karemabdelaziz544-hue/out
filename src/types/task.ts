/**
 * Admin Tasks Management Types
 *
 * Models operational tasks (both derived stage tasks and manual tasks),
 * filters, metrics, and role/member assignments for shipment operations.
 */

import type { CustomsStageKey, CustomsStageStatus, OperationalRole } from "./journey";
import type { StaffRole } from "@/lib/team/types";

export type TaskKind = "stage" | "manual";
export type TaskStatus = CustomsStageStatus;
export type ManualTaskStatus = "pending" | "in_progress" | "completed" | "cancelled";
export type TaskPriority = "urgent" | "high" | "medium" | "low";

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  urgent: "عاجلة",
  high: "عالية",
  medium: "متوسطة",
  low: "منخفضة",
};

export interface AdminTaskItem {
  id: string;
  taskKind: TaskKind;
  stageKey: CustomsStageKey | null;
  stageOrder: number | null;
  title: string;
  shortDescription: string;
  purpose: string;
  shipmentId: string | null;
  shipmentReference: string;
  goodsDescription?: string | null;
  companyName?: string | null;
  customerName?: string | null;
  status: CustomsStageStatus | "cancelled";
  statusLabel: string;
  expectedRole: OperationalRole | StaffRole;
  roleLabel: string;
  assignedTo?: string | null;
  assignedToName?: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  dueDate?: string | null;
  priority: TaskPriority;
  priorityLabel: string;
  isOverdue: boolean;
  targetDurationHours: number;
  targetCompletionAt?: string | null;
  notes?: string | null;
  rejectionOrDelayReason?: string | null;
  referenceNumber?: string | null;
  stageData: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  completedBy?: string | null;
  completedByName?: string | null;
}

export interface CreateManualTaskInput {
  title: string;
  description?: string | null;
  shipmentId?: string | null;
  assignedRole?: StaffRole | null;
  assignedTo?: string | null;
  priority: TaskPriority;
  dueDate?: string | null;
}

export interface ManualTaskShipmentOption {
  id: string;
  reference_number: string;
  company_name?: string | null;
}

export interface ManualTaskMemberOption {
  id: string;
  full_name: string | null;
  email: string;
  role: StaffRole;
}

export interface TaskStats {
  totalTasks: number;
  pendingTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  completedTasks: number;
  blockedTasks: number;
}

export interface TaskFilters {
  query?: string;
  status?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminTasksResult {
  tasks: AdminTaskItem[];
  stats: TaskStats;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
