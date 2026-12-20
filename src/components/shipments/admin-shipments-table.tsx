"use client";

/**
 * Admin Shipments Table Component
 *
 * Provides central view of all shipments / clearance requests for staff and admins.
 * Features search, status filters, company and customer information, and quick links to details.
 */

import React, { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, TableSkeleton } from "@/components/ui";
import { formatDateAr } from "@/lib/utils";
import { ShipmentStatusBadge } from "./shipment-status-badge";
import { isValidAcidNumber } from "@/lib/shipments/acid-validation";
import type {
  AdminShipmentItem,
  ShipmentSortField,
  SortDirection,
  UserRole,
} from "@/types";

interface AdminShipmentsTableProps {
  shipments: AdminShipmentItem[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  currentQuery?: string;
  currentStatus?: string;
  currentSort?: ShipmentSortField;
  currentDir?: SortDirection;
  currentUserRole?: UserRole;
  showHeader?: boolean;
  isLoading?: boolean;
}

export function AdminShipmentsTable({
  shipments,
  totalCount,
  currentPage,
  totalPages,
  currentQuery = "",
  currentStatus = "all",
  currentSort = "date",
  currentDir = "desc",
  currentUserRole = "admin",
  showHeader = false,
  isLoading = false,
}: AdminShipmentsTableProps) {
  const canViewPricing =
    currentUserRole === "admin" || currentUserRole === "manager";
  const isFieldRole =
    currentUserRole === "scout" || currentUserRole === "inspector";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isNavigating, startTransition] = useTransition();

  const [prevQuery, setPrevQuery] = useState(currentQuery);
  const [searchTerm, setSearchTerm] = useState(currentQuery);
  const [dismissedDeletedRef, setDismissedDeletedRef] = useState<string | null>(null);

  const deletedRefParam = searchParams.get("deleted");
  const activeDeletedRef =
    deletedRefParam && deletedRefParam !== dismissedDeletedRef ? deletedRefParam : null;

  const handleDismissDeletedBanner = () => {
    setDismissedDeletedRef(deletedRefParam);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("deleted");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  if (prevQuery !== currentQuery) {
    setPrevQuery(currentQuery);
    setSearchTerm(currentQuery);
  }

  const isSyncingResults = searchTerm.trim() !== currentQuery.trim() || isNavigating;

  // Debounced search
  useEffect(() => {
    const handler = setTimeout(() => {
      const trimmed = searchTerm.trim();
      const serverQ = currentQuery.trim();

      if (trimmed !== serverQ) {
        const params = new URLSearchParams(searchParams.toString());
        if (trimmed) {
          params.set("q", trimmed);
        } else {
          params.delete("q");
        }
        params.delete("page");

        startTransition(() => {
          router.replace(`${pathname}?${params.toString()}`);
        });
      }
    }, 350);

    return () => clearTimeout(handler);
  }, [searchTerm, currentQuery, pathname, router, searchParams]);

  const handleSortChange = (field: ShipmentSortField) => {
    const nextDir: SortDirection =
      currentSort === field
        ? currentDir === "asc"
          ? "desc"
          : "asc"
        : field === "date"
          ? "desc"
          : "asc";

    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", field);
    params.set("dir", nextDir);
    params.delete("page");

    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`);
    });
  };

  const renderSortableHeader = (
    field: ShipmentSortField,
    label: string,
    width: string,
  ) => {
    const isActive = currentSort === field;
    const ariaSort = isActive
      ? currentDir === "asc"
        ? "ascending"
        : "descending"
      : "none";

    return (
      <th
        style={{ width, color: "var(--color-text-secondary)" }}
        aria-sort={ariaSort}
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleSortChange(field)}
          disabled={isNavigating}
          className="px-0"
          style={{
            fontWeight: isActive ? 700 : 600,
            color: isActive
              ? "var(--color-text-primary)"
              : "var(--color-text-secondary)",
          }}
        >
          <span>{label}</span>
          <DynamicIcon
            name={
              isActive
                ? currentDir === "asc"
                  ? "ArrowUp"
                  : "ArrowDown"
                : "ArrowUpDown"
            }
            size={13}
          />
        </Button>
      </th>
    );
  };

  const handleStatusChange = (status: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (status === "all") {
      params.delete("status");
    } else {
      params.set("status", status);
    }
    params.delete("page");

    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`);
    });
  };

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(newPage));
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`);
    });
  };

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  return (
    <div className="ship-list-page">
      {activeDeletedRef && (
        <div
          className="ship-alert ship-alert--success ship-row ship-row--between ship-row--wrap"
          role="status"
          aria-live="polite"
        >
          <div className="ship-row ship-row--sm">
            <DynamicIcon name="CheckCircle" size={16} />
            <span>
              تم حذف الشحنة{" "}
              <strong dir="ltr" className="ship-ltr">
                {activeDeletedRef}
              </strong>{" "}
              نهائيًا من السجلات بنجاح.
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleDismissDeletedBanner}
            aria-label="إغلاق إشعار الحذف"
          >
            <DynamicIcon name="X" size={14} />
          </Button>
        </div>
      )}

      {showHeader && (
        <div className="ship-list-header">
          <div className="ship-list-header__brand">
            <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
              <DynamicIcon name="Package" size={22} />
            </div>
            <div>
              <h1 className="ship-list-header__title">
                إدارة الشحنات
              </h1>
              <p className="ship-list-header__subtitle">
                متابعة جميع طلبات التخليص الجمركي والشحنات الواردة من العملاء
              </p>
            </div>
          </div>

          <div className="ship-list-header__actions">
            <span
              className="ship-badge ship-badge--pill ship-badge--neutral"
              aria-live="polite"
            >
              {isSyncingResults
                ? "جاري تحديث النتائج..."
                : `إجمالي الطلبات: ${totalCount}`}
            </span>
          </div>
        </div>
      )}

      {/* Header & Controls Toolbar */}
      <div className="ship-toolbar">
        {/* Search Input */}
        <div className="ship-search-wrap">
          <div className="customers-search-box">
            <span className="customers-search-box__icon" aria-hidden="true">
              <DynamicIcon name="Search" size={16} />
            </span>
            <input
              type="text"
              placeholder="بحث بالرقم المرجعي، الشركة، العميل، البريد الإلكتروني، أو البضاعة..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="ship-input"
              aria-label="بحث في الشحنات"
            />
          </div>
        </div>

        {/* Status Filter */}
        <div className="ship-toolbar__filter">
          <label htmlFor="admin-shipment-status-filter" className="ship-toolbar__filter-label">
            الحالة:
          </label>
          <select
            id="admin-shipment-status-filter"
            value={currentStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="ship-select"
          >
            <option value="all">
              {isSyncingResults ? "الكل (جاري التحديث...)" : `الكل (${totalCount})`}
            </option>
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
            <option value="cancelled">ملغاة</option>
          </select>
        </div>
      </div>

      {/* Table Card */}
      {shipments.length === 0 ? (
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
          <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", margin: "0.375rem 0 0" }}>
            جرّب تغيير عبارة البحث أو فلتر الحالة لرؤية المزيد من النتائج.
          </p>
        </div>
      ) : (
        <div
          className="card"
          style={{
            overflow: "hidden",
            border: "1px solid var(--color-border)",
            padding: 0,
            opacity: isSyncingResults ? 0.65 : 1,
            transition: "opacity 0.15s ease",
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
                  {renderSortableHeader("reference", "الرقم المرجعي", "15%")}
                  {renderSortableHeader("company", "الشركة", "15%")}
                  {renderSortableHeader("customer", "العميل", "15%")}
                  <th style={{ width: "15%", color: "var(--color-text-secondary)" }}>
                    وصف البضاعة
                  </th>
                  {renderSortableHeader("status", "الحالة والتسعير", "18%")}
                  {renderSortableHeader("date", "تاريخ الإنشاء", "10%")}
                  <th style={{ width: "12%", color: "var(--color-text-secondary)", textAlign: "center" }}>
                    الإجراءات
                  </th>
                </tr>
              </thead>
              <tbody>
                {shipments.map((shipment) => (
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
                      <strong
                        className="table-cell-truncate"
                        title={shipment.company_name || ""}
                        style={{ color: "var(--color-text-primary)" }}
                      >
                        {shipment.company_name}
                      </strong>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <span
                          className="table-cell-truncate"
                          title={shipment.customer_name || ""}
                          style={{ fontSize: "var(--font-size-xs)", fontWeight: "var(--font-weight-medium)", color: "var(--color-text-primary)" }}
                        >
                          {shipment.customer_name || "—"}
                        </span>
                        {!isFieldRole && (
                          <span
                            className="table-cell-truncate"
                            title={shipment.customer_email || ""}
                            style={{ fontSize: "11px", color: "var(--color-text-muted)" }}
                            dir="ltr"
                          >
                            {shipment.customer_email || "—"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        className="table-cell-truncate"
                        title={shipment.goods_description || ""}
                        style={{
                          fontSize: "var(--font-size-xs)",
                          color: "var(--color-text-primary)",
                        }}
                      >
                        {shipment.goods_description || "—"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", alignItems: "flex-start", minWidth: 0 }}>
                        <ShipmentStatusBadge status={shipment.status} />
                        {canViewPricing && ["awaiting_invoice_review", "invoice_revision_required", "invoice_approved"].includes(shipment.status) && (
                          <span
                            className="table-cell-truncate"
                            style={{
                              fontSize: "11px",
                              color: "var(--color-success)",
                              fontWeight: "var(--font-weight-semibold)",
                              maxWidth: "100%",
                            }}
                          >
                            السعر:{" "}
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
                        {canViewPricing && shipment.status === "price_proposed" && shipment.pricing && (
                          <span
                            className="table-cell-truncate"
                            style={{
                              fontSize: "11px",
                              color: "var(--color-info)",
                              fontWeight: "var(--font-weight-medium)",
                              maxWidth: "100%",
                            }}
                          >
                            التقدير: {shipment.pricing.estimated_min_price.toLocaleString("ar-EG")} – {shipment.pricing.estimated_max_price.toLocaleString("ar-EG")} ج.م
                          </span>
                        )}
                        {canViewPricing && shipment.status === "price_agreed" && shipment.pricing?.final_price !== null && shipment.pricing?.final_price !== undefined && (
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
                                <Link
                                  href={`/shipments/${shipment.id}?stage=03`}
                                  style={{
                                    fontSize: "10px",
                                    fontWeight: 700,
                                    color: "var(--color-text-inverse)",
                                    backgroundColor: "var(--color-danger)",
                                    padding: "0.1rem 0.4rem",
                                    borderRadius: "4px",
                                    textDecoration: "none",
                                    whiteSpace: "nowrap",
                                  }}
                                  title="رقم ACID يجب أن يتكون من 19 رقمًا — انقر للتصحيح"
                                >
                                  رقم غير صالح • تصحيح
                                </Link>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </td>
                    <td style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
                      <span className="table-cell-truncate" title={formatDateAr(shipment.created_at)}>
                        {formatDateAr(shipment.created_at)}
                      </span>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <Link
                        href={`/shipments/${shipment.id}`}
                        className="btn btn--secondary btn--sm"
                      >
                        <DynamicIcon name="Eye" size={14} />
                        <span>التفاصيل</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards View */}
          <div className="responsive-table-mobile" aria-label="قائمة الشحنات للجوال">
            {shipments.map((shipment) => (
              <div key={shipment.id} className="mobile-record-card">
                <div className="mobile-record-card__header">
                  <span
                    dir="ltr"
                    style={{
                      fontFamily: "var(--font-family-mono)",
                      fontWeight: 700,
                      fontSize: "var(--font-size-sm)",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    {shipment.reference_number}
                  </span>
                  <ShipmentStatusBadge status={shipment.status} />
                </div>

                <div className="mobile-record-card__meta">
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>الشركة: </span>
                    <strong>{shipment.company_name}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>العميل: </span>
                    <span>{shipment.customer_name || "—"}</span>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <span style={{ color: "var(--color-text-muted)" }}>البضاعة: </span>
                    <span>{shipment.goods_description || "—"}</span>
                  </div>
                  <div>
                    <span style={{ color: "var(--color-text-muted)" }}>التاريخ: </span>
                    <span>{formatDateAr(shipment.created_at)}</span>
                  </div>
                  {shipment.acid?.acid_number && !isValidAcidNumber(shipment.acid.acid_number) && (
                    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                      <span dir="ltr" style={{ fontFamily: "var(--font-family-mono)", color: "var(--color-danger)", fontWeight: 700 }}>
                        ACID: {shipment.acid.acid_number}
                      </span>
                      <Link
                        href={`/shipments/${shipment.id}?stage=03`}
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          color: "var(--color-text-inverse)",
                          backgroundColor: "var(--color-danger)",
                          padding: "0.15rem 0.45rem",
                          borderRadius: "4px",
                          textDecoration: "none",
                        }}
                      >
                        رقم غير صالح • تصحيح
                      </Link>
                    </div>
                  )}
                </div>

                <div className="mobile-record-card__actions">
                  <Link
                    href={`/shipments/${shipment.id}`}
                    className="btn btn--secondary btn--sm"
                  >
                    <DynamicIcon name="Eye" size={14} />
                    <span>عرض التفاصيل</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="ship-row--between p-3 bg-neutral-50 border-t border-neutral-200 text-xs">
              <span className="text-neutral-500">
                صفحة {currentPage} من {totalPages}
              </span>
              <div className="ship-row--tight">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage <= 1 || isNavigating}
                >
                  السابق
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage >= totalPages || isNavigating}
                >
                  التالي
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
