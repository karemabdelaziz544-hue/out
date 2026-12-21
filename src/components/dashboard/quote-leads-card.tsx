"use client";

/**
 * Dashboard Quote Leads Card
 *
 * Surfaces incoming `/quote` leads inside `/dashboard` for `admin`, `manager`,
 * and `data_entry`. Managers remain read-only (`canUpdateStatus = false`).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import { updateQuoteLeadStatusAction } from "@/lib/quote/actions";
import {
  QUOTE_DIRECTION_LABELS,
  QUOTE_LEAD_STATUSES,
  QUOTE_LEAD_STATUS_LABELS,
  type QuoteLeadRecord,
  type QuoteLeadStatus,
} from "@/lib/quote/validation";

interface QuoteLeadsCardProps {
  leads: QuoteLeadRecord[];
  canUpdateStatus: boolean;
}

export function QuoteLeadsCard({
  leads,
  canUpdateStatus,
}: QuoteLeadsCardProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  // Render-time prop sync so status updates reflect immediately without reload
  const [prevLeadsProp, setPrevLeadsProp] = useState(leads);
  const [leadList, setLeadList] = useState<QuoteLeadRecord[]>(leads);
  if (leads !== prevLeadsProp) {
    setPrevLeadsProp(leads);
    setLeadList(leads);
  }

  if (leadList.length === 0) return null;

  const newCount = leadList.filter((l) => l.status === "new").length;

  const handleStatusChange = (lead: QuoteLeadRecord, nextStatus: QuoteLeadStatus) => {
    if (nextStatus === lead.status) return;
    startTransition(async () => {
      try {
        const res = await updateQuoteLeadStatusAction({
          leadId: lead.id,
          status: nextStatus,
        });
        if (!res.success) {
          toast.error(res.error || "تعذر تحديث حالة طلب التسعيرة.");
          return;
        }
        setLeadList((prev) =>
          prev.map((row) =>
            row.id === lead.id ? { ...row, status: nextStatus } : row,
          ),
        );
        toast.success(res.message || "تم تحديث حالة طلب التسعيرة بنجاح.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر تحديث حالة طلب التسعيرة."));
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
          <DynamicIcon name="FileSpreadsheet" size={18} />
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: "var(--font-size-md)",
                fontWeight: "var(--font-weight-bold)",
                color: "var(--color-text-primary)",
              }}
            >
              طلبات التسعيرة الواردة ({leadList.length})
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-secondary)",
              }}
            >
              طلبات العملاء القادمة من صفحة «اطلب تسعيرة» العامة
            </p>
          </div>
        </div>

        {newCount > 0 && (
          <span
            className="ship-badge"
            style={{
              backgroundColor: "var(--color-accent-subtle)",
              color: "var(--color-warning)",
              border: "1px solid var(--color-accent-border)",
            }}
          >
            {newCount} طلب جديد
          </span>
        )}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table className="customers-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>المرجع</th>
              <th>العميل</th>
              <th>النوع والمسار</th>
              <th>البضاعة</th>
              <th>التاريخ</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {leadList.map((lead) => (
              <tr key={lead.id}>
                <td>
                  <span dir="ltr" className="ship-ltr" style={{ fontFamily: "monospace", fontWeight: 700 }}>
                    {lead.reference_code}
                  </span>
                </td>
                <td>
                  <strong>{lead.customer_name}</strong>
                  <span
                    dir="ltr"
                    className="ship-ltr"
                    style={{
                      display: "block",
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {lead.customer_phone}
                  </span>
                  {lead.customer_email && (
                    <span
                      dir="ltr"
                      className="ship-ltr"
                      style={{
                        display: "block",
                        fontSize: "var(--font-size-xs)",
                        color: "var(--color-text-muted)",
                      }}
                    >
                      {lead.customer_email}
                    </span>
                  )}
                </td>
                <td>
                  <span className="ship-badge ship-badge--neutral">
                    {QUOTE_DIRECTION_LABELS[lead.shipment_direction]}
                  </span>
                  <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", marginTop: "4px" }}>
                    {lead.origin_country} ← {lead.destination_port}
                  </div>
                </td>
                <td>
                  <div style={{ fontSize: "var(--font-size-sm)", fontWeight: 600 }}>
                    {lead.goods_type}
                  </div>
                  {(lead.approx_weight_kg != null || lead.packages_count != null) && (
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
                      {lead.approx_weight_kg != null ? `${lead.approx_weight_kg} كجم` : ""}
                      {lead.approx_weight_kg != null && lead.packages_count != null ? " • " : ""}
                      {lead.packages_count != null ? `${lead.packages_count} طرد` : ""}
                    </div>
                  )}
                </td>
                <td style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                  {formatDateAr(lead.created_at)}
                </td>
                <td>
                  {canUpdateStatus ? (
                    <select
                      aria-label={`حالة طلب التسعيرة ${lead.reference_code}`}
                      className="ship-select"
                      style={{ width: "auto", minWidth: "145px" }}
                      value={lead.status}
                      disabled={isPending}
                      onChange={(e) =>
                        handleStatusChange(lead, e.target.value as QuoteLeadStatus)
                      }
                    >
                      {QUOTE_LEAD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {QUOTE_LEAD_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="ship-badge ship-badge--outline">
                      {QUOTE_LEAD_STATUS_LABELS[lead.status] || lead.status}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
