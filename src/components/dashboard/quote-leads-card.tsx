"use client";

/**
 * Dashboard Quote Leads Card
 *
 * Surfaces incoming `/quote` leads inside `/dashboard` for `admin`, `manager`,
 * and `data_entry`. Archived leads are strictly excluded from the default view,
 * counter, and new-lead badge, and can be inspected via the «المؤرشفة» filter.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import {
  deleteQuoteLeadAction,
  updateQuoteLeadStatusAction,
} from "@/lib/quote/actions";
import {
  QUOTE_DIRECTION_LABELS,
  QUOTE_LEAD_STATUSES,
  QUOTE_LEAD_STATUS_LABELS,
  type QuoteLeadRecord,
  type QuoteLeadStatus,
} from "@/lib/quote/validation";

interface QuoteLeadsCardProps {
  leads: QuoteLeadRecord[];
  archivedLeads?: QuoteLeadRecord[];
  canUpdateStatus: boolean;
  canDeleteAny?: boolean;
  canDeleteArchived?: boolean;
}

export function QuoteLeadsCard({
  leads,
  archivedLeads = [],
  canUpdateStatus,
  canDeleteAny = false,
  canDeleteArchived = false,
}: QuoteLeadsCardProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [view, setView] = useState<"active" | "archived">("active");
  const [deleteTarget, setDeleteTarget] = useState<QuoteLeadRecord | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  // Render-time prop sync so status changes and deletions reflect immediately
  const [prevLeadsProp, setPrevLeadsProp] = useState(leads);
  const [activeList, setActiveList] = useState<QuoteLeadRecord[]>(
    () => leads.filter((l) => l.status !== "archived"),
  );
  if (leads !== prevLeadsProp) {
    setPrevLeadsProp(leads);
    setActiveList(leads.filter((l) => l.status !== "archived"));
  }

  const [prevArchivedProp, setPrevArchivedProp] = useState(archivedLeads);
  const [archivedList, setArchivedList] = useState<QuoteLeadRecord[]>(archivedLeads);
  if (archivedLeads !== prevArchivedProp) {
    setPrevArchivedProp(archivedLeads);
    setArchivedList(archivedLeads);
  }

  if (activeList.length === 0 && archivedList.length === 0) return null;

  const displayedList = view === "archived" ? archivedList : activeList;
  const newCount = activeList.filter((l) => l.status === "new").length;

  const canDeleteLead = (lead: QuoteLeadRecord) =>
    canDeleteAny || (canDeleteArchived && lead.status === "archived");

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
        const updatedLead: QuoteLeadRecord = { ...lead, status: nextStatus };
        if (nextStatus === "archived") {
          setActiveList((prev) => prev.filter((row) => row.id !== lead.id));
          setArchivedList((prev) => [
            updatedLead,
            ...prev.filter((row) => row.id !== lead.id),
          ]);
        } else {
          setArchivedList((prev) => prev.filter((row) => row.id !== lead.id));
          setActiveList((prev) => {
            const exists = prev.some((row) => row.id === lead.id);
            return exists
              ? prev.map((row) => (row.id === lead.id ? updatedLead : row))
              : [updatedLead, ...prev];
          });
        }
        toast.success(res.message || "تم تحديث حالة طلب التسعيرة بنجاح.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر تحديث حالة طلب التسعيرة."));
      }
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    startDeleteTransition(async () => {
      try {
        const res = await deleteQuoteLeadAction(target.id);
        if (!res.success) {
          toast.error(res.error || "تعذر حذف طلب التسعيرة.");
          return;
        }
        setActiveList((prev) => prev.filter((row) => row.id !== target.id));
        setArchivedList((prev) => prev.filter((row) => row.id !== target.id));
        setDeleteTarget(null);
        toast.success(res.message || "تم حذف طلب التسعيرة بنجاح.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر حذف طلب التسعيرة."));
      }
    });
  };

  const showActionsColumn = canDeleteAny || canDeleteArchived;

  return (
    <section
      className="card ship-stack ship-stack--md"
      style={{ padding: "var(--space-5)", border: "1px solid var(--color-border)" }}
    >
      <div className="ship-row ship-row--between ship-row--wrap" style={{ gap: "var(--space-3)" }}>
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
              طلبات التسعيرة الواردة ({activeList.length})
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

        <div className="ship-row ship-row--sm ship-row--wrap">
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

          <div className="ship-row ship-row--xs" role="tablist" aria-label="تصفية طلبات التسعيرة">
            <Button
              type="button"
              role="tab"
              aria-selected={view === "active"}
              variant={view === "active" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setView("active")}
            >
              النشطة ({activeList.length})
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={view === "archived"}
              variant={view === "archived" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setView("archived")}
            >
              المؤرشفة ({archivedList.length})
            </Button>
          </div>
        </div>
      </div>

      {displayedList.length === 0 ? (
        <div
          className="ship-box"
          style={{ textAlign: "center", color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" }}
        >
          {view === "archived"
            ? "لا توجد طلبات تسعيرة مؤرشفة."
            : "لا توجد طلبات تسعيرة نشطة حاليًا."}
        </div>
      ) : (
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
                {showActionsColumn && <th>إجراءات</th>}
              </tr>
            </thead>
            <tbody>
              {displayedList.map((lead) => (
                <tr key={lead.id}>
                  <td>
                    <span
                      dir="ltr"
                      className="ship-ltr"
                      style={{ fontFamily: "monospace", fontWeight: 700 }}
                    >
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
                    <div
                      style={{
                        fontSize: "var(--font-size-xs)",
                        color: "var(--color-text-secondary)",
                        marginTop: "4px",
                      }}
                    >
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
                  <td
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-secondary)",
                    }}
                  >
                    {formatDateAr(lead.created_at)}
                  </td>
                  <td>
                    {canUpdateStatus ? (
                      <select
                        aria-label={`حالة طلب التسعيرة ${lead.reference_code}`}
                        className="ship-select"
                        style={{ width: "auto", minWidth: "145px" }}
                        value={lead.status}
                        disabled={isPending || isDeleting}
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
                  {showActionsColumn && (
                    <td>
                      {canDeleteLead(lead) ? (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={isPending || isDeleting}
                          onClick={() => setDeleteTarget(lead)}
                        >
                          حذف
                        </Button>
                      ) : null}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="حذف طلب التسعيرة"
        description={
          deleteTarget
            ? `هل أنت متأكد من حذف طلب التسعيرة «${deleteTarget.reference_code}» وإشعاره المرتبط نهائيًا؟`
            : ""
        }
        confirmText="تأكيد الحذف"
        cancelText="إلغاء"
        variant="danger"
        isLoading={isDeleting}
      />
    </section>
  );
}
