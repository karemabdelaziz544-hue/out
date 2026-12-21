"use client";

/**
 * Document Expiry Badge Component
 *
 * Displays a document's expiry date with the same expired (red) and
 * near-expiry (amber) styling used on the /company page.
 */

import {
  classifyExpiryDays,
  diffCalendarDays,
  getCairoTodayIso,
} from "@/lib/company/expiry";

interface DocumentExpiryBadgeProps {
  expiresAt?: string | null;
  todayIso?: string;
  showEmptyLabel?: boolean;
}

export function DocumentExpiryBadge({
  expiresAt,
  todayIso,
  showEmptyLabel = false,
}: DocumentExpiryBadgeProps) {
  const cleanDate = expiresAt ? String(expiresAt).trim().slice(0, 10) : "";

  if (!cleanDate) {
    return (
      <span
        style={{
          fontSize: "var(--font-size-xs)",
          color: "var(--color-text-muted)",
        }}
      >
        {showEmptyLabel ? "غير محدد" : "—"}
      </span>
    );
  }

  const effectiveToday = todayIso || getCairoTodayIso();
  const daysLeft = diffCalendarDays(cleanDate, effectiveToday);
  const state = classifyExpiryDays(daysLeft);

  if (state === "expired" && daysLeft !== null) {
    const label =
      daysLeft === 0 ? "ينتهي اليوم" : `منتهي منذ ${Math.abs(daysLeft)} يوم`;
    return (
      <span
        className="status-badge"
        title={`منتهي الصلاحية (${label})`}
        style={{
          backgroundColor: "var(--color-danger-bg)",
          color: "var(--color-danger)",
          border: "1px solid var(--color-danger-border)",
          fontSize: "11px",
          padding: "0.15rem 0.45rem",
          whiteSpace: "nowrap",
          display: "inline-flex",
          alignItems: "center",
          gap: "0.3rem",
        }}
      >
        <span dir="ltr" className="ship-ltr">
          {cleanDate}
        </span>
        <span>({label})</span>
      </span>
    );
  }

  if (state === "expiring" && daysLeft !== null) {
    return (
      <span
        className="status-badge"
        title={`قريب الانتهاء (باقي ${daysLeft} يوم)`}
        style={{
          backgroundColor: "var(--color-warning-bg)",
          color: "var(--color-warning)",
          border: "1px solid var(--color-warning-border)",
          fontSize: "11px",
          padding: "0.15rem 0.45rem",
          whiteSpace: "nowrap",
          display: "inline-flex",
          alignItems: "center",
          gap: "0.3rem",
        }}
      >
        <span dir="ltr" className="ship-ltr">
          {cleanDate}
        </span>
        <span>(باقي {daysLeft} يوم)</span>
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      className="customer-cell-date ship-ltr"
      title={cleanDate}
      style={{ whiteSpace: "nowrap" }}
    >
      {cleanDate}
    </span>
  );
}
