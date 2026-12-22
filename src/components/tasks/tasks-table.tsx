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

interface TasksTableProps {
  tasks: AdminTaskItem[];
  onOpenTask: (task: AdminTaskItem) => void;
  onResetFilters: () => void;
}

export function TasksTable({ tasks, onOpenTask, onResetFilters }: TasksTableProps) {
  if (tasks.length === 0) {
    return (
      <div
        className="card"
        style={{
          padding: "3rem 1.5rem",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "1rem",
          backgroundColor: "var(--color-surface)",
        }}
      >
        <div
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            backgroundColor: "var(--color-accent-subtle)",
            color: "var(--color-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <DynamicIcon name="CheckSquare" size={28} />
        </div>
        <h3 style={{ fontSize: "var(--font-size-lg)", fontWeight: "var(--font-weight-bold)" }}>
          لا توجد مهام مطابقة للبحث أو التصفية الحالية
        </h3>
        <p style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)", maxWidth: "420px" }}>
          جرب تغيير معايير البحث أو تصفية الحالات والأدوار لعرض المزيد من المهام التشغيلية.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="btn btn--secondary"
          style={{ height: "40px", marginTop: "0.5rem" }}
        >
          عرض كافة المهام
        </button>
      </div>
    );
  }

  return (
    <div
      className="card"
      style={{
        overflow: "hidden",
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
      }}
    >
      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            textAlign: "right",
            fontSize: "var(--font-size-sm)",
          }}
        >
          <thead>
            <tr
              style={{
                backgroundColor: "var(--color-surface-raised)",
                borderBottom: "1px solid var(--color-border)",
                color: "var(--color-text-secondary)",
                fontWeight: "var(--font-weight-semibold)",
                fontSize: "var(--font-size-xs)",
              }}
            >
              <th style={{ padding: "0.85rem 1rem", width: "60px" }}>#</th>
              <th style={{ padding: "0.85rem 1rem" }}>المهمة والمرحلة</th>
              <th style={{ padding: "0.85rem 1rem" }}>الشحنة المرتبطة</th>
              <th style={{ padding: "0.85rem 1rem" }}>الدور المسؤول</th>
              <th style={{ padding: "0.85rem 1rem" }}>الحالة التشغيلية</th>
              <th style={{ padding: "0.85rem 1rem" }}>الأولوية والموعد</th>
              <th style={{ padding: "0.85rem 1rem", textAlign: "center", width: "120px" }}>
                الإجراء
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task, idx) => {
              const statusCfg = TASK_STATUS_STYLE[task.status];
              const isEven = idx % 2 === 0;

              return (
                <tr
                  key={task.id}
                  style={{
                    backgroundColor: isEven ? "var(--color-surface)" : "var(--color-surface-raised)",
                    borderBottom: "1px solid var(--color-border)",
                    transition: "background-color var(--transition-fast)",
                  }}
                >
                  {/* Stage Order or Manual Tag */}
                  <td style={{ padding: "1rem", fontWeight: "var(--font-weight-bold)", color: "var(--color-text-muted)" }}>
                    {task.taskKind === "manual" ? (
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          color: "var(--color-warning)",
                          backgroundColor: "var(--color-accent-subtle)",
                          border: "1px solid var(--color-accent-border)",
                          padding: "2px 6px",
                          borderRadius: "var(--radius-xs)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        يدوية
                      </span>
                    ) : (
                      String(task.stageOrder ?? 0).padStart(2, "0")
                    )}
                  </td>

                  {/* Task Title & Short Desc */}
                  <td style={{ padding: "1rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)" }}>
                        {task.title}
                      </span>
                      {task.taskKind === "manual" && (
                        <span
                          style={{
                            fontSize: "10px",
                            fontWeight: 700,
                            color: "var(--color-warning)",
                            backgroundColor: "var(--color-accent-subtle)",
                            border: "1px solid var(--color-accent-border)",
                            padding: "1px 6px",
                            borderRadius: "var(--radius-full)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          مهمة يدوية
                        </span>
                      )}
                    </div>
                    {task.shortDescription && (
                      <div
                        style={{
                          fontSize: "var(--font-size-xs)",
                          color: "var(--color-text-muted)",
                          marginTop: "2px",
                          maxWidth: "320px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {task.shortDescription}
                      </div>
                    )}
                  </td>

                  {/* Shipment Reference & Customer */}
                  <td style={{ padding: "1rem" }}>
                    {task.shipmentId ? (
                      <>
                        <Link
                          href={`/shipments/${task.shipmentId}`}
                          style={{
                            fontWeight: "var(--font-weight-bold)",
                            color: "var(--color-text-primary)",
                            textDecoration: "none",
                            fontFamily: "monospace",
                            direction: "ltr",
                            display: "inline-block",
                          }}
                          title="فتح صفحة تفاصيل الشحنة"
                        >
                          {task.shipmentReference}
                        </Link>
                        <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", marginTop: "2px" }}>
                          {task.companyName || task.customerName || "عميل غير محدد"}
                        </div>
                      </>
                    ) : (
                      <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                        بدون شحنة
                      </span>
                    )}
                  </td>

                  {/* Responsible Role */}
                  <td style={{ padding: "1rem" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px", alignItems: "flex-start" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "var(--font-size-xs)",
                          fontWeight: "var(--font-weight-medium)",
                          padding: "0.25rem 0.65rem",
                          borderRadius: "var(--radius-full)",
                          backgroundColor: "var(--color-surface-subtle)",
                          color: "var(--color-text-secondary)",
                          border: "1px solid var(--color-border)",
                        }}
                      >
                        <DynamicIcon name="User" size={12} />
                        <span>{task.assignedToName || task.roleLabel}</span>
                      </span>
                      {task.assignedToName && (
                        <span style={{ fontSize: "10px", color: "var(--color-text-muted)" }}>
                          {task.roleLabel}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Operational Status */}
                  <td style={{ padding: "1rem" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          fontSize: "var(--font-size-xs)",
                          fontWeight: "var(--font-weight-semibold)",
                          padding: "0.25rem 0.65rem",
                          borderRadius: "var(--radius-full)",
                          backgroundColor: statusCfg?.bg || "var(--color-surface-subtle)",
                          color: statusCfg?.color || "var(--color-text-secondary)",
                          border: `1px solid ${statusCfg?.borderColor || "var(--color-border)"}`,
                        }}
                      >
                        <span
                          style={{
                            width: "6px",
                            height: "6px",
                            borderRadius: "50%",
                            backgroundColor: statusCfg?.color || "var(--color-text-muted)",
                          }}
                        />
                        <span>{task.statusLabel}</span>
                      </span>

                      {task.isOverdue && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "10px",
                            fontWeight: "bold",
                            color: "var(--color-danger)",
                            backgroundColor: "var(--color-danger-bg)",
                            border: "1px solid var(--color-danger-border)",
                            padding: "1px 6px",
                            borderRadius: "var(--radius-xs)",
                          }}
                        >
                          <DynamicIcon name="AlertTriangle" size={10} />
                          <span>متأخرة عن الموعد</span>
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Priority & Target Due Date */}
                  <td style={{ padding: "1rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span
                        style={{
                          fontSize: "var(--font-size-xs)",
                          fontWeight: "var(--font-weight-medium)",
                          color:
                            task.priority === "urgent"
                              ? "var(--color-danger)"
                              : task.priority === "high"
                              ? "var(--color-orange)"
                              : task.priority === "medium"
                              ? "var(--color-info)"
                              : "var(--color-text-muted)",
                        }}
                      >
                        {task.priorityLabel}
                      </span>
                    </div>

                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", marginTop: "2px" }}>
                      {task.targetCompletionAt
                        ? formatDateAr(task.targetCompletionAt)
                        : task.taskKind === "manual"
                        ? "بدون موعد محدد"
                        : `الهدف: ${task.targetDurationHours} ساعة`}
                    </div>
                  </td>

                  {/* Actions */}
                  <td style={{ padding: "1rem", textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      style={{
                        padding: "0.35rem 0.85rem",
                        backgroundColor: "var(--color-action-bg)",
                        color: "var(--color-action-text)",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--color-action-border)",
                        fontSize: "var(--font-size-xs)",
                        fontWeight: "var(--font-weight-medium)",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        transition: "background-color var(--transition-fast)",
                      }}
                    >
                      <DynamicIcon name="Eye" size={12} />
                      <span>متابعة</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
