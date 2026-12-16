"use client";

/**
 * Company Documents Stats Summary Cards
 */

import { DynamicIcon } from "@/components/ui/icon";

interface CompanyDocumentsStatsProps {
  stats: {
    total: number;
    pending: number;
    approved: number;
  };
}

export function CompanyDocumentsStats({ stats }: CompanyDocumentsStatsProps) {
  const cards = [
    {
      label: "إجمالي المستندات",
      value: stats.total,
      icon: "FileCheck2",
      color: "var(--color-text-primary)",
      bgColor: "var(--color-accent-subtle)",
      iconColor: "var(--color-warning)",
    },
    {
      label: "قيد المراجعة",
      value: stats.pending,
      icon: "Clock",
      color: "var(--color-warning)",
      bgColor: "var(--color-warning-bg)",
      iconColor: "var(--color-warning)",
    },
    {
      label: "المستندات المعتمدة",
      value: stats.approved,
      icon: "ShieldCheck",
      color: "var(--color-success)",
      bgColor: "var(--color-success-bg)",
      iconColor: "var(--color-success)",
    },
  ];

  return (
    <div className="customers-stats-grid" style={{ marginBottom: "1.5rem" }}>
      {cards.map((card) => (
        <div key={card.label} className="customers-stat-card">
          <div
            className="customers-stat-card__icon"
            style={{
              backgroundColor: card.bgColor,
              color: card.iconColor,
            }}
          >
            <DynamicIcon name={card.icon} size={22} />
          </div>
          <div className="customers-stat-card__info">
            <span className="customers-stat-card__label">{card.label}</span>
            <span
              className="customers-stat-card__value"
              style={{ color: card.color }}
            >
              {card.value}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
