"use server";

/**
 * Admin Tasks Server Actions
 *
 * 1. `updateTaskStatusAction`: updates derived shipment stage tasks (unchanged).
 * 2. `createManualTaskAction`: lets `admin` and `manager` create manual tasks in `manual_tasks`.
 * 3. `updateManualTaskStatusAction`: lets assignee, `admin`, or `manager` update/complete
 *    a manual task WITHOUT ever touching `shipments` or `shipment_customs_stages`.
 */

import { revalidatePath } from "next/cache";
import { updateCustomsStageAction } from "@/lib/shipments/journey-actions";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNotification } from "@/lib/notifications/queries";
import { STAFF_ROLES, STAFF_ROLE_LABELS, type StaffRole } from "@/lib/team/types";
import { CUSTOMS_STAGE_STATUS_CONFIG } from "@/types/journey";
import {
  TASK_PRIORITY_LABELS,
  type AdminTaskItem,
  type CreateManualTaskInput,
  type ManualTaskStatus,
  type TaskPriority,
} from "@/types/task";
import type { JourneyActionResult } from "@/lib/shipments/journey-actions";
import type { CurrentUser } from "@/types";

export async function updateTaskStatusAction(
  formData: FormData,
): Promise<JourneyActionResult> {
  await requireRole(["admin", "data_entry", "scout", "inspector"]);

  const shipmentId = formData.get("shipment_id")?.toString();

  const result = await updateCustomsStageAction(formData);

  revalidatePath("/tasks");
  if (shipmentId) {
    revalidatePath(`/shipments/${shipmentId}`);
  }

  return result;
}

export interface ManualTaskActionResult {
  success: boolean;
  message?: string;
  error?: string;
  task?: AdminTaskItem;
  updatedTask?: {
    id: string;
    status: ManualTaskStatus;
    statusLabel: string;
    notes: string | null;
    completedAt: string | null;
    completedBy: string | null;
    completedByName: string | null;
    updatedAt: string;
  };
}

export interface ManualTaskActionDeps {
  requireRole?: (roles: string[]) => Promise<CurrentUser>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  revalidatePath?: typeof revalidatePath;
  notify?: typeof createNotification;
}

const VALID_PRIORITIES: readonly TaskPriority[] = ["urgent", "high", "medium", "low"];
const VALID_MANUAL_STATUSES: readonly ManualTaskStatus[] = [
  "pending",
  "in_progress",
  "completed",
  "cancelled",
];

function formatRoleLabel(role: StaffRole): string {
  return STAFF_ROLE_LABELS[role] || role;
}

export async function createManualTaskAction(
  input: CreateManualTaskInput,
  deps?: ManualTaskActionDeps,
): Promise<ManualTaskActionResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin", "manager"]);
    if (!actor || (actor.role !== "admin" && actor.role !== "manager")) {
      return {
        success: false,
        error: "غير مصرح لك بإنشاء مهام يدوية.",
      };
    }

    const title = (input.title ?? "").trim();
    if (title.length < 2 || title.length > 200) {
      return {
        success: false,
        error: "يرجى إدخال عنوان المهمة (حرفان على الأقل).",
      };
    }

    const description = input.description?.trim() || null;
    const shipmentId = input.shipmentId?.trim() || null;
    const assignedTo = input.assignedTo?.trim() || null;
    const assignedRoleRaw = input.assignedRole?.trim() || null;

    if (!assignedTo && !assignedRoleRaw) {
      return {
        success: false,
        error: "يرجى تحديد الدور المسؤول أو اختيار عضو فريق لإسناد المهمة إليه.",
      };
    }

    let assignedRole: StaffRole | null = null;
    if (assignedRoleRaw) {
      if (!(STAFF_ROLES as readonly string[]).includes(assignedRoleRaw)) {
        return { success: false, error: "الدور المسؤول المختار غير صالح." };
      }
      assignedRole = assignedRoleRaw as StaffRole;
    }

    const priority: TaskPriority = VALID_PRIORITIES.includes(input.priority)
      ? input.priority
      : "medium";

    let dueDateIso: string | null = null;
    if (input.dueDate?.trim()) {
      const parsed = new Date(input.dueDate.trim());
      if (Number.isNaN(parsed.getTime())) {
        return { success: false, error: "تاريخ الاستحقاق غير صالح." };
      }
      dueDateIso = parsed.toISOString();
    }

    const supabase = await (deps?.createClient ?? createClient)();

    // Resolve assignee metadata & role if assigned to a specific member
    let assigneeName: string | null = null;
    if (assignedTo) {
      const { data: memberRow, error: memberErr } = await supabase
        .from("profiles")
        .select("id, full_name, role, is_active")
        .eq("id", assignedTo)
        .maybeSingle();

      if (memberErr || !memberRow || memberRow.role === "customer" || !memberRow.is_active) {
        return {
          success: false,
          error: "عضو الفريق المحدد غير موجود أو حسابه غير نشط.",
        };
      }
      assigneeName = memberRow.full_name || null;
      if (!assignedRole) {
        assignedRole = memberRow.role as StaffRole;
      }
    }

    // Resolve shipment metadata if linked to a shipment
    let shipmentRef = "بدون شحنة";
    let companyName: string | null = null;
    let customerName: string | null = null;
    if (shipmentId) {
      const { data: shipRow, error: shipErr } = await supabase
        .from("shipments")
        .select("id, reference_number, companies:company_id ( name ), profiles:customer_id ( full_name )")
        .eq("id", shipmentId)
        .maybeSingle();

      if (shipErr || !shipRow) {
        return {
          success: false,
          error: "الشحنة المختارة غير موجودة.",
        };
      }
      shipmentRef = shipRow.reference_number || "بدون شحنة";
      companyName = shipRow.companies?.name || null;
      customerName = shipRow.profiles?.full_name || null;
    }

    const nowIso = new Date().toISOString();
    const { data: inserted, error: insertErr } = await supabase
      .from("manual_tasks")
      .insert({
        title,
        description,
        shipment_id: shipmentId,
        assigned_role: assignedRole,
        assigned_to: assignedTo,
        priority,
        due_date: dueDateIso,
        status: "pending",
        created_by: actor.id,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select("id, title, description, shipment_id, assigned_role, assigned_to, priority, due_date, status, notes, created_by, completed_by, completed_at, created_at, updated_at")
      .single();

    if (insertErr || !inserted) {
      console.error("[tasks/actions] createManualTaskAction insert failed", {
        error: insertErr?.message,
      });
      return {
        success: false,
        error: "تعذر إنشاء المهمة اليدوية. يرجى المحاولة مرة أخرى.",
      };
    }

    // Non-blocking in-app notification to the specific assignee
    if (assignedTo && assignedTo !== actor.id) {
      try {
        const notify = deps?.notify ?? createNotification;
        await notify({
          userId: assignedTo,
          shipmentId: shipmentId ?? null,
          type: "info",
          title: `مهمة يدوية جديدة: ${title}`,
          message: shipmentId
            ? `تم إسناد مهمة يدوية إليك بخصوص الشحنة ${shipmentRef}.`
            : "تم إسناد مهمة يدوية جديدة إليك عبر لوحة العمليات.",
          link: "/dashboard",
        });
      } catch {
        // Notification failure must not block task creation
      }
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/tasks");
    revalidate("/dashboard");

    const effectiveRole = (inserted.assigned_role || assignedRole || "admin") as StaffRole;
    const isOverdue =
      inserted.due_date !== null &&
      Date.now() > new Date(inserted.due_date).getTime();

    const mappedTask: AdminTaskItem = {
      id: inserted.id,
      taskKind: "manual",
      stageKey: null,
      stageOrder: null,
      title: inserted.title,
      shortDescription: inserted.description || "",
      purpose: "",
      shipmentId: inserted.shipment_id || null,
      shipmentReference: shipmentRef,
      goodsDescription: null,
      companyName,
      customerName,
      status: "pending",
      statusLabel: CUSTOMS_STAGE_STATUS_CONFIG.pending.label,
      expectedRole: effectiveRole,
      roleLabel: formatRoleLabel(effectiveRole),
      assignedTo: inserted.assigned_to || null,
      assignedToName: assigneeName,
      createdBy: actor.id,
      createdByName: actor.fullName,
      dueDate: inserted.due_date || null,
      priority,
      priorityLabel: TASK_PRIORITY_LABELS[priority],
      isOverdue,
      targetDurationHours: 0,
      targetCompletionAt: inserted.due_date || null,
      notes: inserted.notes || null,
      rejectionOrDelayReason: null,
      referenceNumber: null,
      stageData: {},
      createdAt: inserted.created_at,
      updatedAt: inserted.updated_at,
      completedAt: null,
      completedBy: null,
      completedByName: null,
    };

    return {
      success: true,
      task: mappedTask,
      message: "تم إنشاء المهمة اليدوية بنجاح.",
    };
  } catch (err) {
    console.error("[tasks/actions] createManualTaskAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إنشاء المهمة.",
    };
  }
}

export async function updateManualTaskStatusAction(
  input: {
    taskId: string;
    status: ManualTaskStatus;
    notes?: string | null;
  },
  deps?: ManualTaskActionDeps,
): Promise<ManualTaskActionResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)([
      "admin",
      "manager",
      "data_entry",
      "scout",
      "inspector",
    ]);

    if (!input.taskId?.trim()) {
      return { success: false, error: "معرّف المهمة غير صالح." };
    }

    if (!VALID_MANUAL_STATUSES.includes(input.status)) {
      return { success: false, error: "حالة المهمة المختارة غير صالحة." };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const { data: existing, error: fetchErr } = await supabase
      .from("manual_tasks")
      .select("id, assigned_to, assigned_role, status, notes")
      .eq("id", input.taskId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: "المهمة اليدوية غير موجودة." };
    }

    const isAdminOrManager = actor.role === "admin" || actor.role === "manager";
    const isDirectAssignee = existing.assigned_to === actor.id;
    const isRoleAssignee =
      !existing.assigned_to && existing.assigned_role === actor.role;

    if (!isAdminOrManager && !isDirectAssignee && !isRoleAssignee) {
      return {
        success: false,
        error: "غير مصرح لك بتعديل أو إكمال هذه المهمة.",
      };
    }

    const nowIso = new Date().toISOString();
    const isCompleting = input.status === "completed";
    const nextNotes =
      input.notes !== undefined ? input.notes?.trim() || null : existing.notes ?? null;

    // Intentionally updates ONLY `manual_tasks` — never touches shipments or stages
    const { error: updateErr } = await supabase
      .from("manual_tasks")
      .update({
        status: input.status,
        notes: nextNotes,
        completed_at: isCompleting ? nowIso : null,
        completed_by: isCompleting ? actor.id : null,
        updated_at: nowIso,
      })
      .eq("id", input.taskId);

    if (updateErr) {
      // Fallback error reporting
      console.error("[tasks/actions] updateManualTaskStatusAction failed", {
        taskId: input.taskId,
        error: updateErr.message,
      });
      return {
        success: false,
        error: "تعذر تحديث حالة المهمة اليدوية.",
      };
    }

    // Keep deps.createAdminClient untouched for future audits if needed
    void createAdminClient;

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/tasks");
    revalidate("/dashboard");

    return {
      success: true,
      updatedTask: {
        id: input.taskId,
        status: input.status,
        statusLabel:
          input.status === "cancelled"
            ? "ملغاة"
            : CUSTOMS_STAGE_STATUS_CONFIG[input.status].label,
        notes: nextNotes,
        completedAt: isCompleting ? nowIso : null,
        completedBy: isCompleting ? actor.id : null,
        completedByName: isCompleting ? actor.fullName : null,
        updatedAt: nowIso,
      },
      message: isCompleting
        ? "تم إكمال المهمة اليدوية بنجاح دون التأثير على مراحل الشحنة."
        : input.status === "cancelled"
          ? "تم إلغاء المهمة اليدوية دون التأثير على مراحل الشحنة."
          : "تم تحديث المهمة اليدوية بنجاح.",
    };
  } catch (err) {
    console.error("[tasks/actions] updateManualTaskStatusAction unexpected error:", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تحديث المهمة اليدوية.",
    };
  }
}

export async function cancelManualTaskAction(
  taskId: string,
  deps?: ManualTaskActionDeps,
): Promise<ManualTaskActionResult> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin", "manager"]);
    if (!actor || (actor.role !== "admin" && actor.role !== "manager")) {
      return { success: false, error: "غير مصرح لك بإلغاء المهام اليدوية." };
    }

    if (!taskId?.trim()) {
      return { success: false, error: "معرّف المهمة غير صالح." };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const { data: existing, error: fetchErr } = await supabase
      .from("manual_tasks")
      .select("id, status, notes")
      .eq("id", taskId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: "المهمة اليدوية غير موجودة." };
    }

    const nowIso = new Date().toISOString();
    // Intentionally updates ONLY `manual_tasks` — never touches shipments or stages
    const { error: updateErr } = await supabase
      .from("manual_tasks")
      .update({
        status: "cancelled",
        cancelled_at: nowIso,
        cancelled_by: actor.id,
        updated_at: nowIso,
      })
      .eq("id", taskId);

    if (updateErr) {
      console.error("[tasks/actions] cancelManualTaskAction failed", {
        taskId,
        error: updateErr.message,
      });
      return { success: false, error: "تعذر إلغاء المهمة اليدوية." };
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/tasks");
    revalidate("/dashboard");

    return {
      success: true,
      updatedTask: {
        id: taskId,
        status: "cancelled",
        statusLabel: "ملغاة",
        notes: existing.notes ?? null,
        completedAt: null,
        completedBy: null,
        completedByName: null,
        updatedAt: nowIso,
      },
      message: "تم إلغاء المهمة اليدوية دون التأثير على مراحل الشحنة.",
    };
  } catch (err) {
    console.error("[tasks/actions] cancelManualTaskAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إلغاء المهمة اليدوية.",
    };
  }
}

export async function deleteManualTaskAction(
  taskId: string,
  deps?: ManualTaskActionDeps,
): Promise<{ success: boolean; deletedTaskId?: string; message?: string; error?: string }> {
  try {
    const actor = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actor || actor.role !== "admin") {
      return { success: false, error: "غير مصرح لك بحذف المهام اليدوية." };
    }

    if (!taskId?.trim()) {
      return { success: false, error: "معرّف المهمة غير صالح." };
    }

    const supabase = await (deps?.createClient ?? createClient)();
    const { data: existing, error: fetchErr } = await supabase
      .from("manual_tasks")
      .select("id")
      .eq("id", taskId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: "المهمة اليدوية غير موجودة." };
    }

    // Intentionally deletes ONLY from `manual_tasks` — never touches shipments or stages
    const { error: deleteErr } = await supabase
      .from("manual_tasks")
      .delete()
      .eq("id", taskId);

    if (deleteErr) {
      console.error("[tasks/actions] deleteManualTaskAction failed", {
        taskId,
        error: deleteErr.message,
      });
      return { success: false, error: "تعذر حذف المهمة اليدوية." };
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/tasks");
    revalidate("/dashboard");

    return {
      success: true,
      deletedTaskId: taskId,
      message: "تم حذف المهمة اليدوية بنجاح دون التأثير على مراحل الشحنة.",
    };
  } catch (err) {
    console.error("[tasks/actions] deleteManualTaskAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء حذف المهمة اليدوية.",
    };
  }
}
