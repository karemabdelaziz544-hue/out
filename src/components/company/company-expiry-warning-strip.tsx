"use client";

import Link from "next/link";
import { DynamicIcon } from "@/components/ui/icon";
import {
  getCompanyExpiryAlerts,
  type CustomerDocumentExpiryInput,
} from "@/lib/company/expiry";
import type { Company, CompanyDocument } from "@/types";

interface CompanyExpiryWarningStripProps {
  company: Company | null;
  companyDocuments?: readonly CompanyDocument[];
  customerDocuments?: readonly CustomerDocumentExpiryInput[];
  todayIso: string;
  showManageLink?: boolean;
}

export function CompanyExpiryWarningStrip({
  company,
  companyDocuments = [],
  customerDocuments = [],
  todayIso,
  showManageLink = false,
}: CompanyExpiryWarningStripProps) {
  const alerts = getCompanyExpiryAlerts(
    company,
    companyDocuments,
    todayIso,
    customerDocuments,
  );
  if (alerts.length === 0) return null;

  const hasExpired = alerts.some((a) => a.state === "expired");

  return (
    <section
      aria-label="تنبيهات انتهاء صلاحية مستندات الشركة"
      role="alert"
      style={{
        padding: "1rem 1.25rem",
        borderRadius: "var(--radius-lg)",
        backgroundColor: hasExpired ? "var(--color-danger-bg)" : "var(--color-warning-bg)",
        border: `1px solid ${
          hasExpired ? "var(--color-danger-border)" : "var(--color-warning-border)"
        }`,
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span
            style={{
              color: hasExpired ? "var(--color-danger)" : "var(--color-warning)",
              display: "inline-flex",
              alignItems: "center",
            }}
          >
            <DynamicIcon name="AlertTriangle" size={18} />
          </span>
          <strong
            style={{
              fontSize: "var(--font-size-sm)",
              color: hasExpired ? "var(--color-danger)" : "var(--color-warning)",
            }}
          >
            {hasExpired
              ? "تنبيه: توجد مستندات شركة منتهية أو قريبة من الانتهاء"
              : "تنبيه: توجد مستندات شركة تنتهي خلال 30 يومًا"}
          </strong>
        </div>

        {showManageLink && (
          <Link href="/company" className="btn btn--secondary btn--sm">
            تحديث تواريخ الصلاحية
          </Link>
        )}
      </div>

      <ul
        style={{
          margin: 0,
          paddingInlineStart: "1.25rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.35rem",
          fontSize: "var(--font-size-xs)",
          color: "var(--color-text-primary)",
        }}
      >
        {alerts.map((item) => (
          <li key={`${item.documentKey}-${item.expiresOn}`}>
            <strong>{item.labelAr}</strong> — تاريخ الانتهاء:{" "}
            <span dir="ltr" className="ship-ltr">
              {item.expiresOn}
            </span>{" "}
            (
            <strong
              style={{
                color:
                  item.state === "expired"
                    ? "var(--color-danger)"
                    : "var(--color-warning)",
              }}
            >
              {item.daysLeft <= 0
                ? item.daysLeft === 0
                  ? "ينتهي اليوم"
                  : `منتهي منذ ${Math.abs(item.daysLeft)} يوم`
                : `باقي ${item.daysLeft} يوم`}
            </strong>
            )
          </li>
        ))}
      </ul>
    </section>
  );
}
