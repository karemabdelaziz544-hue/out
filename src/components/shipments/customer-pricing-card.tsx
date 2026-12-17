"use client";

/**
 * Customer Pricing Card Component
 *
 * Handles customer interaction with price proposals:
 *  - Initial estimate view ('price_proposed'): Approve or Request Negotiation
 *  - Negotiation state view ('negotiation'): Waiting for contact & final price
 *  - Final agreed price view ('price_agreed'): Approve final price
 *  - Approved state view ('awaiting_invoice_review'): Status confirmation
 */

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DynamicIcon } from "@/components/ui/icon";
import { Button, StageSectionSkeleton } from "@/components/ui";
import {
  customerApproveEstimateAction,
  customerRequestNegotiationAction,
  customerApproveFinalPriceAction,
} from "@/lib/shipments/pricing-actions";
import type { Shipment, ShipmentPricing } from "@/types";

interface CustomerPricingCardProps {
  shipment: Shipment;
  pricing: ShipmentPricing | null;
  isLoading?: boolean;
}

export function CustomerPricingCard({
  shipment,
  pricing,
  isLoading = false,
}: CustomerPricingCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyAction, setBusyAction] = useState<
    "approve_estimate" | "request_negotiation" | "approve_final_price" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (isLoading) {
    return <StageSectionSkeleton />;
  }

  if (!pricing && shipment.status !== "awaiting_pricing") {
    return null;
  }

  const isWorking = isPending || busyAction !== null;

  const formatPrice = (val?: number | null, curr = "جنيه") => {
    if (val === undefined || val === null) return "—";
    return `${val.toLocaleString("ar-EG")} ${curr === "EGP" ? "جنيه" : curr}`;
  };

  const handleApproveEstimate = () => {
    if (!pricing || isWorking) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyAction("approve_estimate");

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("expected_pricing_updated_at", pricing.updated_at);

    startTransition(async () => {
      try {
        const res = await customerApproveEstimateAction(formData);
        if (res.success) {
          setSuccessMessage(res.message || "تم اعتماد السعر بنجاح.");
          router.refresh();
        } else {
          setErrorMessage(res.error || "تعذر اعتماد السعر.");
        }
      } catch {
        setErrorMessage("حدث خطأ غير متوقع أثناء اعتماد السعر.");
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleRequestNegotiation = () => {
    if (isWorking) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyAction("request_negotiation");

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);

    startTransition(async () => {
      try {
        const res = await customerRequestNegotiationAction(formData);
        if (res.success) {
          setSuccessMessage(res.message || "تم إرسال طلب التفاوض بنجاح.");
          router.refresh();
        } else {
          setErrorMessage(res.error || "تعذر إرسال طلب التفاوض.");
        }
      } catch {
        setErrorMessage("حدث خطأ غير متوقع أثناء إرسال طلب التفاوض.");
      } finally {
        setBusyAction(null);
      }
    });
  };

  const handleApproveFinalPrice = () => {
    if (!pricing || pricing.final_price === null || isWorking) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyAction("approve_final_price");

    const formData = new FormData();
    formData.append("shipment_id", shipment.id);
    formData.append("expected_final_price", String(pricing.final_price));

    startTransition(async () => {
      try {
        const res = await customerApproveFinalPriceAction(formData);
        if (res.success) {
          setSuccessMessage(res.message || "تم اعتماد السعر النهائي بنجاح.");
          router.refresh();
        } else {
          setErrorMessage(res.error || "تعذر اعتماد السعر النهائي.");
        }
      } catch {
        setErrorMessage("حدث خطأ غير متوقع أثناء اعتماد السعر النهائي.");
      } finally {
        setBusyAction(null);
      }
    });
  };

  // State 1: Awaiting Admin Pricing
  if (shipment.status === "awaiting_pricing" || !pricing) {
    return (
      <div
        className="card"
        style={{
          padding: "1.5rem",
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-warning-bg)",
              color: "var(--color-warning)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DynamicIcon name="Clock" size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: "var(--font-size-base)", fontWeight: "var(--font-weight-semibold)", margin: 0 }}>
              طلب التسعير قيد المراجعة
            </h3>
            <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", margin: "0.25rem 0 0" }}>
              يقوم فريق العمل بمراجعة تفاصيل الشحنة والفاتورة المبدئية لتقديم التقدير المناسب لسعر خدمة التخليص.
            </p>
          </div>
        </div>
      </div>
    );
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
          gap: "0.75rem",
          marginBottom: "1.25rem",
          borderBottom: "1px solid var(--color-border)",
          paddingBottom: "0.75rem",
        }}
      >
        <div
          style={{
            width: "40px",
            height: "40px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-accent-subtle)",
            color: "var(--color-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <DynamicIcon name="Coins" size={22} />
        </div>
        <div>
          <h2
            style={{
              fontSize: "var(--font-size-lg)",
              fontWeight: "var(--font-weight-semibold)",
              margin: 0,
              color: "var(--color-text-primary)",
            }}
          >
            {shipment.status === "price_agreed"
              ? "السعر النهائي المتفق عليه"
              : ["awaiting_invoice_review", "invoice_revision_required", "invoice_approved"].includes(shipment.status)
              ? "سعر خدمة التخليص المعتمد"
              : "عرض السعر المبدئي لخدمة التخليص"}
          </h2>
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
            تقدير تكلفة خدمة التخليص الجمركي المقدمة من OUT
          </span>
        </div>
      </div>

      {/* Notifications */}
      {errorMessage && (
        <div
          className="customers-error-banner"
          style={{ marginBottom: "1.25rem" }}
          role="alert"
        >
          <DynamicIcon name="AlertCircle" size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          style={{
            marginBottom: "1.25rem",
            padding: "0.875rem 1rem",
            backgroundColor: "var(--color-success-bg)",
            border: "1px solid var(--color-success-border)",
            borderRadius: "var(--radius-md)",
            color: "var(--color-success)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "var(--font-size-sm)",
            fontWeight: "var(--font-weight-medium)",
          }}
        >
          <DynamicIcon name="CheckCircle" size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* State A: price_proposed (Initial Estimate) */}
      {shipment.status === "price_proposed" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div
            style={{
              padding: "1.25rem",
              backgroundColor: "var(--color-surface-raised)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-border)",
            }}
          >
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)", display: "block" }}>
              التقدير المبدئي لخدمة التخليص
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: "0.75rem", marginTop: "0.375rem" }}>
              <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)" }}>من</span>
              <strong style={{ fontSize: "var(--font-size-2xl)", color: "var(--color-text-primary)" }}>
                {formatPrice(pricing.estimated_min_price, pricing.currency)}
              </strong>
              <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)" }}>إلى</span>
              <strong style={{ fontSize: "var(--font-size-2xl)", color: "var(--color-text-primary)" }}>
                {formatPrice(pricing.estimated_max_price, pricing.currency)}
              </strong>
            </div>

            <div
              style={{
                marginTop: "1rem",
                padding: "0.75rem",
                backgroundColor: "var(--color-surface)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-secondary)",
                lineHeight: 1.6,
              }}
            >
              <p style={{ margin: "0 0 0.375rem" }}>
                💡 <strong>ملاحظة هامة:</strong> هذا تقدير مبدئي لسعر خدمة التخليص وقد يتغير حسب تفاصيل وإجراءات الشحنة الفعلية.
              </p>
              <p style={{ margin: 0 }}>
                السعر المقدم يمثل أتعاب وخدمة التخليص من OUT، ولا يشمل بالضرورة الضرائب الحكومية، الرسوم الجمركية، أو رسوم الموانئ.
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="ship-row--tight ship-row--wrap">
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleApproveEstimate}
              isLoading={busyAction === "approve_estimate"}
              disabled={isWorking}
            >
              <DynamicIcon name="Check" size={16} />
              <span>{busyAction === "approve_estimate" ? "جاري الاعتماد..." : "موافق على التسعير"}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleRequestNegotiation}
              isLoading={busyAction === "request_negotiation"}
              disabled={isWorking}
            >
              <DynamicIcon name="MessageSquare" size={16} />
              <span>{busyAction === "request_negotiation" ? "جاري الإرسال..." : "أريد التفاوض"}</span>
            </Button>
          </div>
        </div>
      )}

      {/* State B: negotiation (Negotiation requested) */}
      {shipment.status === "negotiation" && (
        <div
          style={{
            padding: "1.25rem",
            backgroundColor: "var(--color-orange-bg)",
            border: "1px solid var(--color-orange-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
          }}
        >
          <div style={{ color: "var(--color-orange)", marginTop: "2px" }}>
            <DynamicIcon name="Clock" size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-semibold)", margin: 0, color: "var(--color-orange)" }}>
              طلب التفاوض قيد المراجعة والتواصل
            </h3>
            <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", margin: "0.375rem 0 0", lineHeight: 1.6 }}>
              تم تسجيل رغبتك في التفاوض على السعر. سيقوم فريق العمل بالتواصل معك للاتفاق على السعر النهائي المناسب، وتحديده في النظام لموافقتك.
            </p>
          </div>
        </div>
      )}

      {/* State C: price_agreed (Final Proposed Price) */}
      {shipment.status === "price_agreed" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div
            style={{
              padding: "1.25rem",
              backgroundColor: "var(--color-accent-subtle)",
              border: "1px solid var(--color-accent-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
              السعر النهائي المتفق عليه لخدمة التخليص
            </span>
            <div style={{ marginTop: "0.375rem" }}>
              <strong style={{ fontSize: "var(--font-size-3xl)", color: "var(--color-text-primary)" }}>
                {formatPrice(pricing.final_price, pricing.currency)}
              </strong>
            </div>

            <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", margin: "0.75rem 0 0", lineHeight: 1.6 }}>
              تم تحديد السعر النهائي بعد التواصل معك. يرجى مراجعة السعر والموافقة عليه للمتابعة والبدء في مراجعة الفاتورة المبدئية.
            </p>
          </div>

          <div>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleApproveFinalPrice}
              isLoading={busyAction === "approve_final_price"}
              disabled={isWorking}
            >
              <DynamicIcon name="Check" size={16} />
              <span>{busyAction === "approve_final_price" ? "جاري الاعتماد..." : "موافق على التسعير"}</span>
            </Button>
          </div>
        </div>
      )}

      {/* State D: pricing approved (awaiting_invoice_review, invoice_revision_required, invoice_approved) */}
      {["awaiting_invoice_review", "invoice_revision_required", "invoice_approved"].includes(shipment.status) && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div
            style={{
              padding: "1.5rem",
              backgroundColor: "var(--color-success-bg)",
              border: "1px solid var(--color-success-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            {/* Approval Confirmation Header */}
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
                    تمت الموافقة على التسعير ✅
                  </h3>
                  <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                    تم تسجيل موافقتك على التسعير بنجاح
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
                معتمد
              </span>
            </div>

            {/* Approved Pricing Details Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "1.25rem",
                marginBottom: "1.25rem",
              }}
            >
              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  السعر المتفق عليه:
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

              <div>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", display: "block" }}>
                  حالة الشحنة الحالية:
                </span>
                <span
                  style={{
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-semibold)",
                    color: "var(--color-text-primary)",
                    marginTop: "0.375rem",
                    display: "block",
                  }}
                >
                  بانتظار مراجعة الفاتورة
                </span>
              </div>
            </div>

            {/* Next Step Box */}
            <div
              style={{
                padding: "0.875rem 1rem",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-success-border)",
                borderRadius: "var(--radius-sm)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div style={{ color: "var(--color-warning)", flexShrink: 0 }}>
                <DynamicIcon name="Clock" size={18} />
              </div>
              <div>
                <strong style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)", display: "block" }}>
                  الخطوة التالية:
                </strong>
                <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" }}>
                  جاري مراجعة الفاتورة المبدئية من فريق OUT.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
