"use client";

import React, { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import type { AdminTaskItem, ManualTaskStatus } from "@/types/task";
import type { CustomsStageStatus } from "@/types/journey";
import {
  cancelManualTaskAction,
  deleteManualTaskAction,
  updateManualTaskStatusAction,
  updateTaskStatusAction,
} from "@/lib/tasks/actions";

interface TaskDetailModalProps {
  task: AdminTaskItem | null;
  isOpen: boolean;
  onClose: () => void;
  onTaskUpdated?: () => void;
  canCancelManualTask?: boolean;
  canDeleteManualTask?: boolean;
  onManualTaskUpdated?: (updated: {
    id: string;
    status: ManualTaskStatus;
    statusLabel: string;
    notes: string | null;
    completedAt: string | null;
    completedBy: string | null;
    completedByName: string | null;
    updatedAt: string;
  }) => void;
  onManualTaskDeleted?: (taskId: string) => void;
}

export function TaskDetailModal(props: TaskDetailModalProps) {
  if (!props.isOpen || !props.task) return null;
  if (props.task.taskKind === "manual") {
    return (
      <ManualTaskDetailModalContent
        key={`${props.task.id}_${props.task.updatedAt}`}
        task={props.task}
        onClose={props.onClose}
        canCancelManualTask={props.canCancelManualTask}
        canDeleteManualTask={props.canDeleteManualTask}
        onManualTaskUpdated={props.onManualTaskUpdated}
        onManualTaskDeleted={props.onManualTaskDeleted}
      />
    );
  }
  return (
    <TaskDetailModalContent
      key={`${props.task.id}_${props.task.updatedAt}`}
      {...props}
      task={props.task}
    />
  );
}

function ManualTaskDetailModalContent({
  task,
  onClose,
  canCancelManualTask = false,
  canDeleteManualTask = false,
  onManualTaskUpdated,
  onManualTaskDeleted,
}: {
  task: AdminTaskItem;
  onClose: () => void;
  canCancelManualTask?: boolean;
  canDeleteManualTask?: boolean;
  onManualTaskUpdated?: TaskDetailModalProps["onManualTaskUpdated"];
  onManualTaskDeleted?: TaskDetailModalProps["onManualTaskDeleted"];
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [status, setStatus] = useState<ManualTaskStatus>(
    task.status === "in_progress" ||
      task.status === "completed" ||
      task.status === "cancelled"
      ? task.status
      : "pending",
  );
  const [notes, setNotes] = useState(task.notes || "");
  const [confirmMode, setConfirmMode] = useState<"cancel" | "delete" | null>(null);
  const [isConfirming, startConfirmTransition] = useTransition();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const submitUpdate = (targetStatus: ManualTaskStatus) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateManualTaskStatusAction({
          taskId: task.id,
          status: targetStatus,
          notes,
        });
        if (!res.success || !res.updatedTask) {
          const msg = res.error || "حدث خطأ أثناء تحديث المهمة اليدوية.";
          setFeedback({ type: "error", message: msg });
          toast.error(msg);
          return;
        }
        toast.success(res.message || "تم تحديث المهمة اليدوية بنجاح.");
        onManualTaskUpdated?.(res.updatedTask);
        onClose();
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(err, "حدث خطأ أثناء تحديث المهمة اليدوية.");
        setFeedback({ type: "error", message: msg });
        toast.error(msg);
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitUpdate(status);
  };

  const handleConfirmAction = () => {
    if (!confirmMode) return;
    const mode = confirmMode;
    startConfirmTransition(async () => {
      try {
        if (mode === "cancel") {
          const res = await cancelManualTaskAction(task.id);
          if (!res.success || !res.updatedTask) {
            toast.error(res.error || "تعذر إلغاء المهمة اليدوية.");
            return;
          }
          toast.success(res.message || "تم إلغاء المهمة اليدوية.");
          onManualTaskUpdated?.(res.updatedTask);
          setConfirmMode(null);
          onClose();
          router.refresh();
        } else {
          const res = await deleteManualTaskAction(task.id);
          if (!res.success) {
            toast.error(res.error || "تعذر حذف المهمة اليدوية.");
            return;
          }
          toast.success(res.message || "تم حذف المهمة اليدوية.");
          onManualTaskDeleted?.(task.id);
          setConfirmMode(null);
          onClose();
          router.refresh();
        }
      } catch (err) {
        toast.error(
          formatActionErrorAr(
            err,
            mode === "cancel" ? "تعذر إلغاء المهمة اليدوية." : "تعذر حذف المهمة اليدوية.",
          ),
        );
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-modal)",
        backgroundColor: "var(--color-backdrop)",
        WebkitBackdropFilter: "blur(3px)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPending) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: "600px",
          maxHeight: "min(88vh, 640px)",
          overflow: "hidden",
          backgroundColor: "var(--color-surface)",
          borderRadius: "var(--radius-xl)",
          boxShadow: "var(--shadow-xl)",
          display: "flex",
          flexDirection: "column",
          direction: "rtl",
        }}
      >
        <div
          style={{
            padding: "0.95rem 1.25rem",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "var(--color-surface-raised)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "bold",
                color: "var(--color-accent-ink)",
                backgroundColor: "var(--color-accent)",
                padding: "3px 8px",
                borderRadius: "var(--radius-xs)",
              }}
            >
              مهمة يدوية
            </span>
            <h2 style={{ fontSize: "var(--font-size-lg)", fontWeight: "var(--font-weight-bold)", margin: 0 }}>
              {task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--color-text-muted)",
              cursor: "pointer",
              padding: "4px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "var(--radius-sm)",
            }}
            aria-label="إغلاق النافذة"
          >
            <DynamicIcon name="X" size={20} />
          </button>
        </div>

        <div
          style={{
            padding: "1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
            flex: "1 1 auto",
            minHeight: 0,
            overflowY: "auto",
          }}
        >
          {feedback && (
            <div
              role="status"
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                backgroundColor: feedback.type === "success" ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                color: feedback.type === "success" ? "var(--color-success)" : "var(--color-danger)",
                border: `1px solid ${feedback.type === "success" ? "var(--color-success-border)" : "var(--color-danger-border)"}`,
              }}
            >
              {feedback.message}
            </div>
          )}

          <div
            style={{
              backgroundColor: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1rem",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "0.85rem",
              fontSize: "var(--font-size-xs)",
            }}
          >
            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>الشحنة المرتبطة:</span>
              {task.shipmentId ? (
                <Link
                  href={`/shipments/${task.shipmentId}`}
                  style={{
                    fontWeight: "bold",
                    color: "var(--color-text-primary)",
                    fontSize: "var(--font-size-sm)",
                    fontFamily: "monospace",
                    direction: "ltr",
                    display: "inline-block",
                    marginTop: "2px",
                  }}
                >
                  {task.shipmentReference}
                </Link>
              ) : (
                <strong style={{ display: "block", color: "var(--color-text-primary)", marginTop: "2px" }}>
                  بدون شحنة
                </strong>
              )}
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>المسؤول:</span>
              <strong style={{ display: "block", color: "var(--color-text-primary)", marginTop: "2px" }}>
                {task.assignedToName ? `${task.assignedToName} (${task.roleLabel})` : task.roleLabel}
              </strong>
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>الأولوية:</span>
              <strong style={{ display: "block", color: "var(--color-text-primary)", marginTop: "2px" }}>
                {task.priorityLabel}
              </strong>
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>تاريخ الاستحقاق:</span>
              <span style={{ color: "var(--color-text-primary)", marginTop: "2px", display: "inline-block" }}>
                {task.dueDate ? formatDateAr(task.dueDate) : "غير محدد"}
              </span>
            </div>
          </div>

          {task.shortDescription && (
            <p style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", margin: 0, lineHeight: 1.6 }}>
              {task.shortDescription}
            </p>
          )}

          <form id="manual-task-update-form" noValidate onSubmit={handleSubmit} className="ship-stack ship-stack--sm">
            <div className="ship-field">
              <label htmlFor="manual-task-status-select" className="ship-label">
                حالة المهمة اليدوية
              </label>
              <select
                id="manual-task-status-select"
                className="ship-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as ManualTaskStatus)}
                disabled={isPending}
              >
                <option value="pending">بانتظار البدء</option>
                <option value="in_progress">قيد التنفيذ</option>
                <option value="completed">مكتملة</option>
              </select>
            </div>

            <div className="ship-field">
              <label htmlFor="manual-task-notes" className="ship-label">
                ملاحظات المتابعة
              </label>
              <textarea
                id="manual-task-notes"
                className="ship-textarea"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أدخل أي ملاحظات حول إنجاز المهمة..."
                disabled={isPending}
              />
            </div>

            <p style={{ margin: 0, fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
              إكمال المهمة اليدوية مستقل تمامًا ولا يغيّر حالة مراحل الشحنة الجمركية.
            </p>
          </form>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
            padding: "0.85rem 1.25rem",
            borderTop: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            {task.status !== "completed" && task.status !== "cancelled" && (
              <button
                type="button"
                disabled={isPending || isConfirming}
                onClick={() => submitUpdate("completed")}
                style={{
                  height: "40px",
                  padding: "0 1rem",
                  backgroundColor: "var(--color-success-bg)",
                  color: "var(--color-success)",
                  border: "1px solid var(--color-success-border)",
                  borderRadius: "var(--radius-md)",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-semibold)",
                  cursor: isPending ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <DynamicIcon name="CheckCircle2" size={16} />
                <span>إكمال المهمة</span>
              </button>
            )}
            {canCancelManualTask &&
              task.status !== "completed" &&
              task.status !== "cancelled" && (
                <button
                  type="button"
                  disabled={isPending || isConfirming}
                  onClick={() => setConfirmMode("cancel")}
                  className="btn btn--secondary btn--sm"
                  style={{ height: "40px" }}
                >
                  إلغاء المهمة
                </button>
              )}
            {canDeleteManualTask && (
              <button
                type="button"
                disabled={isPending || isConfirming}
                onClick={() => setConfirmMode("delete")}
                className="btn btn--danger btn--sm"
                style={{ height: "40px" }}
              >
                حذف المهمة
              </button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              style={{
                height: "40px",
                padding: "0 1.1rem",
                backgroundColor: "var(--color-surface-subtle)",
                color: "var(--color-text-secondary)",
                border: "none",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                cursor: "pointer",
              }}
            >
              إلغاء
            </button>

            <button
              type="submit"
              form="manual-task-update-form"
              disabled={isPending}
              style={{
                height: "40px",
                padding: "0 1.35rem",
                backgroundColor: "var(--color-accent)",
                color: "var(--color-accent-ink)",
                border: "none",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-semibold)",
                cursor: isPending ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <span>{isPending ? "جارٍ الحفظ..." : "حفظ التعديلات"}</span>
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmMode !== null}
        onClose={() => !isConfirming && setConfirmMode(null)}
        onConfirm={handleConfirmAction}
        title={confirmMode === "delete" ? "حذف المهمة اليدوية" : "إلغاء المهمة اليدوية"}
        description={
          confirmMode === "delete"
            ? `هل أنت متأكد من حذف المهمة اليدوية «${task.title}» نهائيًا؟ لن يؤثر ذلك على أي مرحلة من مراحل الشحنة.`
            : `هل أنت متأكد من إلغاء المهمة اليدوية «${task.title}»؟ لن يؤثر ذلك على أي مرحلة من مراحل الشحنة.`
        }
        confirmText={confirmMode === "delete" ? "تأكيد الحذف" : "تأكيد الإلغاء"}
        cancelText="تراجع"
        variant={confirmMode === "delete" ? "danger" : "primary"}
        isLoading={isConfirming}
      />
    </div>
  );
}

function TaskDetailModalContent({
  task,
  onClose,
  onTaskUpdated,
}: {
  task: AdminTaskItem;
  isOpen: boolean;
  onClose: () => void;
  onTaskUpdated?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Form local state initialized cleanly from task props (stage-derived tasks never have "cancelled")
  const [status, setStatus] = useState<CustomsStageStatus>(
    task.status === "cancelled" ? "pending" : task.status,
  );
  const [referenceNumber, setReferenceNumber] = useState(task.referenceNumber || "");
  const [notes, setNotes] = useState(task.notes || "");
  const [rejectionOrDelayReason, setRejectionOrDelayReason] = useState(
    task.rejectionOrDelayReason || "",
  );

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const fd = new FormData(e.currentTarget);
    fd.set("shipment_id", task.shipmentId || "");
    fd.set("stage_key", task.stageKey || "");
    fd.set("status", status);
    fd.set("reference_number", referenceNumber);
    fd.set("notes", notes);
    fd.set("rejection_or_delay_reason", rejectionOrDelayReason);
    fd.set("expected_updated_at", task.updatedAt);

    startTransition(async () => {
      try {
        const res = await updateTaskStatusAction(fd);
        if (res.success) {
          toast.success(res.message || "تم تحديث المهمة التشغيلية بنجاح.");
          if (onTaskUpdated) onTaskUpdated();
          router.refresh();
        } else {
          const msg = res.error || "حدث خطأ أثناء تحديث المهمة.";
          setFeedback({ type: "error", message: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "حدث خطأ أثناء تحديث المهمة.");
        setFeedback({ type: "error", message: msg });
        toast.error(msg);
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-modal)",
        backgroundColor: "var(--color-backdrop)",
        WebkitBackdropFilter: "blur(3px)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: "640px",
          maxHeight: "min(88vh, 660px)",
          overflow: "hidden",
          backgroundColor: "var(--color-surface)",
          borderRadius: "var(--radius-xl)",
          boxShadow: "var(--shadow-xl)",
          display: "flex",
          flexDirection: "column",
          direction: "rtl",
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "0.95rem 1.25rem",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "var(--color-surface-raised)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                fontWeight: "bold",
                color: "var(--color-accent-ink)",
                backgroundColor: "var(--color-accent)",
                padding: "3px 8px",
                borderRadius: "var(--radius-xs)",
              }}
            >
              مرحلة {String(task.stageOrder ?? 0).padStart(2, "0")}
            </span>
            <h2 style={{ fontSize: "var(--font-size-lg)", fontWeight: "var(--font-weight-bold)", margin: 0 }}>
              {task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--color-text-muted)",
              cursor: "pointer",
              padding: "4px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "var(--radius-sm)",
            }}
            aria-label="إغلاق النافذة"
          >
            <DynamicIcon name="X" size={20} />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div
          style={{
            padding: "1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
            flex: "1 1 auto",
            minHeight: 0,
            overflowY: "auto",
          }}
        >
          {/* Feedback Banner */}
          {feedback && (
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                backgroundColor: feedback.type === "success" ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                color: feedback.type === "success" ? "var(--color-success)" : "var(--color-danger)",
                border: `1px solid ${feedback.type === "success" ? "var(--color-success-border)" : "var(--color-danger-border)"}`,
              }}
              role="status"
            >
              {feedback.message}
            </div>
          )}

          {/* Shipment & Context Info Card */}
          <div
            style={{
              backgroundColor: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1rem",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "0.85rem",
              fontSize: "var(--font-size-xs)",
            }}
          >
            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>الشحنة المرتبطة:</span>
              {task.shipmentId ? (
                <Link
                  href={`/shipments/${task.shipmentId}`}
                  style={{
                    fontWeight: "bold",
                    color: "var(--color-text-primary)",
                    fontSize: "var(--font-size-sm)",
                    fontFamily: "monospace",
                    direction: "ltr",
                    display: "inline-block",
                    marginTop: "2px",
                  }}
                >
                  {task.shipmentReference}
                </Link>
              ) : (
                <strong style={{ display: "block", color: "var(--color-text-primary)", marginTop: "2px" }}>
                  بدون شحنة
                </strong>
              )}
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>العميل / الشركة:</span>
              <strong style={{ display: "block", color: "var(--color-text-primary)", marginTop: "2px" }}>
                {task.companyName || task.customerName || "غير محدد"}
              </strong>
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>الدور المسؤول:</span>
              <span style={{ fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)", marginTop: "2px", display: "inline-block" }}>
                {task.roleLabel}
              </span>
            </div>

            <div>
              <span style={{ color: "var(--color-text-muted)", display: "block" }}>المدة المستهدفة (SLA):</span>
              <span style={{ color: "var(--color-text-primary)", marginTop: "2px", display: "inline-block" }}>
                {task.targetDurationHours} ساعة
                {task.targetCompletionAt && ` (الموعد: ${formatDateAr(task.targetCompletionAt)})`}
              </span>
            </div>
          </div>

          {/* Description */}
          {task.shortDescription && (
            <p style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", margin: 0, lineHeight: 1.6 }}>
              {task.shortDescription}
            </p>
          )}

          {/* Update Task Form */}
          <form
            id="task-detail-update-form"
            noValidate
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}
          >
            <h3 style={{ fontSize: "var(--font-size-sm)", fontWeight: "bold", color: "var(--color-text-primary)", margin: 0 }}>
              تحديث الحالة التشغيلية للمهمة
            </h3>

            {/* Status Select */}
            <div>
              <label htmlFor="task-status-select" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: "medium", color: "var(--color-text-secondary)", marginBottom: "4px" }}>
                حالة المهمة:
              </label>
              <select
                id="task-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as CustomsStageStatus)}
                style={{
                  width: "100%",
                  height: "42px",
                  padding: "0 0.75rem",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border-strong)",
                  fontSize: "var(--font-size-sm)",
                  backgroundColor: "var(--color-surface)",
                  color: "var(--color-text-primary)",
                }}
              >
                <option value="pending">بانتظار البدء (Pending)</option>
                <option value="in_progress">قيد التنفيذ والمتابعة (In Progress)</option>
                <option value="awaiting_external_response">بانتظار رد خارجي من الجهة (Awaiting External)</option>
                <option value="needs_correction">مطلوب تعديل / ملاحظات (Needs Correction)</option>
                <option value="blocked">متوقفة / مانع تشغيلي (Blocked)</option>
                <option value="completed">مكتملة وموثقة رسميًا (Completed)</option>
              </select>
            </div>

            {/* Reference Number */}
            <div>
              <label htmlFor="task-ref-input" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: "medium", color: "var(--color-text-secondary)", marginBottom: "4px" }}>
                الرقم المرجعي / رقم المعاملة (إن وجد):
              </label>
              <input
                id="task-ref-input"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="مثال: رقم طلب الفحص، رقم المحضر، أو مرجع نافذة"
                style={{
                  width: "100%",
                  height: "42px",
                  padding: "0 0.75rem",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border-strong)",
                  fontSize: "var(--font-size-sm)",
                  backgroundColor: "var(--color-surface)",
                  color: "var(--color-text-primary)",
                }}
              />
            </div>

            {/* Blocker or Delay Reason (shown when blocked or needs correction) */}
            {(status === "blocked" || status === "needs_correction") && (
              <div>
                <label htmlFor="task-delay-reason" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: "medium", color: "var(--color-danger)", marginBottom: "4px" }}>
                  سبب التوقف أو الملاحظات المطلوبة *:
                </label>
                <input
                  id="task-delay-reason"
                  type="text"
                  required
                  value={rejectionOrDelayReason}
                  onChange={(e) => setRejectionOrDelayReason(e.target.value)}
                  placeholder="حدد بدقة سبب التوقف أو الملاحظة الإجرائية"
                  style={{
                    width: "100%",
                    height: "42px",
                    padding: "0 0.75rem",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-danger-border)",
                    fontSize: "var(--font-size-sm)",
                    backgroundColor: "var(--color-danger-bg)",
                    color: "var(--color-text-primary)",
                  }}
                />
              </div>
            )}

            {/* Operational Notes */}
            <div>
              <label htmlFor="task-notes-textarea" style={{ display: "block", fontSize: "var(--font-size-xs)", fontWeight: "medium", color: "var(--color-text-secondary)", marginBottom: "4px" }}>
                ملاحظات المتابعة والتوثيق التشغيلي:
              </label>
              <textarea
                id="task-notes-textarea"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أدخل أي ملاحظات هامة أو نتائج تمت متابعتها مع الجهات المختصة..."
                style={{
                  width: "100%",
                  padding: "0.75rem",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border-strong)",
                  fontSize: "var(--font-size-sm)",
                  backgroundColor: "var(--color-surface)",
                  color: "var(--color-text-primary)",
                  resize: "vertical",
                  fontFamily: "inherit",
                }}
              />
            </div>

          </form>
        </div>

        {/* Sticky Modal Footer — always visible above the fold at 1280x720 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
            padding: "0.85rem 1.25rem",
            borderTop: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
            flexShrink: 0,
          }}
        >
          {task.shipmentId ? (
            <Link
              href={`/shipments/${task.shipmentId}`}
              style={{
                height: "40px",
                padding: "0 1rem",
                backgroundColor: "transparent",
                color: "var(--color-text-primary)",
                border: "1px solid var(--color-border-strong)",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-medium)",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                textDecoration: "none",
              }}
            >
              <DynamicIcon name="ExternalLink" size={16} />
              <span>مساحة عمل الشحنة</span>
            </Link>
          ) : (
            <span />
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                height: "40px",
                padding: "0 1.1rem",
                backgroundColor: "var(--color-surface-subtle)",
                color: "var(--color-text-secondary)",
                border: "none",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                cursor: "pointer",
              }}
            >
              إلغاء
            </button>

            <button
              type="submit"
              form="task-detail-update-form"
              disabled={isPending}
              style={{
                height: "40px",
                padding: "0 1.35rem",
                backgroundColor: "var(--color-accent)",
                color: "var(--color-accent-ink)",
                border: "none",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-semibold)",
                cursor: isPending ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
              id="save-task-update-btn"
            >
              {isPending ? (
                <>
                  <span className="btn__spinner" aria-hidden="true" />
                  <span>جارٍ الحفظ...</span>
                </>
              ) : (
                <span>حفظ التعديلات</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
