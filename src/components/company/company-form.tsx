"use client";

/**
 * Company Form Component
 *
 * Handles viewing, editing, and saving company attributes.
 * Shows loading state, validation feedback, and success notifications.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { saveCustomerCompanyAction } from "@/lib/company/actions";
import {
  getCairoTodayIso,
  getExpiryFieldFlag,
  parseOptionalIsoDate,
} from "@/lib/company/expiry";
import type { Company } from "@/types";

interface CompanyFormProps {
  initialCompany: Company | null;
  onCompanySaved?: (company: Company) => void;
}

export function CompanyForm({ initialCompany, onCompanySaved }: CompanyFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  // Local state for all fields
  const [name, setName] = useState(initialCompany?.name || "");
  const [commercialRegNumber, setCommercialRegNumber] = useState(
    initialCompany?.commercial_registration_number || "",
  );
  const [commercialRegExpiry, setCommercialRegExpiry] = useState(
    initialCompany?.commercial_registration_expiry || "",
  );
  const [taxCardNumber, setTaxCardNumber] = useState(
    initialCompany?.tax_card_number || "",
  );
  const [taxCardExpiry, setTaxCardExpiry] = useState(
    initialCompany?.tax_card_expiry || "",
  );
  const [importCardNumber, setImportCardNumber] = useState(
    initialCompany?.import_card_number || "",
  );
  const [importCardExpiry, setImportCardExpiry] = useState(
    initialCompany?.import_card_expiry || "",
  );
  const [vatNumber, setVatNumber] = useState(initialCompany?.vat_number || "");
  const [vatExpiry, setVatExpiry] = useState(initialCompany?.vat_expiry || "");
  const [phone, setPhone] = useState(initialCompany?.phone || "");
  const [email, setEmail] = useState(initialCompany?.email || "");
  const [address, setAddress] = useState(initialCompany?.address || "");

  // Notification / Feedback states
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const todayIso = getCairoTodayIso();
  const crnExpiryFlag = getExpiryFieldFlag(commercialRegExpiry, todayIso);
  const taxExpiryFlag = getExpiryFieldFlag(taxCardExpiry, todayIso);
  const impExpiryFlag = getExpiryFieldFlag(importCardExpiry, todayIso);
  const vatExpiryFlag = getExpiryFieldFlag(vatExpiry, todayIso);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Client-side quick validation
    if (!name.trim()) {
      const msg = "اسم الشركة مطلوب ولا يمكن تركه فارغاً.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      const msg = "البريد الإلكتروني للشركة غير صحيح.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const expiryChecks: Array<[string, string]> = [
      [commercialRegExpiry, "تاريخ انتهاء السجل التجاري"],
      [taxCardExpiry, "تاريخ انتهاء البطاقة الضريبية"],
      [importCardExpiry, "تاريخ انتهاء البطاقة الاستيرادية"],
      [vatExpiry, "تاريخ انتهاء شهادة القيمة المضافة"],
    ];
    for (const [val, label] of expiryChecks) {
      const parsed = parseOptionalIsoDate(val, label);
      if (!parsed.valid) {
        setErrorMessage(parsed.error);
        toast.error(parsed.error);
        return;
      }
    }

    const formData = new FormData();
    formData.append("name", name);
    formData.append("commercial_registration_number", commercialRegNumber);
    formData.append("commercial_registration_expiry", commercialRegExpiry);
    formData.append("tax_card_number", taxCardNumber);
    formData.append("tax_card_expiry", taxCardExpiry);
    formData.append("import_card_number", importCardNumber);
    formData.append("import_card_expiry", importCardExpiry);
    formData.append("vat_number", vatNumber);
    formData.append("vat_expiry", vatExpiry);
    formData.append("phone", phone);
    formData.append("email", email);
    formData.append("address", address);

    startTransition(async () => {
      try {
        const res = await saveCustomerCompanyAction(formData);
        if (res.success) {
          toast.success(res.message || "تم حفظ بيانات الشركة بنجاح.");
          if (res.company) {
            setName(res.company.name || "");
            setCommercialRegNumber(res.company.commercial_registration_number || "");
            setCommercialRegExpiry(res.company.commercial_registration_expiry || "");
            setTaxCardNumber(res.company.tax_card_number || "");
            setTaxCardExpiry(res.company.tax_card_expiry || "");
            setImportCardNumber(res.company.import_card_number || "");
            setImportCardExpiry(res.company.import_card_expiry || "");
            setVatNumber(res.company.vat_number || "");
            setVatExpiry(res.company.vat_expiry || "");
            setPhone(res.company.phone || "");
            setEmail(res.company.email || "");
            setAddress(res.company.address || "");
            onCompanySaved?.(res.company);
          }
          router.refresh();
        } else {
          const msg = res.error || "تعذر حفظ بيانات الشركة.";
          setErrorMessage(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حفظ بيانات الشركة.");
        setErrorMessage(msg);
        toast.error(msg);
      }
    });
  };

  return (
    <>
      <div
        className="card"
        style={{
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-xl)",
          boxShadow: "var(--shadow-xs)",
          overflow: "hidden",
        }}
      >
        {/* Card Header */}
        <div
          style={{
            padding: "var(--space-5) var(--space-6)",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-surface-subtle)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--color-text-primary)",
              }}
            >
              <DynamicIcon name="Building2" size={18} />
            </div>
            <div>
              <h2
                style={{
                  fontSize: "var(--font-size-md)",
                  fontWeight: 700,
                  color: "var(--color-text-primary)",
                  margin: 0,
                }}
              >
                بيانات الشركة
              </h2>
              <p
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-secondary)",
                  margin: 0,
                  marginTop: "2px",
                }}
              >
                المعلومات التجارية والضريبية الرسمية لشركتك
              </p>
            </div>
          </div>
        </div>

        {/* Card Content & Form */}
        <form noValidate onSubmit={handleSubmit} style={{ padding: "var(--space-6)" }}>
          {/* Error Alert */}
          {errorMessage && (
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-danger-bg)",
                border: "1px solid var(--color-danger-border)",
                color: "var(--color-danger)",
                fontSize: "var(--font-size-xs)",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                marginBottom: "1.5rem",
              }}
              role="alert"
            >
              <DynamicIcon name="AlertCircle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "1.25rem",
            }}
          >
            {/* 1. Company Name */}
            <div className="input-group">
              <label htmlFor="company-name" className="input-group__label">
                اسم الشركة <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <input
                id="company-name"
                name="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: شركة النيل للتجارة والاستيراد"
                className="input-group__input"
                disabled={isPending}
                required
              />
            </div>

            {/* 2. Commercial Registration Number + Expiry */}
            <div className="input-group">
              <label htmlFor="company-crn" className="input-group__label">
                رقم السجل التجاري
              </label>
              <input
                id="company-crn"
                name="commercial_registration_number"
                type="text"
                value={commercialRegNumber}
                onChange={(e) => setCommercialRegNumber(e.target.value)}
                placeholder="مثال: 123456"
                className="input-group__input"
                disabled={isPending}
              />
            </div>

            <div className="input-group">
              <label htmlFor="company-crn-expiry" className="input-group__label">
                تاريخ انتهاء السجل التجاري
              </label>
              <input
                id="company-crn-expiry"
                name="commercial_registration_expiry"
                type="date"
                value={commercialRegExpiry}
                onChange={(e) => setCommercialRegExpiry(e.target.value)}
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
              {crnExpiryFlag && (
                <span
                  role="status"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    fontWeight: 600,
                    color:
                      crnExpiryFlag.state === "expired"
                        ? "var(--color-danger)"
                        : "var(--color-warning)",
                  }}
                >
                  {crnExpiryFlag.message}
                </span>
              )}
            </div>

            {/* 3. Tax Card Number + Expiry */}
            <div className="input-group">
              <label htmlFor="company-tax" className="input-group__label">
                رقم البطاقة الضريبية
              </label>
              <input
                id="company-tax"
                name="tax_card_number"
                type="text"
                value={taxCardNumber}
                onChange={(e) => setTaxCardNumber(e.target.value)}
                placeholder="مثال: 987-654-321"
                className="input-group__input"
                disabled={isPending}
              />
            </div>

            <div className="input-group">
              <label htmlFor="company-tax-expiry" className="input-group__label">
                تاريخ انتهاء البطاقة الضريبية
              </label>
              <input
                id="company-tax-expiry"
                name="tax_card_expiry"
                type="date"
                value={taxCardExpiry}
                onChange={(e) => setTaxCardExpiry(e.target.value)}
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
              {taxExpiryFlag && (
                <span
                  role="status"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    fontWeight: 600,
                    color:
                      taxExpiryFlag.state === "expired"
                        ? "var(--color-danger)"
                        : "var(--color-warning)",
                  }}
                >
                  {taxExpiryFlag.message}
                </span>
              )}
            </div>

            {/* 4. Import Card Number + Expiry */}
            <div className="input-group">
              <label htmlFor="company-imp" className="input-group__label">
                رقم البطاقة الاستيرادية
              </label>
              <input
                id="company-imp"
                name="import_card_number"
                type="text"
                value={importCardNumber}
                onChange={(e) => setImportCardNumber(e.target.value)}
                placeholder="مثال: 54321"
                className="input-group__input"
                disabled={isPending}
              />
            </div>

            <div className="input-group">
              <label htmlFor="company-imp-expiry" className="input-group__label">
                تاريخ انتهاء البطاقة الاستيرادية
              </label>
              <input
                id="company-imp-expiry"
                name="import_card_expiry"
                type="date"
                value={importCardExpiry}
                onChange={(e) => setImportCardExpiry(e.target.value)}
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
              {impExpiryFlag && (
                <span
                  role="status"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    fontWeight: 600,
                    color:
                      impExpiryFlag.state === "expired"
                        ? "var(--color-danger)"
                        : "var(--color-warning)",
                  }}
                >
                  {impExpiryFlag.message}
                </span>
              )}
            </div>

            {/* 5. VAT Number + Expiry */}
            <div className="input-group">
              <label htmlFor="company-vat" className="input-group__label">
                رقم شهادة القيمة المضافة
              </label>
              <input
                id="company-vat"
                name="vat_number"
                type="text"
                value={vatNumber}
                onChange={(e) => setVatNumber(e.target.value)}
                placeholder="مثال: 100200300"
                className="input-group__input"
                disabled={isPending}
              />
            </div>

            <div className="input-group">
              <label htmlFor="company-vat-expiry" className="input-group__label">
                تاريخ انتهاء شهادة القيمة المضافة
              </label>
              <input
                id="company-vat-expiry"
                name="vat_expiry"
                type="date"
                value={vatExpiry}
                onChange={(e) => setVatExpiry(e.target.value)}
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
              {vatExpiryFlag && (
                <span
                  role="status"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    fontWeight: 600,
                    color:
                      vatExpiryFlag.state === "expired"
                        ? "var(--color-danger)"
                        : "var(--color-warning)",
                  }}
                >
                  {vatExpiryFlag.message}
                </span>
              )}
            </div>

            {/* 6. Phone Number */}
            <div className="input-group">
              <label htmlFor="company-phone" className="input-group__label">
                رقم الهاتف
              </label>
              <input
                id="company-phone"
                name="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="مثال: +20 10 1234 5678"
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
            </div>

            {/* 7. Email Address */}
            <div className="input-group">
              <label htmlFor="company-email" className="input-group__label">
                البريد الإلكتروني للشركة
              </label>
              <input
                id="company-email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="مثال: info@company.com"
                className="input-group__input"
                disabled={isPending}
                style={{ direction: "ltr", textAlign: "right" }}
              />
            </div>

            {/* 8. Address — spans 2 columns on wide screens */}
            <div
              className="input-group"
              style={{
                gridColumn: "1 / -1",
              }}
            >
              <label htmlFor="company-address" className="input-group__label">
                عنوان الشركة
              </label>
              <textarea
                id="company-address"
                name="address"
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="العنوان التفصيلي، المحافظة، والرمز البريدي"
                className="input-group__input"
                disabled={isPending}
                style={{
                  resize: "vertical",
                  minHeight: "80px",
                  lineHeight: 1.5,
                }}
              />
            </div>
          </div>

          {/* Form Actions Footer */}
          <div
            style={{
              marginTop: "2rem",
              paddingTop: "1.25rem",
              borderTop: "1px solid var(--color-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "0.75rem",
            }}
          >
            <button
              type="submit"
              disabled={isPending}
              className="customer-action-btn customer-action-btn--toggle-activate"
              style={{
                padding: "0.625rem 1.75rem",
                fontWeight: 600,
                fontSize: "var(--font-size-sm)",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <DynamicIcon name={isPending ? "Clock" : "Check"} size={16} />
              <span>{isPending ? "جاري الحفظ..." : "حفظ التعديلات"}</span>
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
