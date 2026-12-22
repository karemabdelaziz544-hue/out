"use client";

import React from "react";
import Link from "next/link";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import type { AdminTaskItem } from "@/types/task";
import type { CustomsStageStatus } from "@/types/journey";

const TASK_STATUS_STYLE: Record<
  CustomsStageStatus | "cancelled",
  { bg: string; color: string; borderColor: string }
> = {
  cancelled: {
    bg: "var(--color-danger-bg)",
    color: "var(--color-danger)",
    borderColor: "var(--color-danger-border)",
  },
  not_applicable: {
    bg: "var(--color-surface-subtle)",
    color: "var(--color-text-muted)",
    borderColor: "var(--color-border)",
  },
  skipped: {
    bg: "var(--color-success-bg)",
    color: "var(--color-success)",
    borderColor: "var(--color-success-border)",
  },
  pending: {
    bg: "var(--color-surface-raised)",
    color: "var(--color-text-secondary)",
    borderColor: "var(--color-border-strong)",
  },
  in_progress: {
    bg: "var(--color-info-bg)",
    color: "var(--color-info)",
    borderColor: "var(--color-info-border)",
  },
  awaiting_external_response: {
    bg: "var(--color-warning-bg)",
    color: "var(--color-warning)",
    borderColor: "var(--color-warning-border)",
  },
  needs_correction: {
    bg: "var(--color-orange-bg)",
    color: "var(--color-orange)",
    borderColor: "var(--color-orange-border)",
  },
  blocked: {
    bg: "var(--color-danger-bg)",
    color: "var(--color-danger)",
    borderColor: "var(--color-danger-border)",
  },
  completed: {
    bg: "var(--color-success-bg)",
    color: "var(--color-success)",
    borderColor: "var(--color-success-border)",
  },
};

interface TasksMobileListProps {
  tasks: AdminTaskItem[];
  onOpenTask: (task: AdminTaskItem) => void;
}

export function TasksMobileList({ tasks, onOpenTask }: TasksMobileListProps) {
  if (tasks.length === 0) return null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
        width: "100%",
      }}
    >
      {tasks.map((task) => {
        const statusCfg = TASK_STATUS_STYLE[task.status];

        return (
          <div
            key={task.id}
            className="card"
            style={{
              padding: "1rem",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
              borderRadius: "var(--radius-lg)",
            }}
          >
            {/* Top row: Stage Order, Title & Status */}
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "0.5rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "var(--font-size-xs)",
                    fontWeight: "bold",
                    color: "var(--color-accent-ink)",
                    backgroundColor: "var(--color-accent)",
                    padding: "2px 6px",
                    borderRadius: "var(--radius-xs)",
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {task.taskKind === "manual"
                    ? "مهمة يدوية"
                    : String(task.stageOrder ?? 0).padStart(2, "0")}
                </span>
                <span
                  style={{
                    fontWeight: "var(--font-weight-bold)",
                    fontSize: "var(--font-size-base)",
                    color: "var(--color-text-primary)",
                  }}
                >
                  {task.title}
                </span>
              </div>

              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-semibold)",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "var(--radius-full)",
                  backgroundColor: statusCfg?.bg || "var(--color-surface-subtle)",
                  color: statusCfg?.color || "var(--color-text-secondary)",
                  border: `1px solid ${statusCfg?.borderColor || "var(--color-border)"}`,
                  whiteSpace: "nowrap",
                }}
              >
                <span>{task.statusLabel}</span>
              </span>
            </div>

            {/* Overdue alert if applicable */}
            {task.isOverdue && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "bold",
                  color: "var(--color-danger)",
                  backgroundColor: "var(--color-danger-bg)",
                  border: "1px solid var(--color-danger-border)",
                  padding: "4px 8px",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <DynamicIcon name="AlertTriangle" size={12} />
                <span>المهمة متأخرة عن الموعد المستهدف (SLA)</span>
              </div>
            )}

            {/* Middle Row: Shipment Ref & Customer */}
            <div
              style={{
                backgroundColor: "var(--color-surface-raised)",
                padding: "0.6rem 0.75rem",
                borderRadius: "var(--radius-md)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "var(--font-size-xs)",
              }}
            >
              <div>
                <span style={{ color: "var(--color-text-muted)", display: "block" }}>الشحنة المرتبطة</span>
                {task.shipmentId ? (
                  <Link
                    href={`/shipments/${task.shipmentId}`}
                    style={{
                      fontWeight: "bold",
                      color: "var(--color-text-primary)",
                      textDecoration: "underline",
                      fontFamily: "monospace",
                      direction: "ltr",
                      display: "inline-block",
                    }}
                  >
                    {task.shipmentReference}
                  </Link>
                ) : (
                  <span style={{ color: "var(--color-text-muted)" }}>بدون شحنة</span>
                )}
              </div>

              <div style={{ textAlign: "left" }}>
                <span style={{ color: "var(--color-text-muted)", display: "block" }}>العميل / الشركة</span>
                <span style={{ fontWeight: "var(--font-weight-medium)", color: "var(--color-text-primary)" }}>
                  {task.companyName || task.customerName || "غير محدد"}
                </span>
              </div>
            </div>

            {/* Bottom Row: Role & Due Date */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <DynamicIcon name="User" size={12} />
                <span>المسؤول: {task.assignedToName || task.roleLabel}</span>
              </div>

              <div>
                <span>
                  {task.targetCompletionAt
                    ? formatDateAr(task.targetCompletionAt)
                    : task.taskKind === "manual"
                    ? "بدون موعد"
                    : `SLA: ${task.targetDurationHours} س`}
                </span>
              </div>
            </div>

            {/* Action Button */}
            <button
              type="button"
              onClick={() => onOpenTask(task)}
              style={{
                width: "100%",
                height: "44px",
                backgroundColor: "var(--color-action-bg)",
                color: "var(--color-action-text)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-action-border)",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-semibold)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                cursor: "pointer",
                marginTop: "0.25rem",
              }}
            >
              <DynamicIcon name="Eye" size={16} />
              <span>عرض تفاصيل المهمة ومتابعتها</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
