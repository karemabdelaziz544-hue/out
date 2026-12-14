"use client";

import Link from "next/link";
import { DynamicIcon } from "@/components/ui/icon";
import {
  WHATSAPP_ACCOUNT_STATUS_LABELS,
  WHATSAPP_DRAFT_STATUS_LABELS,
  type WhatsAppDraftAccountStatus,
  type WhatsAppDraftStatus,
  type WhatsAppIntakeQueueItem,
} from "@/lib/whatsapp/types";

interface IntakeQueueTableProps {
  items: WhatsAppIntakeQueueItem[];
  counts: Record<string, number>;
  activeStatus: string;
}

const FILTER_TABS: Array<{ key: string; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "ready_for_review", label: "جاهز للمراجعة" },
  { key: "collecting", label: "جاري الاستقبال" },
  { key: "converted", label: "تم التحويل" },
  { key: "rejected", label: "مرفوض" },
];

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getAccountBadgeClass(status: WhatsAppDraftAccountStatus): string {
  switch (status) {
    case "created":
      return "ship-badge ship-badge--dark";
    case "linked_existing":
      return "ship-badge ship-badge--outline";
    case "failed":
      return "ship-badge ship-badge--accent";
    default:
      return "ship-badge";
  }
}

function getDraftStatusBadgeClass(status: WhatsAppDraftStatus): string {
  switch (status) {
    case "ready_for_review":
      return "ship-badge ship-badge--accent";
    case "converted":
      return "ship-badge ship-badge--dark";
    case "rejected":
      return "ship-badge ship-badge--outline";
    default:
      return "ship-badge";
  }
}

export function IntakeQueueTable({
  items,
  counts,
  activeStatus,
}: IntakeQueueTableProps) {
  return (
    <div className="ship-stack ship-stack--md" dir="rtl">
      {/* Page Header */}
      <div className="ship-card ship-row ship-row--between ship-row--wrap">
        <div className="ship-stack ship-stack--xs">
          <div className="ship-row ship-row--sm">
            <DynamicIcon name="Phone" size={20} />
            <h1 className="ship-section-title">طلبات الاستقبال عبر واتساب</h1>
          </div>
          <p className="ship-section-subtitle">
            مراجعة طلبات الشحن الواردة من العملاء عبر واتساب، التحقق من حالة الحساب والمستندات، وتحويلها إلى مسودات شحنات.
          </p>
        </div>

        <span className="ship-badge ship-badge--dark">
          إجمالي الطلبات: {counts.all ?? items.length}
        </span>
      </div>

      {/* Status Filter Tabs */}
      <div className="ship-row ship-row--sm ship-row--wrap" role="tablist" aria-label="تصفية حسب الحالة">
        {FILTER_TABS.map((tab) => {
          const isActive = activeStatus === tab.key;
          const count = counts[tab.key] ?? 0;
          const href = tab.key === "all" ? "/intake" : `/intake?status=${tab.key}`;
          return (
            <Link
              key={tab.key}
              href={href}
              className={`btn btn--sm ${isActive ? "btn--primary" : "btn--secondary"}`}
            >
              <span>{tab.label}</span>
              <span className="ship-ltr">({count})</span>
            </Link>
          );
        })}
      </div>

      {/* Queue Table */}
      <div className="ship-card" style={{ padding: 0, overflow: "hidden" }}>
        {items.length === 0 ? (
          <div className="ship-stack ship-stack--sm" style={{ padding: "var(--space-8)", alignItems: "center", textAlign: "center" }}>
            <DynamicIcon name="Phone" size={28} />
            <p className="ship-section-title">لا توجد طلبات واردة في هذه الفئة</p>
            <p className="ship-muted">
              ستظهر هنا طلبات العملاء الواردة عبر واتساب فور بدء المحادثة أو استكمال البيانات.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="ship-table" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th>تاريخ الطلب</th>
                  <th>رقم واتساب والاسم</th>
                  <th>المورد</th>
                  <th>المنشأ</th>
                  <th>ميناء الوصول</th>
                  <th>الملفات</th>
                  <th>حالة الحساب</th>
                  <th>الحالة</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const phoneDisplay =
                    item.contact?.phone_e164 ||
                    (item.contact?.wa_id
                      ? `+${item.contact.wa_id}`
                      : item.contact?.wa_user_id || "—");
                  return (
                    <tr key={item.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {formatDate(item.created_at)}
                      </td>
                      <td>
                        <div className="ship-stack ship-stack--xs">
                          <strong className="ship-ltr" dir="ltr">
                            {phoneDisplay}
                          </strong>
                          <span className="ship-muted">
                            {item.contact?.profile_name || "بدون اسم"}
                          </span>
                        </div>
                      </td>
                      <td>{item.supplier_name || "—"}</td>
                      <td>{item.country_of_origin || "—"}</td>
                      <td>{item.port_of_arrival || "—"}</td>
                      <td>
                        <span className="ship-badge ship-badge--outline">
                          <DynamicIcon name="FileText" size={12} />
                          <span>{item.documents_count}</span>
                        </span>
                      </td>
                      <td>
                        <div className="ship-stack ship-stack--xs">
                          <span className={getAccountBadgeClass(item.account_status)}>
                            {WHATSAPP_ACCOUNT_STATUS_LABELS[item.account_status]}
                          </span>
                          {item.account_status === "failed" && item.account_error && (
                            <span
                              className="ship-muted"
                              style={{
                                color: "var(--color-danger, #b91c1c)",
                                fontSize: "var(--font-size-xs)",
                                maxWidth: "240px",
                              }}
                            >
                              {item.account_error}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={getDraftStatusBadgeClass(item.status)}>
                          {WHATSAPP_DRAFT_STATUS_LABELS[item.status]}
                        </span>
                      </td>
                      <td>
                        <Link
                          href={`/intake/${item.id}`}
                          className="btn btn--secondary btn--sm"
                        >
                          <span>مراجعة</span>
                          <DynamicIcon name="ChevronLeft" size={14} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
