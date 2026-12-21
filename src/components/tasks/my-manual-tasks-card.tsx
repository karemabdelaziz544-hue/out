"use client";

/**
 * My Assigned Manual Tasks Card
 *
 * Allows non-admin operational staff (`data_entry`, `scout`, `inspector`) and
 * `admin`/`manager` to see and complete manual tasks assigned to them directly
 * from `/dashboard` without altering shipment stages or opening `/tasks` to staff.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import { updateManualTaskStatusAction } from "@/lib/tasks/actions";
import type { AdminTaskItem } from "@/types/task";

interface MyManualTasksCardProps {
  tasks: AdminTaskItem[];
}

export function MyManualTasksCard({ tasks }: MyManualTasksCardProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [completingId, setCompletingId] = useState<string | null>(null);

  const [prevTasksProp, setPrevTasksProp] = useState(tasks);
  const [taskList, setTaskList] = useState<AdminTaskItem[]>(tasks);
  if (tasks !== prevTasksProp) {
    setPrevTasksProp(tasks);
    setTaskList(tasks);
  }

  if (taskList.length === 0) return null;

  const handleComplete = (task: AdminTaskItem) => {
    setCompletingId(task.id);
    startTransition(async () => {
      try {
        const res = await updateManualTaskStatusAction({
          taskId: task.id,
          status: "completed",
        });
        if (!res.success) {
          toast.error(res.error || "تعذر إكمال المهمة.");
          return;
        }
        setTaskList((prev) => prev.filter((t) => t.id !== task.id));
        toast.success(
          res.message || "تم إكمال المهمة اليدوية بنجاح دون التأثير على مراحل الشحنة.",
        );
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر إكمال المهمة."));
      } finally {
        setCompletingId(null);
      }
    });
  };

  return (
    <section
      className="card ship-stack ship-stack--md"
      style={{ padding: "var(--space-5)", border: "1px solid var(--color-border)" }}
    >
      <div className="ship-row ship-row--between ship-row--wrap">
        <div className="ship-row ship-row--sm">
          <DynamicIcon name="ClipboardCheck" size={18} />
          <h2
            style={{
              margin: 0,
              fontSize: "var(--font-size-md)",
              fontWeight: "var(--font-weight-bold)",
              color: "var(--color-text-primary)",
            }}
          >
            مهامك اليدوية المسندة ({taskList.length})
          </h2>
        </div>
      </div>

      <div className="ship-stack ship-stack--xs">
        {taskList.map((task) => {
          const isBusy = isPending && completingId === task.id;
          return (
            <div
              key={task.id}
              className="ship-box ship-box--white ship-row ship-row--between ship-row--wrap"
              style={{ gap: "var(--space-3)" }}
            >
              <div className="ship-stack ship-stack--xs" style={{ minWidth: "220px", flex: 1 }}>
                <div className="ship-row ship-row--sm ship-row--wrap">
                  <strong style={{ color: "var(--color-text-primary)" }}>
                    {task.title}
                  </strong>
                  <span
                    className="ship-badge"
                    style={{
                      backgroundColor: "var(--color-accent-subtle)",
                      color: "var(--color-warning)",
                      border: "1px solid var(--color-accent-border)",
                    }}
                  >
                    مهمة يدوية
                  </span>
                  <span className="ship-badge ship-badge--neutral">
                    {task.priorityLabel}
                  </span>
                </div>
                {task.shortDescription && (
                  <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                    {task.shortDescription}
                  </span>
                )}
                <div
                  className="ship-row ship-row--sm ship-row--wrap"
                  style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}
                >
                  {task.shipmentId ? (
                    <Link
                      href={`/shipments/${task.shipmentId}`}
                      dir="ltr"
                      className="ship-ltr"
                      style={{ color: "var(--color-text-primary)", fontWeight: 600 }}
                    >
                      {task.shipmentReference}
                    </Link>
                  ) : (
                    <span>بدون شحنة</span>
                  )}
                  {task.dueDate && (
                    <span>• الاستحقاق: {formatDateAr(task.dueDate)}</span>
                  )}
                </div>
              </div>

              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={isBusy}
                disabled={isPending}
                onClick={() => handleComplete(task)}
              >
                <DynamicIcon name="CheckCircle2" size={14} />
                <span>{isBusy ? "جاري الإكمال..." : "إكمال المهمة"}</span>
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
