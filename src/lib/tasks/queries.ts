/**
 * Admin Tasks Queries — Server Side
 *
 * Secure database queries for tracking operational customs clearance tasks
 * (derived from `shipment_customs_stages`) alongside manual tasks (`manual_tasks`).
 *
 * Preserves all derived stage task scoping and adds manual tasks alongside them.
 */

import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { STAFF_ROLE_LABELS, type StaffRole } from "@/lib/team/types";
import {
  TASK_PRIORITY_LABELS,
  type AdminTaskItem,
  type AdminTasksResult,
  type ManualTaskMemberOption,
  type ManualTaskShipmentOption,
  type TaskFilters,
  type TaskPriority,
  type TaskStats,
} from "@/types/task";
import {
  CUSTOMS_STAGE_DEFINITIONS,
  OPERATIONAL_ROLES_INFO,
  CUSTOMS_STAGE_STATUS_CONFIG,
  CustomsStageKey,
  CustomsStageStatus,
  OperationalRole,
} from "@/types/journey";

function getRoleLabelSafe(role: string): string {
  if (role in STAFF_ROLE_LABELS) {
    return STAFF_ROLE_LABELS[role as StaffRole];
  }
  if (role in OPERATIONAL_ROLES_INFO) {
    return OPERATIONAL_ROLES_INFO[role as OperationalRole].label;
  }
  return role;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapManualTaskRow(mt: any, nowMs: number): AdminTaskItem {
  const status = (mt.status || "pending") as CustomsStageStatus | "cancelled";
  const isCancelled = status === "cancelled";
  const statusCfg = isCancelled ? null : CUSTOMS_STAGE_STATUS_CONFIG[status];
  const assignedRoleRaw = (mt.assigned_role || mt.assignee?.role || "admin") as StaffRole;
  const priority = (mt.priority || "medium") as TaskPriority;
  const dueDate: string | null = mt.due_date || null;
  const isOverdue =
    status !== "completed" &&
    status !== "cancelled" &&
    dueDate !== null &&
    nowMs > new Date(dueDate).getTime();

  return {
    id: mt.id,
    taskKind: "manual",
    stageKey: null,
    stageOrder: null,
    title: mt.title,
    shortDescription: mt.description || "",
    purpose: "",
    shipmentId: mt.shipment_id || null,
    shipmentReference: mt.shipments?.reference_number || "بدون شحنة",
    goodsDescription: mt.shipments?.goods_description || null,
    companyName: mt.shipments?.companies?.name || null,
    customerName: mt.shipments?.profiles?.full_name || null,
    status,
    statusLabel: isCancelled ? "ملغاة" : statusCfg?.label || status,
    expectedRole: assignedRoleRaw,
    roleLabel: getRoleLabelSafe(assignedRoleRaw),
    assignedTo: mt.assigned_to || null,
    assignedToName: mt.assignee?.full_name || null,
    createdBy: mt.created_by || null,
    createdByName: mt.creator?.full_name || null,
    dueDate,
    priority,
    priorityLabel: TASK_PRIORITY_LABELS[priority] || priority,
    isOverdue,
    targetDurationHours: 0,
    targetCompletionAt: dueDate,
    notes: mt.notes || null,
    rejectionOrDelayReason: null,
    referenceNumber: null,
    stageData: {},
    createdAt: mt.created_at,
    updatedAt: mt.updated_at,
    completedAt: mt.completed_at || null,
    completedBy: mt.completed_by || null,
    completedByName: mt.completer?.full_name || null,
  };
}

/**
 * Fetch operational tasks (derived stage tasks + manual tasks) with metrics,
 * search, and status/role filters. Requires authorized operational role.
 */
export async function getAdminTasks(filters: TaskFilters = {}): Promise<AdminTasksResult> {
  await requireRole(["admin", "manager", "data_entry", "scout", "inspector"]);
  return getAdminTasksInternal(filters);
}

export async function getAdminTasksInternal({
  query,
  status = "all",
  role = "all",
  page = 1,
  pageSize = 15,
}: TaskFilters = {}): Promise<AdminTasksResult> {
  const currentUser = await getCurrentUser();
  const supabase = await createClient();

  // Fetch derived stage tasks & manual tasks in parallel
  const [stagesRes, manualRes] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from("shipment_customs_stages") as any)
      .select(`
        id,
        shipment_id,
        stage_key,
        stage_order,
        status,
        expected_role,
        assigned_to,
        is_applicable,
        notes,
        rejection_or_delay_reason,
        reference_number,
        stage_data,
        completed_at,
        completed_by,
        created_at,
        updated_at,
        completer:completed_by ( full_name ),
        shipments:shipment_id (
          id,
          reference_number,
          goods_description,
          status,
          company_id,
          customer_id,
          created_at,
          companies:company_id ( name ),
          profiles:customer_id ( full_name )
        )
      `)
      .eq("is_applicable", true)
      .neq("status", "not_applicable")
      .neq("status", "skipped")
      .order("stage_order", { ascending: true })
      .order("updated_at", { ascending: false }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from("manual_tasks") as any)
      .select(`
        id,
        title,
        description,
        shipment_id,
        assigned_role,
        assigned_to,
        priority,
        due_date,
        status,
        notes,
        created_by,
        completed_by,
        completed_at,
        created_at,
        updated_at,
        assignee:assigned_to ( full_name, role ),
        creator:created_by ( full_name ),
        completer:completed_by ( full_name ),
        shipments:shipment_id (
          id,
          reference_number,
          goods_description,
          companies:company_id ( name ),
          profiles:customer_id ( full_name )
        )
      `)
      .order("created_at", { ascending: false }),
  ]);

  const { data: stages, error } = stagesRes;
  if (error || !stages) {
    if (process.env.NODE_ENV === "development" && error) {
      console.error("[getAdminTasks] Database query error:", error.message);
    }
  }
  if (manualRes.error && process.env.NODE_ENV === "development") {
    console.warn("[getAdminTasks] manual_tasks query warning:", manualRes.error.message);
  }

  // Server-side least-privilege scoping for operational roles (scout, inspector, data_entry)
  const isSuperAdmin = currentUser?.role === "admin" || currentUser?.role === "manager";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const roleScopedStages = ((stages || []) as any[]).filter((st) => {
    if (isSuperAdmin || !currentUser) return true;
    // Operational staff never see pricing or financial settlement stages
    if (st.stage_key === "stage_2_pricing" || st.stage_key === "stage_9_fees_payments") {
      return false;
    }
    // Must match their operational role and either be assigned to them or unassigned
    if (st.expected_role !== currentUser.role) {
      return false;
    }
    if (st.assigned_to && st.assigned_to !== currentUser.id) {
      return false;
    }
    return true;
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const roleScopedManual = ((manualRes.data || []) as any[]).filter((mt) => {
    if (isSuperAdmin || !currentUser) return true;
    if (mt.assigned_to === currentUser.id) return true;
    if (!mt.assigned_to && mt.assigned_role === currentUser.role) return true;
    return false;
  });

  const now = Date.now();

  let totalTasks = 0;
  let pendingTasks = 0;
  let inProgressTasks = 0;
  let overdueTasks = 0;
  let completedTasks = 0;
  let blockedTasks = 0;

  // Map manual tasks (displayed first, newest created at top)
  const manualMappedTasks: AdminTaskItem[] = roleScopedManual.map((mt) => {
    const mapped = mapManualTaskRow(mt, now);
    if (mapped.status !== "cancelled") {
      totalTasks++;
      if (mapped.status === "pending") pendingTasks++;
      else if (mapped.status === "in_progress") inProgressTasks++;
      else if (mapped.status === "completed") completedTasks++;
      if (mapped.isOverdue) overdueTasks++;
    }
    return mapped;
  });

  // Map derived stage tasks (unchanged logic)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stageMappedTasks: AdminTaskItem[] = roleScopedStages.map((st: any) => {
    totalTasks++;

    const stageKey = st.stage_key as CustomsStageKey;
    const stageStatus = st.status as CustomsStageStatus;
    const expectedRole = (st.expected_role || "admin") as OperationalRole;

    const meta = CUSTOMS_STAGE_DEFINITIONS[stageKey];
    const roleInfo = OPERATIONAL_ROLES_INFO[expectedRole];
    const statusCfg = CUSTOMS_STAGE_STATUS_CONFIG[stageStatus];

    if (stageStatus === "pending") {
      pendingTasks++;
    } else if (stageStatus === "in_progress" || stageStatus === "awaiting_external_response") {
      inProgressTasks++;
    } else if (stageStatus === "completed") {
      completedTasks++;
    } else if (stageStatus === "blocked" || stageStatus === "needs_correction") {
      blockedTasks++;
    }

    const targetHours = meta?.targetDurationHours || 24;
    const stageData = (st.stage_data as Record<string, unknown>) || {};
    let targetCompletionAt: string | null = null;

    if (typeof stageData.target_completion_at === "string") {
      targetCompletionAt = stageData.target_completion_at;
    } else if (stageStatus === "in_progress") {
      const calcTarget = new Date(new Date(st.updated_at).getTime() + targetHours * 3600 * 1000);
      targetCompletionAt = calcTarget.toISOString();
    }

    const isOverdue =
      stageStatus !== "completed" &&
      stageStatus !== "not_applicable" &&
      stageStatus !== "skipped" &&
      targetCompletionAt !== null &&
      now > new Date(targetCompletionAt).getTime();

    if (isOverdue) {
      overdueTasks++;
    }

    let priority: TaskPriority = "low";
    let priorityLabel = "منخفضة";

    if (stageStatus === "blocked" || stageStatus === "needs_correction" || isOverdue) {
      priority = "urgent";
      priorityLabel = "عاجلة";
    } else if (
      (stageStatus === "in_progress" && st.stage_order <= 4) ||
      stageStatus === "awaiting_external_response"
    ) {
      priority = "high";
      priorityLabel = "عالية";
    } else if (stageStatus === "in_progress") {
      priority = "medium";
      priorityLabel = "متوسطة";
    }

    const shipmentRef = st.shipments?.reference_number || "غير محدد";
    const companyName = st.shipments?.companies?.name || null;
    const customerName = st.shipments?.profiles?.full_name || null;

    return {
      id: st.id,
      taskKind: "stage" as const,
      stageKey,
      stageOrder: st.stage_order,
      title: meta?.title || stageKey,
      shortDescription: meta?.shortDescription || "",
      purpose: meta?.purpose || "",
      shipmentId: st.shipment_id,
      shipmentReference: shipmentRef,
      goodsDescription: st.shipments?.goods_description || null,
      companyName,
      customerName,
      status: stageStatus,
      statusLabel: statusCfg?.label || stageStatus,
      expectedRole,
      roleLabel: roleInfo?.label || expectedRole,
      priority,
      priorityLabel,
      isOverdue,
      targetDurationHours: targetHours,
      targetCompletionAt,
      notes: st.notes || null,
      rejectionOrDelayReason: st.rejection_or_delay_reason || null,
      referenceNumber: st.reference_number || null,
      stageData,
      createdAt: st.created_at,
      updatedAt: st.updated_at,
      completedAt: st.completed_at || null,
      completedBy: st.completed_by || null,
      completedByName: st.completer?.full_name || null,
    };
  });

  const allMappedTasks: AdminTaskItem[] = [...manualMappedTasks, ...stageMappedTasks];

  const stats: TaskStats = {
    totalTasks,
    pendingTasks,
    inProgressTasks,
    overdueTasks,
    completedTasks,
    blockedTasks,
  };

  const normalizedQuery = query?.trim().toLowerCase();

  const filteredTasks = allMappedTasks.filter((t) => {
    if (normalizedQuery) {
      const matchTitle = t.title.toLowerCase().includes(normalizedQuery);
      const matchDesc = t.shortDescription.toLowerCase().includes(normalizedQuery);
      const matchRef = t.shipmentReference.toLowerCase().includes(normalizedQuery);
      const matchCompany = t.companyName?.toLowerCase().includes(normalizedQuery) ?? false;
      const matchCustomer = t.customerName?.toLowerCase().includes(normalizedQuery) ?? false;
      const matchGoods = t.goodsDescription?.toLowerCase().includes(normalizedQuery) ?? false;
      const matchAssignee = t.assignedToName?.toLowerCase().includes(normalizedQuery) ?? false;
      if (
        !matchTitle &&
        !matchDesc &&
        !matchRef &&
        !matchCompany &&
        !matchCustomer &&
        !matchGoods &&
        !matchAssignee
      ) {
        return false;
      }
    }

    if (status && status !== "all") {
      if (status === "overdue") {
        if (!t.isOverdue) return false;
      } else if (status === "in_progress") {
        if (t.status !== "in_progress" && t.status !== "awaiting_external_response") return false;
      } else if (status === "blocked") {
        if (t.status !== "blocked" && t.status !== "needs_correction") return false;
      } else if (t.status !== status) {
        return false;
      }
    }

    if (role && role !== "all") {
      if (t.expectedRole !== role) return false;
    }

    return true;
  });

  const totalCount = filteredTasks.length;
  const safePageSize = Math.min(50, Math.max(1, Number(pageSize) || 15));
  const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
  const safePage = Math.min(totalPages, Math.max(1, Number(page) || 1));

  const startIndex = (safePage - 1) * safePageSize;
  const paginatedTasks = filteredTasks.slice(startIndex, startIndex + safePageSize);

  return {
    tasks: paginatedTasks,
    stats,
    totalCount,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
  };
}

/**
 * Fetch shipments and active staff members for the "إنشاء مهمة" modal.
 */
export async function getManualTaskFormOptions(): Promise<{
  shipments: ManualTaskShipmentOption[];
  teamMembers: ManualTaskMemberOption[];
}> {
  await requireRole(["admin", "manager"]);
  const supabase = await createClient();

  const [shipmentsRes, membersRes] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from("shipments") as any)
      .select("id, reference_number, companies:company_id ( name )")
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(100),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from("profiles") as any)
      .select("id, full_name, email, role")
      .neq("role", "customer")
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shipments: ManualTaskShipmentOption[] = ((shipmentsRes.data || []) as any[]).map((s) => ({
    id: s.id,
    reference_number: s.reference_number,
    company_name: s.companies?.name || null,
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const teamMembers: ManualTaskMemberOption[] = ((membersRes.data || []) as any[]).map((m) => ({
    id: m.id,
    full_name: m.full_name || null,
    email: m.email,
    role: m.role as StaffRole,
  }));

  return { shipments, teamMembers };
}

/**
 * Fetch manual tasks assigned directly to the current staff user or to their role.
 * Lets non-admin assignees complete manual tasks from `/dashboard` without exposing `/tasks`.
 */
export async function getMyAssignedManualTasks(): Promise<AdminTaskItem[]> {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role === "customer") return [];

  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("manual_tasks") as any)
    .select(`
      id,
      title,
      description,
      shipment_id,
      assigned_role,
      assigned_to,
      priority,
      due_date,
      status,
      notes,
      created_by,
      completed_by,
      completed_at,
      created_at,
      updated_at,
      assignee:assigned_to ( full_name, role ),
      creator:created_by ( full_name ),
      completer:completed_by ( full_name ),
      shipments:shipment_id (
        id,
        reference_number,
        goods_description,
        companies:company_id ( name ),
        profiles:customer_id ( full_name )
      )
    `)
    .not("status", "in", "(completed,cancelled)")
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(20);

  if (error || !data) {
    return [];
  }

  const now = Date.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data as any[])
    .filter(
      (mt) =>
        mt.assigned_to === currentUser.id ||
        (!mt.assigned_to && mt.assigned_role === currentUser.role),
    )
    .map((mt) => mapManualTaskRow(mt, now));
}
