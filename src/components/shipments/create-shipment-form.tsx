"use client";

/**
 * Create Shipment Form Component
 *
 * Allows a customer to create a new clearance request or update an existing draft.
 * Supports:
 *  - Save as Draft ('draft')
 *  - Submit Clearance Request ('awaiting_pricing')
 *  - Uploading Preliminary Invoice using existing Shipment Documents system
 *  - Guard against customers with no linked company
 */

import React, { useState, useTransition, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, ShipmentFormSkeleton } from "@/components/ui";
import { createOrSaveShipmentAction } from "@/lib/shipments/actions";
import { saveDutyEstimateAction } from "@/lib/tariff/actions";
import { DutyEstimateForm, type DraftDutyEstimatePayload } from "@/components/tariff";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
import { validateNewShipmentForm, type NewShipmentField } from "@/lib/validation/forms";
import type { StaffSelectableCompany } from "@/lib/company/queries";
import {
  buildExpiredPapersBlockMessage,
  getCairoTodayIso,
  getExpiredCompanyPapers,
} from "@/lib/company/expiry";
import type { Company, Shipment, DocumentItem } from "@/types";

interface CreateShipmentFormProps {
  company?: Company | null;
  isStaffCreator?: boolean;
  selectableCompanies?: StaffSelectableCompany[];
  todayCairoIso?: string;
  initialDraft?: Shipment | null;
  existingDocuments?: DocumentItem[];
  isLoading?: boolean;
}

export function CreateShipmentForm({
  company = null,
  isStaffCreator = false,
  selectableCompanies = [],
  todayCairoIso,
  initialDraft,
  existingDocuments = [],
  isLoading = false,
}: CreateShipmentFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyAction, setBusyAction] = useState<"draft" | "submit" | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Staff-only selected company state + search filter
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(
    initialDraft?.company_id || "",
  );
  const [companySearch, setCompanySearch] = useState<string>("");
  const normalizedCompanyQuery = companySearch.trim().toLowerCase();
  const filteredSelectableCompanies = normalizedCompanyQuery
    ? selectableCompanies.filter((comp) => {
        if (comp.id === selectedCompanyId) return true;
        return (
          comp.name.toLowerCase().includes(normalizedCompanyQuery) ||
          (comp.customer_name || "").toLowerCase().includes(normalizedCompanyQuery) ||
          (comp.customer_email || "").toLowerCase().includes(normalizedCompanyQuery) ||
          (comp.commercial_registration_number || "")
            .toLowerCase()
            .includes(normalizedCompanyQuery)
        );
      })
    : selectableCompanies;
  const selectedStaffCompany =
    isStaffCreator && selectedCompanyId
      ? selectableCompanies.find((c) => c.id === selectedCompanyId) || null
      : null;
  const activeTodayIso = todayCairoIso || getCairoTodayIso();
  const activeCompanyForExpiry = isStaffCreator ? selectedStaffCompany : company;
  const expiredCompanyPapers = activeCompanyForExpiry
    ? getExpiredCompanyPapers(activeCompanyForExpiry, activeTodayIso)
    : [];
  const hasExpiredCompanyPapers = expiredCompanyPapers.length > 0;
  const expiredCompanyBlockMessage = hasExpiredCompanyPapers
    ? buildExpiredPapersBlockMessage(expiredCompanyPapers, {
        companyName: activeCompanyForExpiry?.name,
        isAdmin: isStaffCreator,
      })
    : null;

  // Form Fields State
  const [goodsCategory, setGoodsCategory] = useState<"agricultural" | "industrial" | "">(
    initialDraft?.goods_category === "agricultural" || initialDraft?.goods_category === "industrial"
      ? initialDraft.goods_category
      : "",
  );
  const [supplierName, setSupplierName] = useState(
    initialDraft?.supplier_name || "",
  );
  const [countryOfOrigin, setCountryOfOrigin] = useState(
    initialDraft?.country_of_origin || "",
  );
  const [portOfArrival, setPortOfArrival] = useState(
    initialDraft?.port_of_arrival || "",
  );
  const [goodsDescription, setGoodsDescription] = useState(
    initialDraft?.goods_description || "",
  );
  const [packagesCount, setPackagesCount] = useState<string>(
    initialDraft?.packages_count ? String(initialDraft.packages_count) : "",
  );
  const [packageType, setPackageType] = useState(
    initialDraft?.package_type || "",
  );
  const [grossWeight, setGrossWeight] = useState<string>(
    initialDraft?.gross_weight ? String(initialDraft.gross_weight) : "",
  );
  const [notes, setNotes] = useState(initialDraft?.notes || "");
  const [showOptionalDutyEstimate, setShowOptionalDutyEstimate] = useState(false);
  const [draftDutyPayload, setDraftDutyPayload] = useState<DraftDutyEstimatePayload | null>(null);

  // File Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Status feedback
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<NewShipmentField, string>>>({});
  const [errorSummaryList, setErrorSummaryList] = useState<string[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Check if an invoice is already attached in this draft
  const existingInvoice = existingDocuments.find(
    (d) =>
      d.document_type === "فاتورة مبدئية" ||
      d.document_type === "preliminary_invoice" ||
      d.title.includes("فاتورة"),
  );

  // Loading skeleton state
  if (isLoading) {
    return <ShipmentFormSkeleton />;
  }

  // If customer has NO company, display the blocking requirement banner (never for admin/data_entry)
  if (!isStaffCreator && !company) {
    return (
      <div
        className="card"
        style={{
          padding: "2.5rem 1.5rem",
          textAlign: "center",
          maxWidth: "680px",
          margin: "2rem auto",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            backgroundColor: "var(--color-accent-subtle)",
            color: "var(--color-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 1.25rem",
          }}
        >
          <DynamicIcon name="Building2" size={28} />
        </div>
        <h2
          style={{
            fontSize: "var(--font-size-xl)",
            fontWeight: "var(--font-weight-bold)",
            color: "var(--color-text-primary)",
            marginBottom: "0.75rem",
          }}
        >
          بيانات الشركة غير مكتملة
        </h2>
        <p
          style={{
            fontSize: "var(--font-size-base)",
            color: "var(--color-text-secondary)",
            lineHeight: 1.6,
            marginBottom: "1.75rem",
          }}
        >
          يرجى استكمال بيانات الشركة أولًا قبل إنشاء طلب تخليص شحنة.
        </p>
        <Link
          href="/company"
          className="btn btn--primary"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            padding: "0.75rem 1.75rem",
            fontSize: "var(--font-size-base)",
            textDecoration: "none",
          }}
        >
          <DynamicIcon name="Building2" size={18} />
          <span>استكمال بيانات الشركة</span>
        </Link>
      </div>
    );
  }

  const validateAndSetFile = (file: File) => {
    setFileError(null);
    const validation = validateShipmentDocumentFile(file);
    if (!validation.valid) {
      setFileError(validation.error);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    validateAndSetFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      validateAndSetFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const clearFieldError = (field: NewShipmentField) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const isFormBusy = isPending || busyAction !== null;

  const handleAction = (actionType: "draft" | "submit") => {
    if (isFormBusy) return;
    if (hasExpiredCompanyPapers && expiredCompanyBlockMessage) {
      setErrorMessage(expiredCompanyBlockMessage);
      return;
    }
    setErrorMessage(null);
    setErrorSummaryList([]);
    setFieldErrors({});
    setFileError(null);
    setSuccessMessage(null);

    if (isStaffCreator) {
      if (!selectedCompanyId) {
        setErrorMessage("يرجى اختيار الشركة والعميل التابع له الشحنة قبل الحفظ أو الإرسال.");
        return;
      }
      if (!selectedStaffCompany?.customer_id) {
        setErrorMessage(
          "الشركة المختارة غير مرتبطة بحساب عميل حتى الآن. يرجى ربط عميل بها أولاً من صفحة العملاء.",
        );
        return;
      }
    }

    // Submission client validation — show ALL missing required fields at once
    if (actionType === "submit") {
      const validation = validateNewShipmentForm({
        goodsCategory,
        goodsDescription,
        supplierName,
        countryOfOrigin,
        portOfArrival,
        hasInvoice: Boolean(selectedFile || existingInvoice),
      });
      if (!validation.valid) {
        setFieldErrors(validation.errors);
        setErrorSummaryList(validation.errorList);
        if (validation.errors.invoice) {
          setFileError(validation.errors.invoice);
        }
        setErrorMessage("يرجى استكمال الحقول المطلوبة التالية قبل إرسال الطلب:");
        return;
      }
    }

    const formData = new FormData();
    if (initialDraft?.id) {
      formData.append("shipment_id", initialDraft.id);
    }
    if (isStaffCreator && selectedCompanyId) {
      formData.append("company_id", selectedCompanyId);
    }
    formData.append("action_type", actionType);
    formData.append("goods_category", goodsCategory);
    formData.append("supplier_name", supplierName);
    formData.append("country_of_origin", countryOfOrigin);
    formData.append("port_of_arrival", portOfArrival);
    formData.append("goods_description", goodsDescription);
    if (packagesCount) formData.append("packages_count", packagesCount);
    if (packageType) formData.append("package_type", packageType);
    if (grossWeight) formData.append("gross_weight", grossWeight);
    if (notes) formData.append("notes", notes);

    if (selectedFile) {
      formData.append("preliminary_invoice", selectedFile);
    }

    setBusyAction(actionType);
    startTransition(async () => {
      try {
        const res = await createOrSaveShipmentAction(formData);
        if (res.success) {
          let extraMsg = "";
          if (
            res.shipmentId &&
            draftDutyPayload &&
            Number(draftDutyPayload.goods_value) > 0 &&
            (draftDutyPayload.tariff_line_id ||
              draftDutyPayload.classification_status === "pending_review")
          ) {
            try {
              const dutyFd = new FormData();
              dutyFd.set("shipment_id", res.shipmentId);
              dutyFd.set("classification_status", draftDutyPayload.classification_status);
              if (draftDutyPayload.tariff_line_id) {
                dutyFd.set("tariff_line_id", draftDutyPayload.tariff_line_id);
              }
              dutyFd.set("goods_value", draftDutyPayload.goods_value);
              dutyFd.set("goods_currency", draftDutyPayload.goods_currency);
              dutyFd.set("fx_rate", draftDutyPayload.fx_rate);
              dutyFd.set("fx_rate_date", draftDutyPayload.fx_rate_date);
              if (draftDutyPayload.freight_amount) {
                dutyFd.set("freight_amount", draftDutyPayload.freight_amount);
              }
              if (draftDutyPayload.insurance_amount) {
                dutyFd.set("insurance_amount", draftDutyPayload.insurance_amount);
              }
              if (draftDutyPayload.net_weight_kg) {
                dutyFd.set("net_weight_kg", draftDutyPayload.net_weight_kg);
              }
              if (draftDutyPayload.origin_country) {
                dutyFd.set("origin_country", draftDutyPayload.origin_country);
              }
              if (draftDutyPayload.origin_country_code) {
                dutyFd.set("origin_country_code", draftDutyPayload.origin_country_code);
              }
              if (draftDutyPayload.notes) {
                dutyFd.set("notes", draftDutyPayload.notes);
              }
              const dutyRes = await saveDutyEstimateAction(dutyFd);
              if (dutyRes.success) {
                extraMsg = " وحُفظ التقدير الجمركي بنجاح.";
              }
            } catch {
              // Optional duty calculation must never fail shipment creation
            }
          }
          setSuccessMessage((res.message || "تمت العملية بنجاح.") + extraMsg);
          setTimeout(() => {
            if (isStaffCreator) {
              if (res.shipmentId) {
                router.push(`/shipments/${res.shipmentId}`);
              } else {
                router.push("/shipments");
              }
            } else if (res.shipmentId) {
              router.push(`/my-shipments/${res.shipmentId}`);
            } else {
              router.push("/my-shipments");
            }
          }, 900);
        } else {
          setErrorMessage(res.error || "تعذر إتمام العملية.");
        }
      } catch (err) {
        console.error("[CreateShipmentForm] action failed:", err);
        setErrorMessage("حدث خطأ غير متوقع أثناء حفظ الشحنة. يرجى المحاولة مرة أخرى.");
      } finally {
        setBusyAction(null);
      }
    });
  };

  return (
    <div style={{ maxWidth: "860px", margin: "0 auto", paddingBottom: "3rem" }}>
      {/* Header Banner */}
      <div
        className="card"
        style={{
          padding: "1.75rem",
          marginBottom: "1.5rem",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--color-surface)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.875rem", marginBottom: "0.5rem" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--color-accent-subtle)",
              color: "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DynamicIcon name="PackagePlus" size={24} />
          </div>
          <div>
            <h1
              style={{
                fontSize: "var(--font-size-2xl)",
                fontWeight: "var(--font-weight-bold)",
                color: "var(--color-text-primary)",
                margin: 0,
              }}
            >
              إنشاء طلب تخليص شحنة
            </h1>
            <p
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-secondary)",
                margin: "0.25rem 0 0 0",
              }}
            >
              أدخل البيانات الأولية للشحنة وارفع الفاتورة المبدئية حتى نتمكن من مراجعة الطلب وتقديم عرض السعر.
            </p>
          </div>
        </div>

        {/* Linked Company Indicator (Customer) or Company Selector (Admin / Data Entry) */}
        {isStaffCreator ? (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.875rem",
              backgroundColor: "var(--color-surface-raised)",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <div className="ship-row ship-row--between ship-row--wrap">
              <label
                htmlFor="staff-company-select"
                style={{
                  fontSize: "var(--font-size-xs)",
                  fontWeight: 700,
                  color: "var(--color-text-primary)",
                }}
              >
                اختر الشركة / العميل (إلزامي) *
              </label>
              <span
                style={{
                  fontSize: "11px",
                  color: "var(--color-text-muted)",
                }}
              >
                عرض {filteredSelectableCompanies.length} من أصل{" "}
                {selectableCompanies.length} شركة مسجلة
              </span>
            </div>

            {!initialDraft?.company_id && (
              <div className="customers-search-box">
                <span className="customers-search-box__icon" aria-hidden="true">
                  <DynamicIcon name="Search" size={16} />
                </span>
                <input
                  id="staff-company-search"
                  type="text"
                  value={companySearch}
                  disabled={isFormBusy}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  placeholder="ابحث باسم الشركة، اسم العميل، البريد الإلكتروني، أو السجل التجاري..."
                  aria-label="بحث عن شركة العميل"
                  className="ship-input"
                />
              </div>
            )}

            <select
              id="staff-company-select"
              className="ship-select"
              required
              value={selectedCompanyId}
              disabled={isFormBusy || Boolean(initialDraft?.company_id)}
              onChange={(e) => {
                setSelectedCompanyId(e.target.value);
                setErrorMessage(null);
              }}
            >
              <option value="">
                {filteredSelectableCompanies.length === 0
                  ? "— لا توجد شركات مطابقة للبحث —"
                  : "— اختر شركة العميل —"}
              </option>
              {filteredSelectableCompanies.map((comp) => (
                <option key={comp.id} value={comp.id} disabled={!comp.customer_id}>
                  {comp.name}
                  {comp.customer_name || comp.customer_email
                    ? ` — ${comp.customer_name || comp.customer_email}`
                    : " — (لا يوجد عميل مرتبط)"}
                  {comp.commercial_registration_number
                    ? ` [سجل: ${comp.commercial_registration_number}]`
                    : ""}
                </option>
              ))}
            </select>
            {selectedStaffCompany && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-secondary)",
                }}
              >
                <span>
                  العميل المرتبط:{" "}
                  <strong style={{ color: "var(--color-text-primary)" }}>
                    {selectedStaffCompany.customer_name || selectedStaffCompany.customer_email}
                  </strong>
                </span>
                <span>
                  رقم السجل: {selectedStaffCompany.commercial_registration_number || "—"}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.625rem 0.875rem",
              backgroundColor: "var(--color-surface-raised)",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "var(--font-size-xs)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ color: "var(--color-text-muted)" }}>الشركة التابعة:</span>
              <strong style={{ color: "var(--color-text-primary)" }}>{company?.name}</strong>
            </div>
            <span style={{ color: "var(--color-text-muted)" }}>
              رقم السجل: {company?.commercial_registration_number || "—"}
            </span>
          </div>
        )}
      </div>

      {/* Expired Company Documents Block Banner */}
      {hasExpiredCompanyPapers && expiredCompanyBlockMessage && (
        <div
          role="alert"
          style={{
            marginBottom: "1.25rem",
            padding: "1rem 1.25rem",
            borderRadius: "var(--radius-lg)",
            backgroundColor: "var(--color-danger-bg)",
            border: "1px solid var(--color-danger-border)",
            color: "var(--color-danger)",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
            <DynamicIcon name="AlertTriangle" size={18} />
            <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
              <strong style={{ fontSize: "var(--font-size-sm)" }}>
                تم إيقاف إنشاء الشحنة مؤقتًا بسبب انتهاء صلاحية مستندات الشركة
              </strong>
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)" }}>
                {expiredCompanyBlockMessage}
              </span>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <Link href={isStaffCreator ? "/company-expiry" : "/company"} className="btn btn--secondary btn--sm">
              <DynamicIcon name="Building2" size={14} />
              <span>{isStaffCreator ? "مراجعة صلاحية الشركات" : "الانتقال إلى بيانات الشركة (/company)"}</span>
            </Link>
            {isStaffCreator && (
              <Link href="/company" className="btn btn--ghost btn--sm">
                صفحة بيانات الشركة (/company)
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Notifications */}
      {(errorMessage || errorSummaryList.length > 0) && (
        <div
          className="customers-error-banner"
          style={{
            marginBottom: "1.25rem",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: "0.5rem",
          }}
          role="alert"
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 700 }}>
            <DynamicIcon name="AlertCircle" size={18} />
            <span>{errorMessage || "يرجى استكمال الحقول المطلوبة التالية:"}</span>
          </div>
          {errorSummaryList.length > 0 && (
            <ul style={{ margin: 0, paddingInlineStart: "1.5rem", fontSize: "var(--font-size-xs)", lineHeight: 1.7 }}>
              {errorSummaryList.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {successMessage && (
        <div
          style={{
            marginBottom: "1.25rem",
            padding: "0.875rem 1rem",
            backgroundColor: "var(--color-accent-subtle)",
            border: "1px solid var(--color-accent-border)",
            borderRadius: "var(--radius-md)",
            color: "var(--color-text-primary)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontWeight: "var(--font-weight-medium)",
          }}
          role="status"
        >
          <DynamicIcon name="CheckCircle" size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Progress Step Guide */}
      <div
        className="card"
        style={{
          padding: "1rem 1.5rem",
          marginBottom: "1.5rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "1rem",
          border: "1px solid var(--color-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              backgroundColor: "var(--color-sidebar-surface)",
              color: "var(--color-sidebar-text)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--font-size-xs)",
              fontWeight: "var(--font-weight-bold)",
            }}
          >
            1
          </div>
          <div>
            <div style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)" }}>
              بيانات الشحنة
            </div>
            <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
              المورد والمنشأ والميناء
            </div>
          </div>
        </div>

        <div style={{ width: "24px", height: "1px", backgroundColor: "var(--color-border)" }} />

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              backgroundColor: (selectedFile || existingInvoice) ? "var(--color-sidebar-surface)" : "var(--color-surface-subtle)",
              color: (selectedFile || existingInvoice) ? "var(--color-sidebar-text)" : "var(--color-text-secondary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--font-size-xs)",
              fontWeight: "var(--font-weight-bold)",
            }}
          >
            2
          </div>
          <div>
            <div style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)" }}>
              الفاتورة المبدئية
            </div>
            <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
              {(selectedFile || existingInvoice) ? "تم إرفاق الملف ✓" : "مطلوبة للتسعير"}
            </div>
          </div>
        </div>

        <div style={{ width: "24px", height: "1px", backgroundColor: "var(--color-border)" }} />

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              backgroundColor: "var(--color-accent)",
              color: "var(--color-accent-ink)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--font-size-xs)",
              fontWeight: "var(--font-weight-bold)",
            }}
          >
            3
          </div>
          <div>
            <div style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)" }}>
              المراجعة والتسعير
            </div>
            <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
              تقديم عرض السعر
            </div>
          </div>
        </div>
      </div>

      {/* Main Form Form Card */}
      <div
        className="card"
        style={{
          padding: "1.75rem",
          border: "1px solid var(--color-border)",
        }}
      >
        <form noValidate onSubmit={(e) => e.preventDefault()}>
          <h2
            style={{
              fontSize: "var(--font-size-lg)",
              fontWeight: "var(--font-weight-semibold)",
              color: "var(--color-text-primary)",
              marginBottom: "1.25rem",
              borderBottom: "1px solid var(--color-border)",
              paddingBottom: "0.75rem",
            }}
          >
            البيانات الأولية للشحنة
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: "1.25rem",
              marginBottom: "1.25rem",
            }}
          >
            {/* Goods Category (Agricultural / Industrial) */}
            <div style={{ gridColumn: "1 / -1" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.5rem",
                }}
              >
                نوع الشحنة <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <div className="ship-grid ship-grid--2">
                <Button
                  type="button"
                  variant={goodsCategory === "agricultural" ? "accent" : "secondary"}
                  size="lg"
                  fullWidth
                  onClick={() => {
                    setGoodsCategory("agricultural");
                    clearFieldError("goodsCategory");
                  }}
                  disabled={isPending}
                  style={{ justifyContent: "flex-start", height: "auto", padding: "0.875rem 1rem", textAlign: "start" }}
                >
                  <DynamicIcon name="Sprout" size={20} />
                  <div>
                    <div className="text-sm font-semibold text-neutral-950">
                      شحنة زراعية
                    </div>
                    <div className="text-xs text-neutral-600 font-normal">
                      محاصيل، حبوب، أغذية، منتجات زراعية
                    </div>
                  </div>
                </Button>
                <Button
                  type="button"
                  variant={goodsCategory === "industrial" ? "accent" : "secondary"}
                  size="lg"
                  fullWidth
                  onClick={() => {
                    setGoodsCategory("industrial");
                    clearFieldError("goodsCategory");
                  }}
                  disabled={isPending}
                  style={{ justifyContent: "flex-start", height: "auto", padding: "0.875rem 1rem", textAlign: "start" }}
                >
                  <DynamicIcon name="Factory" size={20} />
                  <div>
                    <div className="text-sm font-semibold text-neutral-950">
                      شحنة صناعية
                    </div>
                    <div className="text-xs text-neutral-600 font-normal">
                      آلات، مستلزمات إنتاج، قطع غيار، بضائع مصنعة
                    </div>
                  </div>
                </Button>
              </div>
              {fieldErrors.goodsCategory && (
                <p role="alert" style={{ marginTop: "0.375rem", marginBottom: 0, fontSize: "var(--font-size-xs)", color: "var(--color-danger)", fontWeight: 600 }}>
                  {fieldErrors.goodsCategory}
                </p>
              )}
            </div>

            {/* Goods Description */}
            <div style={{ gridColumn: "1 / -1" }}>
              <label
                htmlFor="goods_description"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                وصف مختصر للبضاعة <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <textarea
                id="goods_description"
                name="goods_description"
                rows={2}
                value={goodsDescription}
                onChange={(e) => {
                  setGoodsDescription(e.target.value);
                  clearFieldError("goodsDescription");
                }}
                placeholder="مثال: قطع غيار سيارات، ملابس قطنية، مواد غذائية..."
                aria-invalid={Boolean(fieldErrors.goodsDescription)}
                disabled={isPending}
                className={fieldErrors.goodsDescription ? "ship-textarea ship-textarea--error" : "ship-textarea"}
              />
              {fieldErrors.goodsDescription && (
                <p role="alert" style={{ marginTop: "0.375rem", marginBottom: 0, fontSize: "var(--font-size-xs)", color: "var(--color-danger)", fontWeight: 600 }}>
                  {fieldErrors.goodsDescription}
                </p>
              )}
            </div>

            {/* Optional Collapsible Duty Estimate Calculator */}
            <div
              style={{
                gridColumn: "1 / -1",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-surface-raised)",
                padding: "var(--space-3) var(--space-4)",
              }}
              className="ship-stack ship-stack--sm"
            >
              <div className="ship-row ship-row--between ship-row--wrap">
                <div className="ship-row" style={{ gap: "0.5rem" }}>
                  <DynamicIcon name="Calculator" size={18} />
                  <div>
                    <strong style={{ fontSize: "var(--font-size-sm)" }}>
                      التقدير الجمركي الاسترشادي (اختياري)
                    </strong>
                    <span className="ship-label-muted" style={{ display: "block" }}>
                      يمكنك تقدير الجمارك وضريبة القيمة المضافة الآن أو تركه لاحقًا دون التأثير على حفظ أو إرسال الشحنة.
                    </span>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowOptionalDutyEstimate((v) => !v)}
                >
                  <DynamicIcon name={showOptionalDutyEstimate ? "ChevronRight" : "Calculator"} size={14} />
                  <span>{showOptionalDutyEstimate ? "إخفاء الحاسبة" : "إضافة تقدير جمركي"}</span>
                </Button>
              </div>

              {showOptionalDutyEstimate && (
                <DutyEstimateForm
                  mode="draft_embed"
                  defaultFxDate={activeTodayIso}
                  defaultOrigin={countryOfOrigin}
                  defaultNetWeight={grossWeight}
                  onDraftChange={setDraftDutyPayload}
                />
              )}
            </div>

            {/* Supplier Name */}
            <div>
              <label
                htmlFor="supplier_name"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                اسم المورد <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <input
                type="text"
                id="supplier_name"
                name="supplier_name"
                value={supplierName}
                onChange={(e) => {
                  setSupplierName(e.target.value);
                  clearFieldError("supplierName");
                }}
                placeholder="مثال: Shanghai Trading Co."
                aria-invalid={Boolean(fieldErrors.supplierName)}
                disabled={isPending}
                className={fieldErrors.supplierName ? "ship-input ship-input--error" : "ship-input"}
              />
              {fieldErrors.supplierName && (
                <p role="alert" style={{ marginTop: "0.375rem", marginBottom: 0, fontSize: "var(--font-size-xs)", color: "var(--color-danger)", fontWeight: 600 }}>
                  {fieldErrors.supplierName}
                </p>
              )}
            </div>

            {/* Country of Origin */}
            <div>
              <label
                htmlFor="country_of_origin"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                بلد المنشأ <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <input
                type="text"
                id="country_of_origin"
                name="country_of_origin"
                value={countryOfOrigin}
                onChange={(e) => {
                  setCountryOfOrigin(e.target.value);
                  clearFieldError("countryOfOrigin");
                }}
                placeholder="مثال: الصين، تركيا، ألمانيا..."
                aria-invalid={Boolean(fieldErrors.countryOfOrigin)}
                disabled={isPending}
                className={fieldErrors.countryOfOrigin ? "ship-input ship-input--error" : "ship-input"}
              />
              {fieldErrors.countryOfOrigin && (
                <p role="alert" style={{ marginTop: "0.375rem", marginBottom: 0, fontSize: "var(--font-size-xs)", color: "var(--color-danger)", fontWeight: 600 }}>
                  {fieldErrors.countryOfOrigin}
                </p>
              )}
            </div>

            {/* Port of Arrival */}
            <div>
              <label
                htmlFor="port_of_arrival"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                ميناء الوصول <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <input
                type="text"
                id="port_of_arrival"
                name="port_of_arrival"
                value={portOfArrival}
                onChange={(e) => {
                  setPortOfArrival(e.target.value);
                  clearFieldError("portOfArrival");
                }}
                placeholder="مثال: ميناء الإسكندرية، ميناء العين السخنة..."
                aria-invalid={Boolean(fieldErrors.portOfArrival)}
                disabled={isPending}
                className={fieldErrors.portOfArrival ? "ship-input ship-input--error" : "ship-input"}
              />
              {fieldErrors.portOfArrival && (
                <p role="alert" style={{ marginTop: "0.375rem", marginBottom: 0, fontSize: "var(--font-size-xs)", color: "var(--color-danger)", fontWeight: 600 }}>
                  {fieldErrors.portOfArrival}
                </p>
              )}
            </div>

            {/* Packages Count */}
            <div>
              <label
                htmlFor="packages_count"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                عدد الطرود
              </label>
              <input
                type="number"
                min="0"
                id="packages_count"
                name="packages_count"
                value={packagesCount}
                onChange={(e) => setPackagesCount(e.target.value)}
                placeholder="مثال: 50"
                disabled={isPending}
                className="ship-input"
              />
            </div>

            {/* Package Type */}
            <div>
              <label
                htmlFor="package_type"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                نوع الطرود
              </label>
              <input
                type="text"
                id="package_type"
                name="package_type"
                value={packageType}
                onChange={(e) => setPackageType(e.target.value)}
                placeholder="مثال: كرتونة، حاوية 20 قدم، طبلية..."
                disabled={isPending}
                className="ship-input"
              />
            </div>

            {/* Gross Weight */}
            <div>
              <label
                htmlFor="gross_weight"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                الوزن الإجمالي (كجم)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                id="gross_weight"
                name="gross_weight"
                value={grossWeight}
                onChange={(e) => setGrossWeight(e.target.value)}
                placeholder="مثال: 1250.5"
                disabled={isPending}
                className="ship-input"
              />
            </div>
          </div>

          {/* Notes */}
          <div style={{ marginBottom: "1.75rem" }}>
            <label
              htmlFor="notes"
              style={{
                display: "block",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-medium)",
                marginBottom: "0.375rem",
              }}
            >
              ملاحظات إضافية
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي تعليمات أو ملاحظات خاصة بالشحنة..."
              disabled={isPending}
              className="ship-textarea"
            />
          </div>

          {/* Preliminary Invoice Upload Section */}
          <div
            style={{
              padding: "1.25rem",
              backgroundColor: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              marginBottom: "2rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.5rem" }}>
              <DynamicIcon name="FileText" size={20} />
              <h3
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-semibold)",
                  margin: 0,
                }}
              >
                الفاتورة المبدئية (Preliminary Invoice) <span style={{ color: "var(--color-warning)" }}>*</span>
              </h3>
            </div>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-secondary)",
                marginBottom: "1rem",
              }}
            >
              ارفع الفاتورة المبدئية الصادرة من المورد لمراجعة الطلب وتقديم التسعير المناسب. (الصيغ المسموحة: PDF، JPG، PNG، WebP بحجم أقصى 20 ميجابايت).
            </p>

            {existingInvoice && !selectedFile && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.75rem 1rem",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  marginBottom: "0.75rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <DynamicIcon name="CheckCircle" size={16} />
                  <span style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-medium)" }}>
                    تم رفع:{" "}
                    <span dir="ltr" className="ship-ltr">
                      {existingInvoice.file_name || existingInvoice.title}
                    </span>
                  </span>
                </div>
                {existingInvoice.file_url && (
                  <a
                    href={existingInvoice.file_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-primary)",
                      textDecoration: "underline",
                    }}
                  >
                    معاينة الملف
                  </a>
                )}
              </div>
            )}

            <div>
              <input
                ref={fileInputRef}
                type="file"
                id="preliminary_invoice"
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                disabled={isPending}
                style={{ display: "none" }}
              />

              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => !isPending && fileInputRef.current?.click()}
                style={{
                  border: isDragging
                    ? "2px dashed var(--color-border-strong)"
                    : selectedFile
                    ? "2px solid var(--color-success)"
                    : "2px dashed var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: "1.75rem 1.25rem",
                  textAlign: "center",
                  backgroundColor: isDragging
                    ? "var(--color-accent-subtle)"
                    : selectedFile
                    ? "var(--color-success-bg)"
                    : "var(--color-surface)",
                  cursor: isPending ? "not-allowed" : "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                <div
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "50%",
                    backgroundColor: selectedFile ? "var(--color-success-bg)" : "var(--color-surface-subtle)",
                    color: selectedFile ? "var(--color-success)" : "var(--color-text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 0.75rem",
                  }}
                >
                  <DynamicIcon name={selectedFile ? "FileCheck" : "UploadCloud"} size={24} />
                </div>

                {selectedFile ? (
                  <div>
                    <div style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", color: "var(--color-success)" }}>
                      تم تحديد الملف:{" "}
                      <span dir="ltr" className="ship-ltr">
                        {selectedFile.name}
                      </span>
                    </div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
                      الحجم: {(selectedFile.size / 1024 / 1024).toFixed(2)} ميجابايت • انقر أو اسحب لتغيير الملف
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", color: "var(--color-text-primary)" }}>
                      اسحب وأفلت ملف الفاتورة المبدئية هنا، أو انقر للاختيار
                    </div>
                    <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                      يدعم PDF و JPG و PNG و WebP (الحد الأقصى 20 ميجابايت)
                    </div>
                  </div>
                )}
              </div>

              {fileError && (
                <div
                  style={{
                    marginTop: "0.5rem",
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-danger)",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.35rem",
                  }}
                >
                  <DynamicIcon name="AlertCircle" size={14} />
                  <span>{fileError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Form Actions: Save Draft vs Submit */}
          <div className="ship-row--between ship-row--wrap border-t border-neutral-200 pt-5">
            <div className="ship-row--tight">
              {/* Submit Clearance Request */}
              <Button
                type="button"
                variant="primary"
                size="lg"
                isLoading={busyAction === "submit"}
                disabled={isFormBusy || hasExpiredCompanyPapers}
                onClick={() => handleAction("submit")}
              >
                <DynamicIcon name="Send" size={16} />
                <span>{busyAction === "submit" ? "جاري الإرسال..." : "إرسال طلب التخليص"}</span>
              </Button>

              {/* Save Draft */}
              <Button
                type="button"
                variant="secondary"
                size="lg"
                isLoading={busyAction === "draft"}
                disabled={isFormBusy || hasExpiredCompanyPapers}
                onClick={() => handleAction("draft")}
              >
                <DynamicIcon name="Save" size={16} />
                <span>{busyAction === "draft" ? "جاري الحفظ..." : "حفظ كمسودة"}</span>
              </Button>
            </div>

            <Link
              href={isStaffCreator ? "/shipments" : "/my-shipments"}
              className="btn btn--ghost btn--md"
            >
              إلغاء والعودة
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
