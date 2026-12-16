"use client";

import React from "react";
import { DynamicIcon } from "@/components/ui/icon";
import type { TaskStats } from "@/types/task";

interface TasksKpiCardsProps {
  stats: TaskStats;
  activeStatus: string;
  onSelectStatus: (status: string) => void;
}

export function TasksKpiCards({
  stats,
  activeStatus,
  onSelectStatus,
}: TasksKpiCardsProps) {
  const cards = [
    {
      id: "all",
      label: "إجمالي المهام التشغيلية",
      count: stats.totalTasks,
      icon: "CheckSquare",
      color: "var(--color-text-primary)",
      accent: "var(--color-accent)",
      bg: "var(--color-surface)",
    },
    {
      id: "pending",
      label: "بانتظار البدء",
      count: stats.pendingTasks,
      icon: "Clock",
      color: "var(--color-text-secondary)",
      accent: "var(--color-text-muted)",
      bg: "var(--color-surface-raised)",
    },
    {
      id: "in_progress",
      label: "قيد التنفيذ والمتابعة",
      count: stats.inProgressTasks,
      icon: "Loader",
      color: "var(--color-info)",
      accent: "var(--color-info)",
      bg: "var(--color-info-bg)",
    },
    {
      id: "overdue",
      label: "مهام متأخرة (تجاوزت الـ SLA)",
      count: stats.overdueTasks,
      icon: "AlertTriangle",
      color: "var(--color-danger)",
      accent: "var(--color-danger)",
      bg: stats.overdueTasks > 0 ? "var(--color-danger-bg)" : "var(--color-surface)",
      highlightBorder: stats.overdueTasks > 0,
    },
    {
      id: "completed",
      label: "مهام مكتملة وموثقة",
      count: stats.completedTasks,
      icon: "CheckCircle",
      color: "var(--color-success)",
      accent: "var(--color-success)",
      bg: "var(--color-success-bg)",
    },
  ];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: "1rem",
        width: "100%",
      }}
    >
      {cards.map((c) => {
        const isActive = activeStatus === c.id || (activeStatus === "all" && c.id === "all");
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectStatus(c.id)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "1rem 1.25rem",
              borderRadius: "var(--radius-lg)",
              backgroundColor: c.bg,
              border: isActive
                ? "2px solid var(--color-accent)"
                : c.highlightBorder
                ? "1px solid var(--color-danger-border)"
                : "1px solid var(--color-border)",
              boxShadow: isActive ? "var(--shadow-md)" : "var(--shadow-sm)",
              cursor: "pointer",
              textAlign: "right",
              transition: "all var(--transition-fast)",
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div>
              <span
                style={{
                  display: "block",
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-muted)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "4px",
                }}
              >
                {c.label}
              </span>
              <span
                style={{
                  fontSize: "var(--font-size-2xl)",
                  fontWeight: "var(--font-weight-bold)",
                  color: c.color,
                  lineHeight: 1,
                }}
              >
                {c.count}
              </span>
            </div>

            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-hover-overlay)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: c.accent,
              }}
            >
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <DynamicIcon name={c.icon as any} size={20} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
