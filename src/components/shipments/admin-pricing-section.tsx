"use client";

/**
 * Admin Pricing Section Component
 *
 * Dedicated back-office pricing panel inside Admin Shipment Details:
 *  - Submit initial price estimate range when awaiting_pricing
 *  - Display current estimate when price_proposed
 *  - Set final agreed price when negotiation is requested
 *  - Display final agreed price and customer approval status
 */

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import {
  submitPriceEstimateAction,
  adminSetFinalPriceAction,
} from "@/lib/shipments/pricing-actions";
import type { Shipment, ShipmentPricing, Customer } from "@/types";

interface AdminPricingSectionProps {
  shipment: Shipment;
  pricing: ShipmentPricing | null;
  customer?: Customer | null;
  isLoading?: boolean;
}

export function AdminPricingSection({
  shipment,
  pricing,
  customer,
  isLoading = false,
}: AdminPricingSectionProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  // Estimate inputs
  const [minPrice, setMinPrice] = useState<string>(
    pricing?.estimated_min_price ? String(pricing.estimated_min_price) : "",
  );
  const [maxPrice, setMaxPrice] = useState<string>(
    pricing?.estimated_max_price ? String(pricing.estimated_max_price) : "",
  );
  const [currency, setCurrency] = useState<string>(pricing?.currency || "EGP");

  // Final price input
  const [finalPrice, setFinalPrice] = useState<string>(
    pricing?.final_price ? String(pricing.final_price) : "",
  );

  const [isEditingEstimate, setIsEditingEstimate] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const formatPrice = (val?: number | null, curr = "جنيه") => {
    if (val === undefined || val === null) return "—";
    return `${val.toLocaleString("ar-EG")} ${curr === "EGP" ? "جنيه" : curr}`;
  };

  const handleEstimateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const min = parseFloat(minPrice);
    const max = parseFloat(maxPrice);

    if (isNaN(min) || min < 0) {
      const msg = "الحد الأدنى للتقدير يجب أن يكون رقماً صالحاً أكبر من أو يساوي صفر.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }
    if (isNaN(max) || max < 0) {
      const msg = "الحد الأقصى للتقدير يجب أن يكون رقماً صالحاً أكبر من أو يساوي صفر.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }
    if (min > max) {
      const msg = "الحد الأدنى للتقدير لا يمكن أن يتجاوز الحد الأقصى.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("estimated_min_price", minPrice);
    formData.append("estimated_max_price", maxPrice);
    formData.append("currency", currency);

    startTransition(async () => {
      try {
        const res = await submitPriceEstimateAction(formData);
        if (res.success) {
          toast.success(res.message || "تم تقديم تقدير السعر بنجاح.");
          setIsEditingEstimate(false);
          router.refresh();
        } else {
          const msg = res.error || "تعذر تقديم تقدير السعر.";
          setErrorMessage(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر تقديم تقدير السعر.");
        setErrorMessage(msg);
        toast.error(msg);
      }
    });
  };

  const handleFinalPriceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const price = parseFloat(finalPrice);
    if (isNaN(price) || price <= 0) {
      const msg = "يرجى إدخال سعر نهائي متفق عليه صالح أكبر من صفر.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("final_price", finalPrice);

    startTransition(async () => {
      try {
        const res = await adminSetFinalPriceAction(formData);
        if (res.success) {
          toast.success(res.message || "تم حفظ السعر النهائي بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر حفظ السعر النهائي.";
          setErrorMessage(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حفظ السعر النهائي.");
        setErrorMessage(msg);
        toast.error(msg);
      }
    });
  };

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  return (
    <div
      className="card"
      style={{
        padding: "1.75rem",
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--color-surface)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "1.25rem",
          borderBottom: "1px solid var(--color-border)",
          paddingBottom: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
          <DynamicIcon name="Coins" size={20} />
          <h2
            style={{
              fontSize: "var(--font-size-lg)",
              fontWeight: "var(--font-weight-semibold)",
              margin: 0,
              color: "var(--color-text-primary)",
            }}
          >
            التسعير وإدارة التفاوض
          </h2>
        </div>

        {pricing && (
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              padding: "0.25rem 0.625rem",
              borderRadius: "var(--radius-full)",
              backgroundColor: "var(--color-surface-subtle)",
              color: "var(--color-text-secondary)",
            }}
          >
            حالة التسعير: {pricing.status}
          </span>
        )}
      </div>

      {/* Alerts */}
      {errorMessage && (
        <div className="customers-error-banner" style={{ marginBottom: "1rem" }}>
          <DynamicIcon name="AlertCircle" size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 1. Case: Initial Estimate Form (awaiting_pricing OR editing existing proposal) */}
      {(shipment.status === "awaiting_pricing" || isEditingEstimate) && (
        <form noValidate onSubmit={handleEstimateSubmit}>
          <div
            style={{
              padding: "1rem",
              backgroundColor: "var(--color-accent-subtle)",
              border: "1px solid var(--color-accent-border)",
              borderRadius: "var(--radius-md)",
              marginBottom: "1.25rem",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-primary)",
              lineHeight: 1.6,
            }}
          >
            <p style={{ margin: "0 0 0.25rem", fontWeight: "var(--font-weight-medium)" }}>
              📌 <strong>إرشادات التسعير:</strong>
            </p>
            <p style={{ margin: 0 }}>
              السعر المقدم هو تقدير مبدئي لخدمة التخليص، وقد يتغير حسب تفاصيل الشحنة والإجراءات الفعلية.
              هذا السعر يمثل أتعاب الخدمة ولا يتضمن الضرائب والرسوم الجمركية الحكومية.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "1rem",
              marginBottom: "1.25rem",
            }}
          >
            <div>
              <label
                htmlFor="estimated_min_price"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                الحد الأدنى للتقدير <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <input
                type="number"
                id="estimated_min_price"
                min="0"
                step="any"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="مثال: 5000"
                disabled={isPending}
                required
                className="ship-input"
              />
            </div>

            <div>
              <label
                htmlFor="estimated_max_price"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                الحد الأقصى للتقدير <span style={{ color: "var(--color-warning)" }}>*</span>
              </label>
              <input
                type="number"
                id="estimated_max_price"
                min="0"
                step="any"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="مثال: 7000"
                disabled={isPending}
                required
                className="ship-input"
              />
            </div>

            <div>
              <label
                htmlFor="currency"
                style={{
                  display: "block",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "0.375rem",
                }}
              >
                العملة
              </label>
              <select
                id="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                disabled={isPending}
                className="ship-select"
              >
                <option value="EGP">جنيه مصري (EGP)</option>
                <option value="USD">دولار أمريكي (USD)</option>
                <option value="EUR">يورو (EUR)</option>
              </select>
            </div>
          </div>

          <div className="ship-row--tight">
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isPending}
              disabled={isPending}
            >
              <DynamicIcon name="Send" size={16} />
              <span>{isPending ? "جاري الحفظ..." : "تقديم تقدير السعر للعميل"}</span>
            </Button>

            {isEditingEstimate && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsEditingEstimate(false)}
                disabled={isPending}
              >
                إلغاء التعديل
              </Button>
            )}
          </div>
        </form>
      )}

      {/* 2. Case: Estimate is proposed & not in editing mode */}
      {shipment.status === "price_proposed" && !isEditingEstimate && pricing && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div
            style={{
              padding: "1rem",
              backgroundColor: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <div>
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", display: "block" }}>
                التقدير المبدئي المقدم للعميل
              </span>
              <strong style={{ fontSize: "var(--font-size-xl)", color: "var(--color-text-primary)" }}>
                {formatPrice(pricing.estimated_min_price, pricing.currency)} – {formatPrice(pricing.estimated_max_price, pricing.currency)}
              </strong>
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-info)", display: "block", marginTop: "0.25rem" }}>
                ⏳ تم إرسال العرض للعميل وبانتظار قراره (موافقة أو طلب تفاوض)
              </span>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsEditingEstimate(true)}
            >
              <DynamicIcon name="Edit" size={14} />
              <span>تعديل التقدير</span>
            </Button>
          </div>
        </div>
      )}

      {/* 3. Case: Customer requested negotiation -> Admin sets final agreed price */}
      {shipment.status === "negotiation" && pricing && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div
            style={{
              padding: "1rem 1.25rem",
              backgroundColor: "var(--color-orange-bg)",
              border: "1px solid var(--color-orange-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-orange)", marginBottom: "0.25rem" }}>
              <DynamicIcon name="AlertCircle" size={18} />
              <strong style={{ fontSize: "var(--font-size-sm)" }}>طلب تفاوض من العميل</strong>
            </div>
            <p style={{ margin: 0, fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
              العميل يرغب في التفاوض على السعر التقديري (
              {formatPrice(pricing.estimated_min_price, pricing.currency)} – {formatPrice(pricing.estimated_max_price, pricing.currency)}).
              يرجى التواصل معه لتحديد السعر النهائي المتفق عليه، ثم تسجيله أدناه.
            </p>
          </div>

          <form noValidate onSubmit={handleFinalPriceSubmit}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: "1rem", flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 240px" }}>
                <label
                  htmlFor="final_price"
                  style={{
                    display: "block",
                    fontSize: "var(--font-size-xs)",
                    fontWeight: "var(--font-weight-medium)",
                    marginBottom: "0.375rem",
                  }}
                >
                  السعر النهائي المتفق عليه ({pricing.currency}) <span style={{ color: "var(--color-warning)" }}>*</span>
                </label>
                <input
                  type="number"
                  id="final_price"
                  min="0"
                  step="any"
                  value={finalPrice}
                  onChange={(e) => setFinalPrice(e.target.value)}
                  placeholder="مثال: 6000"
                  disabled={isPending}
                  required
                  className="ship-input"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isPending}
                disabled={isPending}
              >
                <DynamicIcon name="Check" size={16} />
                <span>{isPending ? "جاري الحفظ..." : "تحديد السعر النهائي"}</span>
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* 4. Case: Final price agreed -> Waiting for customer final approval */}
      {shipment.status === "price_agreed" && pricing && (
        <div
          style={{
            padding: "1rem",
            backgroundColor: "var(--color-accent-subtle)",
            border: "1px solid var(--color-accent-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
              السعر النهائي المحدد
            </span>
            <strong style={{ fontSize: "var(--font-size-2xl)", color: "var(--color-text-primary)" }}>
              {formatPrice(pricing.final_price, pricing.currency)}
            </strong>
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block", marginTop: "0.25rem" }}>
              ⏳ تم إرسال السعر النهائي للعميل وبانتظار اعتماده
            </span>
          </div>
        </div>
      )}

      {/* 5. Case: Approved by customer -> awaiting_invoice_review and later */}
      {(["awaiting_invoice_review", "invoice_revision_required", "invoice_approved"].includes(shipment.status) || pricing?.status === "customer_approved") && pricing && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div
            style={{
              padding: "1.5rem",
              backgroundColor: "var(--color-success-bg)",
              border: "1px solid var(--color-success-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            {/* Header: موافقة العميل على التسعير / تمت الموافقة على التسعير من العميل ✅ */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "0.75rem",
                marginBottom: "1.25rem",
                paddingBottom: "1rem",
                borderBottom: "1px solid var(--color-success-border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                <div
                  style={{
                    width: "38px",
                    height: "38px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-success-border)",
                    color: "var(--color-success)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <DynamicIcon name="CheckCircle" size={22} />
                </div>
                <div>
                  <h3
                    style={{
                      fontSize: "var(--font-size-base)",
                      fontWeight: "var(--font-weight-bold)",
                      margin: 0,
                      color: "var(--color-success)",
                    }}
                  >
                    موافقة العميل على التسعير
                  </h3>
                  <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-success)", fontWeight: "var(--font-weight-medium)" }}>
                    تمت الموافقة على التسعير من العميل ✅
                  </span>
                </div>
              </div>

              <span
                style={{
                  padding: "0.3125rem 0.75rem",
                  borderRadius: "var(--radius-full)",
                  fontSize: "var(--font-size-xs)",
                  fontWeight: "var(--font-weight-semibold)",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-success-border)",
                  color: "var(--color-success)",
                }}
              >
                تمت موافقة العميل
              </span>
            </div>

            {/* Key-Value Details Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "1.25rem",
              }}
            >
              {/* التسعير */}
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  التسعير:
                </span>
                <strong
                  style={{
                    fontSize: "var(--font-size-2xl)",
                    color: "var(--color-text-primary)",
                    marginTop: "0.25rem",
                    display: "block",
                  }}
                >
                  {pricing.final_price !== null
                    ? formatPrice(pricing.final_price, pricing.currency)
                    : pricing.estimated_min_price === pricing.estimated_max_price
                    ? formatPrice(pricing.estimated_min_price, pricing.currency)
                    : `${formatPrice(pricing.estimated_min_price, pricing.currency)} – ${formatPrice(pricing.estimated_max_price, pricing.currency)}`}
                </strong>
              </div>

              {/* الحالة */}
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  الحالة:
                </span>
                <span
                  style={{
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-semibold)",
                    color: "var(--color-success)",
                    marginTop: "0.375rem",
                    display: "block",
                  }}
                >
                  تمت موافقة العميل
                </span>
              </div>

              {/* تمت الموافقة بواسطة */}
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  تمت الموافقة بواسطة:
                </span>
                <strong
                  style={{
                    fontSize: "var(--font-size-sm)",
                    color: "var(--color-text-primary)",
                    marginTop: "0.375rem",
                    display: "block",
                  }}
                >
                  {pricing.customer_approved_by_name || customer?.full_name || "العميل"}
                </strong>
              </div>

              {/* تاريخ الموافقة */}
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  تاريخ الموافقة:
                </span>
                <span
                  style={{
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-medium)",
                    color: "var(--color-text-primary)",
                    marginTop: "0.375rem",
                    display: "block",
                  }}
                >
                  {pricing.customer_approved_at
                    ? `${new Date(pricing.customer_approved_at).toLocaleDateString("ar-EG", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                        timeZone: "Africa/Cairo",
                      })} — ${new Date(pricing.customer_approved_at).toLocaleTimeString("ar-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Africa/Cairo",
                      })}`
                    : "—"}
                </span>
              </div>

              {/* حالة الشحنة */}
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  حالة الشحنة:
                </span>
                <span
                  style={{
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-medium)",
                    color: "var(--color-text-primary)",
                    marginTop: "0.375rem",
                    display: "block",
                  }}
                >
                  بانتظار مراجعة الفاتورة
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
