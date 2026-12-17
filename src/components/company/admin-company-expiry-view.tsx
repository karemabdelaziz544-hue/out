"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import type {
  AdminCompanyExpiryRow,
  AdminCompanyPaperExpiry,
} from "@/lib/company/queries";

interface AdminCompanyExpiryViewProps {
  rows: AdminCompanyExpiryRow[];
  todayCairoIso: string;
}

type ExpiryFilter = "all" | "expired" | "expiring";

function StateChip({ state }: { state: "expired" | "expiring" | "valid" }) {
  if (state === "expired") {
    return (
      <span
        className="ship-badge ship-badge--danger"
        style={{
          backgroundColor: "var(--color-danger-bg)",
          color: "var(--color-danger)",
          border: "1px solid var(--color-danger-border)",
        }}
      >
        منتهي
      </span>
    );
  }
  if (state === "expiring") {
    return (
      <span
        className="ship-badge"
        style={{
          backgroundColor: "var(--color-warning-bg)",
          color: "var(--color-warning)",
          border: "1px solid var(--color-warning-border)",
        }}
      >
        قريب الانتهاء
      </span>
    );
  }
  return (
    <span
      className="ship-badge"
      style={{
        backgroundColor: "var(--color-success-bg)",
        color: "var(--color-success)",
        border: "1px solid var(--color-success-border)",
      }}
    >
      سليم
    </span>
  );
}

function PaperDateCell({ paper }: { paper: AdminCompanyPaperExpiry }) {
  if (!paper.expiresOn) {
    return (
      <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
        غير محدد
      </span>
    );
  }

  const colorVar =
    paper.state === "expired"
      ? "var(--color-danger)"
      : paper.state === "expiring"
        ? "var(--color-warning)"
        : "var(--color-text-primary)";

  const daysText =
    paper.daysLeft === null
      ? ""
      : paper.daysLeft <= 0
        ? paper.daysLeft === 0
          ? "ينتهي اليوم"
          : `منتهي منذ ${Math.abs(paper.daysLeft)} يوم`
        : `باقي ${paper.daysLeft} يوم`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.15rem" }}>
      <span
        dir="ltr"
        className="ship-ltr"
        style={{
          fontSize: "var(--font-size-xs)",
          fontFamily: "var(--font-family-mono)",
          fontWeight: 700,
          color: colorVar,
        }}
      >
        {paper.expiresOn}
      </span>
      <span
        style={{
          fontSize: "var(--font-size-xs)",
          color: paper.state === "valid" ? "var(--color-text-muted)" : colorVar,
        }}
      >
        {daysText}
      </span>
    </div>
  );
}

export function AdminCompanyExpiryView({
  rows,
  todayCairoIso,
}: AdminCompanyExpiryViewProps) {
  const [filter, setFilter] = useState<ExpiryFilter>("all");
  const [query, setQuery] = useState("");

  const expiredCount = rows.filter((r) => r.overallState === "expired").length;
  const expiringCount = rows.filter((r) => r.overallState === "expiring").length;
  const validCount = rows.filter((r) => r.overallState === "valid").length;

  const normalizedQ = query.trim().toLowerCase();
  const filteredRows = rows.filter((r) => {
    if (filter === "expired" && r.overallState !== "expired") return false;
    if (filter === "expiring" && r.overallState !== "expiring") return false;
    if (normalizedQ) {
      return (
        r.name.toLowerCase().includes(normalizedQ) ||
        (r.customer_name || "").toLowerCase().includes(normalizedQ) ||
        (r.customer_email || "").toLowerCase().includes(normalizedQ)
      );
    }
    return true;
  });

  return (
    <div className="customers-container" dir="rtl">
      <div
        className="card"
        style={{
          padding: "var(--space-5)",
          marginBottom: "1.25rem",
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="FileClock" size={22} />
          </div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "var(--font-size-xl)",
                fontWeight: 800,
                color: "var(--color-text-primary)",
              }}
            >
              صلاحية مستندات الشركات
            </h1>
            <p
              style={{
                margin: 0,
                marginTop: "0.2rem",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-secondary)",
              }}
            >
              مراقبة تواريخ انتهاء السجل التجاري والبطاقة الضريبية والاستيرادية والقيمة المضافة (بتوقيت القاهرة:{" "}
              <span dir="ltr" className="ship-ltr">
                {todayCairoIso}
              </span>
              )
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <span className="ship-badge">الكل: {rows.length}</span>
          <span
            className="ship-badge"
            style={{
              backgroundColor: "var(--color-danger-bg)",
              color: "var(--color-danger)",
              border: "1px solid var(--color-danger-border)",
            }}
          >
            منتهي: {expiredCount}
          </span>
          <span
            className="ship-badge"
            style={{
              backgroundColor: "var(--color-warning-bg)",
              color: "var(--color-warning)",
              border: "1px solid var(--color-warning-border)",
            }}
          >
            قريب الانتهاء: {expiringCount}
          </span>
          <span
            className="ship-badge"
            style={{
              backgroundColor: "var(--color-success-bg)",
              color: "var(--color-success)",
              border: "1px solid var(--color-success-border)",
            }}
          >
            سليم: {validCount}
          </span>
        </div>
      </div>

      {/* Filters & Search */}
      <div
        className="ship-toolbar"
        style={{ marginBottom: "1rem", display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <Button
            type="button"
            variant={filter === "all" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            الكل ({rows.length})
          </Button>
          <Button
            type="button"
            variant={filter === "expired" ? "danger" : "secondary"}
            size="sm"
            onClick={() => setFilter("expired")}
          >
            منتهي ({expiredCount})
          </Button>
          <Button
            type="button"
            variant={filter === "expiring" ? "accent" : "secondary"}
            size="sm"
            onClick={() => setFilter("expiring")}
          >
            قريب الانتهاء ({expiringCount})
          </Button>
        </div>

        <div className="ship-search-wrap" style={{ maxWidth: "360px", width: "100%" }}>
          <div className="customers-search-box">
            <span className="customers-search-box__icon" aria-hidden="true">
              <DynamicIcon name="Search" size={16} />
            </span>
            <input
              type="text"
              className="ship-input"
              placeholder="بحث باسم الشركة أو العميل..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="بحث في صلاحية مستندات الشركات"
            />
          </div>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div
          className="card"
          style={{
            padding: "2.5rem 1.5rem",
            textAlign: "center",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface)",
            color: "var(--color-text-secondary)",
          }}
        >
          لا توجد شركات مطابقة لهذا الفلتر.
        </div>
      ) : (
        <div
          className="card"
          style={{
            overflow: "hidden",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface)",
            padding: 0,
          }}
        >
          <div className="responsive-table-desktop" style={{ overflowX: "auto" }}>
            <table
              className="customers-table data-table-compact"
              style={{ width: "100%", borderCollapse: "collapse", textAlign: "right" }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: "var(--color-surface-raised)",
                    borderBottom: "1px solid var(--color-border)",
                  }}
                >
                  <th>الشركة</th>
                  <th>السجل التجاري</th>
                  <th>البطاقة الضريبية</th>
                  <th>البطاقة الاستيرادية</th>
                  <th>القيمة المضافة</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                        {row.customer_id ? (
                          <Link
                            href={`/customers/${row.customer_id}`}
                            style={{
                              fontWeight: 700,
                              color: "var(--color-text-primary)",
                              textDecoration: "none",
                            }}
                          >
                            {row.name}
                          </Link>
                        ) : (
                          <strong style={{ color: "var(--color-text-primary)" }}>{row.name}</strong>
                        )}
                        {row.customer_name && (
                          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                            {row.customer_name}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <PaperDateCell paper={row.papers.commercial_registration} />
                    </td>
                    <td>
                      <PaperDateCell paper={row.papers.tax_card} />
                    </td>
                    <td>
                      <PaperDateCell paper={row.papers.import_card} />
                    </td>
                    <td>
                      <PaperDateCell paper={row.papers.vat} />
                    </td>
                    <td>
                      <StateChip state={row.overallState} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="responsive-cards-mobile" style={{ padding: "var(--space-3)", gap: "var(--space-3)" }}>
            {filteredRows.map((row) => (
              <div
                key={row.id}
                className="mobile-record-card"
                style={{
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--color-surface-raised)",
                }}
              >
                <div className="mobile-record-card__header">
                  <strong>{row.name}</strong>
                  <StateChip state={row.overallState} />
                </div>
                <div className="mobile-record-card__body" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>السجل التجاري</div>
                    <PaperDateCell paper={row.papers.commercial_registration} />
                  </div>
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>البطاقة الضريبية</div>
                    <PaperDateCell paper={row.papers.tax_card} />
                  </div>
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>البطاقة الاستيرادية</div>
                    <PaperDateCell paper={row.papers.import_card} />
                  </div>
                  <div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>القيمة المضافة</div>
                    <PaperDateCell paper={row.papers.vat} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
