"use client";

/**
 * Customer Shipments List Component
 *
 * Displays all shipments and clearance requests for the authenticated customer's company.
 * Shows status badges, reference number, goods description, supplier, country of origin,
 * and direct links to view or complete drafts.
 */

import React, { useState } from "react";
import Link from "next/link";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, TableSkeleton } from "@/components/ui";
import { formatDateAr } from "@/lib/utils";
import { ShipmentStatusBadge } from "./shipment-status-badge";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import {
  CUSTOMER_ACTION_REQUIRED_STATUSES,
  getCustomerShipmentBucket,
  summarizeCustomerShipments,
} from "@/lib/shipments/customer-summary";
import type { Shipment } from "@/types";

interface MyShipmentsListProps {
  shipments: Shipment[];
  hasCompany: boolean;
  isLoading?: boolean;
}

type TabFilter =
  | "all"
  | "action_required"
  | "in_progress"
  | "ready_for_external"
  | "delivered"
  | "draft";

export function MyShipmentsList({
  shipments,
  hasCompany,
  isLoading = false,
}: MyShipmentsListProps) {
  const [activeTab, setActiveTab] = useState<TabFilter>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const visibleShipments = shipments.filter((s) => s.status !== "cancelled");
  const summary = summarizeCustomerShipments(visibleShipments);

  const filteredShipments = visibleShipments.filter((s) => {
    // Tab filter (matches /dashboard buckets 1-to-1)
    if (
      activeTab === "action_required" &&
      !(CUSTOMER_ACTION_REQUIRED_STATUSES as readonly string[]).includes(s.status)
    ) {
      return false;
    }
    if (
      (activeTab === "in_progress" ||
        activeTab === "ready_for_external" ||
        activeTab === "delivered" ||
        activeTab === "draft") &&
      getCustomerShipmentBucket(s.status) !== activeTab
    ) {
      return false;
    }

    // Specific status dropdown filter
    if (statusFilter !== "all" && s.status !== statusFilter) {
      return false;
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchRef = s.reference_number?.toLowerCase().includes(q);
      const matchDesc = s.goods_description?.toLowerCase().includes(q);
      const matchSupplier = s.supplier_name?.toLowerCase().includes(q);
      return Boolean(matchRef || matchDesc || matchSupplier);
    }
    return true;
  });
  if (isLoading) {
    return <TableSkeleton rows={5} />;
  }

  return (
    <div className="ship-list-page">
      {/* Page Header Toolbar */}
      <div className="ship-list-header">
        <div className="ship-list-header__brand">
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="Package" size={22} />
          </div>
          <div>
            <h1 className="ship-list-header__title">
              شحناتي
            </h1>
            <p className="ship-list-header__subtitle">
              متابعة طلبات التخليص الجمركي والشحنات الخاصة بشركتك
            </p>
          </div>
        </div>

        <div className="ship-list-header__actions">
          <Link href="/shipments/new" className="btn btn--primary btn--md">
            <DynamicIcon name="PlusCircle" size={16} />
            <span>إنشاء طلب تخليص شحنة</span>
          </Link>
        </div>
      </div>

      {/* Warning Banner if Customer has no Company */}
      {!hasCompany && (
        <div className="ship-box ship-box--warning ship-row--between ship-row--wrap">
          <div className="ship-row--tight">
            <DynamicIcon name="AlertCircle" size={18} />
            <span className="text-sm text-neutral-950">
              يرجى استكمال بيانات الشركة أولًا حتى تتمكن من إنشاء طلب تخليص شحنة.
            </span>
          </div>
          <Link href="/company" className="btn btn--primary btn--sm">
            استكمال بيانات الشركة
          </Link>
        </div>
      )}

      {/* Quick Filter Tabs & Search Bar */}
      {shipments.length > 0 && (
        <div className="ship-stack--sm">
          {/* Quick Filter Tabs */}
          <div className="ship-tabs" role="tablist">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={activeTab === "all"}
              className={activeTab === "all" ? "btn--active" : undefined}
              onClick={() => {
                setActiveTab("all");
                setStatusFilter("all");
              }}
            >
              <span>كل الشحنات</span>
              <span className={`ship-badge ${activeTab === "all" ? "ship-badge--accent" : "ship-badge--neutral"}`}>
                {summary.total}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={activeTab === "in_progress"}
              className={activeTab === "in_progress" ? "btn--active" : undefined}
              onClick={() => {
                setActiveTab("in_progress");
                setStatusFilter("all");
              }}
            >
              <DynamicIcon name="Clock" size={15} />
              <span>قيد التنفيذ</span>
              <span className={`ship-badge ${activeTab === "in_progress" ? "ship-badge--accent" : "ship-badge--neutral"}`}>
                {summary.inProgress}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={activeTab === "ready_for_external"}
              className={activeTab === "ready_for_external" ? "btn--active" : undefined}
              onClick={() => {
                setActiveTab("ready_for_external");
                setStatusFilter("all");
              }}
            >
              <DynamicIcon name="Navigation" size={15} />
              <span>جاهزة للمرحلة الخارجية</span>
              <span className={`ship-badge ${activeTab === "ready_for_external" ? "ship-badge--accent" : "ship-badge--neutral"}`}>
                {summary.readyForExternal}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={activeTab === "delivered"}
              className={activeTab === "delivered" ? "btn--active" : undefined}
              onClick={() => {
                setActiveTab("delivered");
                setStatusFilter("all");
              }}
            >
              <DynamicIcon name="CheckCircle" size={15} />
              <span>تم التسليم</span>
              <span className={`ship-badge ${activeTab === "delivered" ? "ship-badge--accent" : "ship-badge--neutral"}`}>
                {summary.delivered}
              </span>
            </Button>

            {summary.draft > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                role="tab"
                aria-selected={activeTab === "draft"}
                className={activeTab === "draft" ? "btn--active" : undefined}
                onClick={() => {
                  setActiveTab("draft");
                  setStatusFilter("all");
                }}
              >
                <DynamicIcon name="FileText" size={15} />
                <span>المسودات</span>
                <span className={`ship-badge ${activeTab === "draft" ? "ship-badge--accent" : "ship-badge--neutral"}`}>
                  {summary.draft}
                </span>
              </Button>
            )}

            {summary.actionRequired > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                role="tab"
                aria-selected={activeTab === "action_required"}
                className={activeTab === "action_required" ? "btn--active" : undefined}
                onClick={() => {
                  setActiveTab("action_required");
                  setStatusFilter("all");
                }}
              >
                <DynamicIcon name="AlertCircle" size={15} />
                <span>تتطلب إجراء منك</span>
                <span className={`ship-badge ${activeTab === "action_required" ? "ship-badge--accent" : "ship-badge--warning"}`}>
                  {summary.actionRequired}
                </span>
              </Button>
            )}
          </div>

          {/* Search & Status Filter Bar */}
          <div className="ship-toolbar">
            <div className="ship-search-wrap">
              <div className="customers-search-box">
                <span className="customers-search-box__icon" aria-hidden="true">
                  <DynamicIcon name="Search" size={16} />
                </span>
                <input
                  type="text"
                  placeholder="ابحث برقم الشحنة، المورد، أو وصف البضاعة..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ship-input"
                  aria-label="بحث في شحناتي"
                />
              </div>
            </div>

            <div className="ship-toolbar__filter">
              <label htmlFor="customer-shipment-status-filter" className="ship-toolbar__filter-label">
                تصفية تفصيلية:
              </label>
              <select
                id="customer-shipment-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="ship-select"
              >
                <option value="all">كل الحالات</option>
                <option value="awaiting_pricing">بانتظار التسعير</option>
                <option value="price_proposed">تم تقديم عرض السعر</option>
                <option value="negotiation">قيد التفاوض</option>
                <option value="price_agreed">السعر النهائي محدد</option>
                <option value="awaiting_invoice_review">بانتظار مراجعة الفاتورة</option>
                <option value="invoice_revision_required">مطلوب تعديل الفاتورة</option>
                <option value="invoice_approved">تم اعتماد الفاتورة</option>
                <option value="acid_processing">جاري معالجة ACID</option>
                <option value="acid_issued">تم إصدار ACID</option>
                <option value="awaiting_shipment_documents">بانتظار مستندات الشحنة</option>
                <option value="documents_completed">مستندات الشحنة مكتملة</option>
                <option value="ready_for_external_stage">جاهزة للمرحلة الخارجية</option>
                <option value="customs_in_progress">جاري التخليص الجمركي</option>
                <option value="customs_cleared">تم الإفراج الجمركي</option>
                <option value="delivered">تم التسليم</option>
                <option value="submitted">تم الإرسال</option>
                <option value="draft">مسودة</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Shipments Display */}
      {shipments.length === 0 ? (
        <div
          className="card"
          style={{
            padding: "3.5rem 1.5rem",
            textAlign: "center",
            border: "1px solid var(--color-border)",
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "50%",
              backgroundColor: "var(--color-surface-subtle)",
              color: "var(--color-text-muted)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1.25rem",
            }}
          >
            <DynamicIcon name="Package" size={28} />
          </div>
          <h2
            style={{
              fontSize: "var(--font-size-lg)",
              fontWeight: "var(--font-weight-semibold)",
              color: "var(--color-text-primary)",
              marginBottom: "0.5rem",
            }}
          >
            لا توجد شحنات مسجلة حاليًا
          </h2>
          <p
            style={{
              fontSize: "var(--font-size-sm)",
              color: "var(--color-text-secondary)",
              marginBottom: "1.5rem",
            }}
          >
            ابدأ الآن بإنشاء أول طلب تخليص شحنة لشركتك لتقديم عرض السعر ومتابعة إجراءات التخليص.
          </p>
          <Link
            href="/shipments/new"
            className="btn btn--primary"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              textDecoration: "none",
            }}
          >
            <DynamicIcon name="PlusCircle" size={18} />
            <span>إنشاء طلب تخليص شحنة</span>
          </Link>
        </div>
      ) : filteredShipments.length === 0 ? (
        <div
          className="card"
          style={{
            padding: "3rem 1.5rem",
            textAlign: "center",
            border: "1px solid var(--color-border)",
          }}
        >
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              backgroundColor: "var(--color-surface-subtle)",
              color: "var(--color-text-muted)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1rem",
            }}
          >
            <DynamicIcon name="Package" size={24} />
          </div>
          <h2 style={{ fontSize: "var(--font-size-base)", fontWeight: "var(--font-weight-semibold)", margin: 0 }}>
            لا توجد شحنات مطابقة
          </h2>
          <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", margin: "0.375rem 0 1rem" }}>
            جرّب تغيير عبارة البحث أو تبويب التصفية لرؤية شحنات أخرى.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setActiveTab("all");
              setStatusFilter("all");
              setSearchQuery("");
            }}
          >
            إعادة تعيين الفلاتر
          </Button>
        </div>
      ) : (
        <>
          {/* Desktop Table View + Mobile Cards View */}
          <div
            className="card"
            style={{
              overflow: "hidden",
              border: "1px solid var(--color-border)",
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
                    <th style={{ width: "17%", color: "var(--color-text-secondary)" }}>
                      الرقم المرجعي
                    </th>
                    <th style={{ width: "17%", color: "var(--color-text-secondary)" }}>
                      وصف البضاعة
                    </th>
                    <th style={{ width: "14%", color: "var(--color-text-secondary)" }}>
                      المورد
                    </th>
                    <th style={{ width: "9%", color: "var(--color-text-secondary)" }}>
                      بلد المنشأ
                    </th>
                    <th style={{ width: "21%", color: "var(--color-text-secondary)" }}>
                      الحالة والتسعير
                    </th>
                    <th style={{ width: "10%", color: "var(--color-text-secondary)" }}>
                      تاريخ الإنشاء
                    </th>
                    <th style={{ width: "12%", color: "var(--color-text-secondary)", textAlign: "center" }}>
                      الإجراءات
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredShipments.map((shipment) => (
                    <tr
                      key={shipment.id}
                      style={{
                        borderBottom: "1px solid var(--color-border)",
                        transition: "background-color 0.15s ease",
                      }}
                    >
                      <td>
                        <span
                          dir="ltr"
                          className="table-cell-truncate ship-ltr"
                          title={shipment.reference_number || ""}
                          style={{
                            fontWeight: "var(--font-weight-semibold)",
                            color: "var(--color-text-primary)",
                            fontSize: "12px",
                          }}
                        >
                          {shipment.reference_number}
                        </span>
                      </td>
                      <td>
                        <span
                          className="table-cell-truncate"
                          title={shipment.goods_description || ""}
                          style={{
                            fontWeight: "var(--font-weight-medium)",
                            color: "var(--color-text-primary)",
                            fontSize: "var(--font-size-xs)",
                          }}
                        >
                          {shipment.goods_description || "—"}
                        </span>
                      </td>
                      <td style={{ color: "var(--color-text-secondary)", fontSize: "var(--font-size-xs)" }}>
                        <span className="table-cell-truncate" title={shipment.supplier_name || ""}>
                          {shipment.supplier_name || "—"}
                        </span>
                      </td>
                      <td style={{ color: "var(--color-text-secondary)", fontSize: "var(--font-size-xs)" }}>
                        <span className="table-cell-truncate" title={shipment.country_of_origin || ""}>
                          {shipment.country_of_origin || "—"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", alignItems: "flex-start", minWidth: 0 }}>
                          <ShipmentStatusBadge status={shipment.status} />
                          {["awaiting_invoice_review", "invoice_revision_required", "invoice_approved"].includes(shipment.status) && (
                            <span
                              className="table-cell-truncate"
                              style={{
                                fontSize: "11px",
                                color: "var(--color-success)",
                                fontWeight: "var(--font-weight-semibold)",
                                maxWidth: "100%",
                              }}
                            >
                              <span>السعر: </span>
                              <strong>
                                {shipment.pricing?.final_price !== null && shipment.pricing?.final_price !== undefined
                                  ? `${shipment.pricing.final_price.toLocaleString("ar-EG")} ج.م`
                                  : shipment.pricing?.estimated_min_price === shipment.pricing?.estimated_max_price && shipment.pricing?.estimated_min_price !== undefined
                                  ? `${shipment.pricing.estimated_min_price.toLocaleString("ar-EG")} ج.م`
                                  : shipment.pricing
                                  ? `${shipment.pricing.estimated_min_price.toLocaleString("ar-EG")} – ${shipment.pricing.estimated_max_price.toLocaleString("ar-EG")} ج.م`
                                  : "معتمد"}
                              </strong>
                            </span>
                          )}
                          {shipment.status === "price_proposed" && shipment.pricing && (
                            <span
                              className="table-cell-truncate"
                              style={{
                                fontSize: "11px",
                                color: "var(--color-info)",
                                fontWeight: "var(--font-weight-medium)",
                                maxWidth: "100%",
                              }}
                            >
                              العرض: {shipment.pricing.estimated_min_price.toLocaleString("ar-EG")} – {shipment.pricing.estimated_max_price.toLocaleString("ar-EG")} ج.م
                            </span>
                          )}
                          {shipment.status === "price_agreed" && shipment.pricing?.final_price !== null && shipment.pricing?.final_price !== undefined && (
                            <span
                              className="table-cell-truncate"
                              style={{
                                fontSize: "11px",
                                color: "var(--color-text-primary)",
                                fontWeight: "var(--font-weight-semibold)",
                                maxWidth: "100%",
                              }}
                            >
                              النهائي: {shipment.pricing.final_price.toLocaleString("ar-EG")} ج.م
                            </span>
                          )}
                          {shipment.acid?.acid_number && (() => {
                            const acidValid = isValidAcidNumber(shipment.acid.acid_number);
                            return (
                              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.25rem", maxWidth: "100%" }}>
                                <span
                                  dir="ltr"
                                  className="table-cell-truncate ship-ltr"
                                  title={`ACID: ${shipment.acid.acid_number}`}
                                  style={{
                                    fontSize: "10px",
                                    color: acidValid ? "var(--color-success)" : "var(--color-danger)",
                                    backgroundColor: acidValid ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                                    border: acidValid ? "none" : "1px solid var(--color-danger-border)",
                                    padding: "0.1rem 0.35rem",
                                    borderRadius: "4px",
                                    fontWeight: "600",
                                    maxWidth: "100%",
                                  }}
                                >
                                  ACID: {shipment.acid.acid_number}
                                </span>
                                {!acidValid && (
                                  <span
                                    style={{
                                      fontSize: "10px",
                                      fontWeight: 700,
                                      color: "var(--color-text-inverse)",
                                      backgroundColor: "var(--color-danger)",
                                      padding: "0.1rem 0.4rem",
                                      borderRadius: "4px",
                                    }}
                                  >
                                    رقم غير صالح
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </td>
                      <td style={{ color: "var(--color-text-muted)", fontSize: "11px" }}>
                        <span className="table-cell-truncate" title={formatDateAr(shipment.created_at)}>
                          {formatDateAr(shipment.created_at)}
                        </span>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {shipment.status === "draft" ? (
                          <div className="ship-row--tight justify-center">
                            <Link
                              href={`/shipments/new?draftId=${shipment.id}`}
                              className="btn btn--secondary btn--sm"
                            >
                              إكمال المسودة
                            </Link>
                            <Link
                              href={`/my-shipments/${shipment.id}`}
                              className="btn btn--ghost btn--sm"
                            >
                              عرض
                            </Link>
                          </div>
                        ) : (
                          <Link
                            href={`/my-shipments/${shipment.id}`}
                            className="btn btn--secondary btn--sm"
                          >
                            <DynamicIcon name="Eye" size={14} />
                            <span>التفاصيل</span>
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View */}
            <div className="responsive-table-mobile" aria-label="قائمة شحناتي للجوال">
              {filteredShipments.map((shipment) => (
                <div key={shipment.id} className="mobile-record-card">
                  <div className="mobile-record-card__header">
                    <span dir="ltr" className="ship-ltr" style={{ fontWeight: 700, fontSize: "var(--font-size-sm)", color: "var(--color-text-primary)" }}>
                      {shipment.reference_number}
                    </span>
                    <ShipmentStatusBadge status={shipment.status} />
                  </div>

                  <div className="mobile-record-card__meta">
                    <div style={{ gridColumn: "1 / -1" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>البضاعة: </span>
                      <strong>{shipment.goods_description || "—"}</strong>
                    </div>
                    <div>
                      <span style={{ color: "var(--color-text-muted)" }}>المورد: </span>
                      <span>{shipment.supplier_name || "—"}</span>
                    </div>
                    <div>
                      <span style={{ color: "var(--color-text-muted)" }}>المنشأ: </span>
                      <span>{shipment.country_of_origin || "—"}</span>
                    </div>
                    <div>
                      <span style={{ color: "var(--color-text-muted)" }}>التاريخ: </span>
                      <span>{formatDateAr(shipment.created_at)}</span>
                    </div>
                    {shipment.acid?.acid_number && (
                      <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                        <span
                          dir="ltr"
                          className="ship-ltr"
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            color: isValidAcidNumber(shipment.acid.acid_number) ? "var(--color-success)" : "var(--color-danger)",
                          }}
                        >
                          ACID: {shipment.acid.acid_number}
                        </span>
                        {!isValidAcidNumber(shipment.acid.acid_number) && (
                          <span className="ship-badge ship-badge--danger">رقم غير صالح</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mobile-record-card__actions">
                    {shipment.status === "draft" ? (
                      <div className="ship-row--tight">
                        <Link href={`/shipments/new?draftId=${shipment.id}`} className="btn btn--secondary btn--sm">
                          إكمال المسودة
                        </Link>
                        <Link href={`/my-shipments/${shipment.id}`} className="btn btn--ghost btn--sm">
                          عرض
                        </Link>
                      </div>
                    ) : (
                      <Link href={`/my-shipments/${shipment.id}`} className="btn btn--secondary btn--sm">
                        <DynamicIcon name="Eye" size={14} />
                        <span>عرض الشحنة</span>
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
