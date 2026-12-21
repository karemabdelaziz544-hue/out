"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Send } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { COUNTRIES_AR } from "@/config/countries";
import { QUOTE_GOODS_TYPES, quotePageCopy } from "@/config/public-pages";
import {
  validateQuoteFormInput,
  type QuoteDirection,
  type QuoteFieldErrors,
} from "@/lib/quote/validation";
import {
  submitQuoteRequestAction,
  type QuoteActionResult,
} from "@/lib/quote/actions";
import { routes } from "@/config/app";

export function QuoteForm() {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [shipmentDirection, setShipmentDirection] =
    useState<QuoteDirection>("import");
  const [originCountry, setOriginCountry] = useState("");
  const [destinationPort, setDestinationPort] = useState("");
  const [goodsType, setGoodsType] = useState<string>(QUOTE_GOODS_TYPES[0]);
  const [approxWeightKg, setApproxWeightKg] = useState("");
  const [packagesCount, setPackagesCount] = useState("");
  const [goodsDescription, setGoodsDescription] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [fieldErrors, setFieldErrors] = useState<QuoteFieldErrors>({});
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<QuoteActionResult | null>(null);

  const clearFieldError = (field: keyof QuoteFieldErrors) => {
    setFieldErrors((prev) =>
      prev[field] ? { ...prev, [field]: undefined } : prev,
    );
  };

  const resetForm = () => {
    setShipmentDirection("import");
    setOriginCountry("");
    setDestinationPort("");
    setGoodsType(QUOTE_GOODS_TYPES[0]);
    setApproxWeightKg("");
    setPackagesCount("");
    setGoodsDescription("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setFieldErrors({});
    setErrorBanner(null);
    setConfirmation(null);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorBanner(null);

    const payload = {
      shipmentDirection,
      originCountry,
      destinationPort,
      goodsType,
      approxWeightKg: approxWeightKg || null,
      packagesCount: packagesCount || null,
      goodsDescription: goodsDescription || null,
      customerName,
      customerPhone,
      customerEmail: customerEmail || null,
    };

    const validation = validateQuoteFormInput(payload);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      const firstErr =
        validation.fieldErrors.shipmentDirection ||
        validation.fieldErrors.originCountry ||
        validation.fieldErrors.destinationPort ||
        validation.fieldErrors.goodsType ||
        validation.fieldErrors.approxWeightKg ||
        validation.fieldErrors.packagesCount ||
        validation.fieldErrors.goodsDescription ||
        validation.fieldErrors.customerName ||
        validation.fieldErrors.customerPhone ||
        validation.fieldErrors.customerEmail ||
        "يرجى مراجعة البيانات المدخلة.";
      setErrorBanner(firstErr);
      toast.error(firstErr);
      return;
    }

    setFieldErrors({});

    startTransition(async () => {
      try {
        const res = await submitQuoteRequestAction(payload);
        if (!res.success) {
          const msg =
            res.error || "تعذر إرسال طلب التسعيرة حاليًا. يرجى المحاولة مرة أخرى.";
          if (res.fieldErrors) setFieldErrors(res.fieldErrors);
          setErrorBanner(msg);
          toast.error(msg);
          return;
        }

        setConfirmation(res);
        toast.success(
          res.message ||
            "تم استلام طلب التسعيرة بنجاح وسيتواصل معك فريق OUT قريبًا.",
        );
      } catch (err) {
        const msg = formatActionErrorAr(
          err,
          "تعذر إرسال طلب التسعيرة حاليًا. يرجى المحاولة مرة أخرى.",
        );
        setErrorBanner(msg);
        toast.error(msg);
      }
    });
  };

  const { formCopy } = quotePageCopy;

  if (confirmation?.success && confirmation.referenceCode) {
    return (
      <div className="public-form-card public-quote-confirm" role="status">
        <div className="public-quote-confirm__icon" aria-hidden="true">
          <CheckCircle2 size={28} strokeWidth={2} />
        </div>
        <h2 className="public-form-card__title">تم استلام طلب التسعيرة بنجاح</h2>
        <p className="public-form-card__subtitle">
          {confirmation.message}
        </p>

        <div className="public-quote-confirm__ref-box">
          <span>رقم مرجع الطلب</span>
          <strong dir="ltr">{confirmation.referenceCode}</strong>
        </div>

        {confirmation.summary && (
          <div className="public-quote-confirm__summary">
            <div>
              <span>نوع الشحنة:</span>{" "}
              <strong>{confirmation.summary.directionLabel}</strong>
            </div>
            <div>
              <span>المسار:</span>{" "}
              <strong>
                {confirmation.summary.originCountry} ←{" "}
                {confirmation.summary.destinationPort}
              </strong>
            </div>
            <div>
              <span>نوع البضاعة:</span>{" "}
              <strong>{confirmation.summary.goodsType}</strong>
            </div>
            <div>
              <span>الاسم:</span>{" "}
              <strong>{confirmation.summary.customerName}</strong>
            </div>
            <div>
              <span>رقم التليفون:</span>{" "}
              <strong dir="ltr">{confirmation.summary.customerPhone}</strong>
            </div>
          </div>
        )}

        <div className="public-quote-confirm__actions">
          <button
            type="button"
            onClick={resetForm}
            className="landing-cta landing-cta--primary public-form__submit"
          >
            تقديم طلب تسعيرة آخر
          </button>
          <Link href={routes.track} className="public-service-block__cta">
            تتبع شحنة
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="public-form-card public-quote-wrap" data-reveal="">
      <div className="public-form-card__head">
        <h2 className="public-form-card__title">{formCopy.title}</h2>
        <p className="public-form-card__subtitle">{formCopy.subtitle}</p>
      </div>

      {errorBanner && (
        <div role="alert" className="public-form-alert public-form-alert--error">
          <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="public-form">
        {/* 1. Direction: import / export */}
        <div className="public-field">
          <span className="public-label">{formCopy.directionLabel} *</span>
          <div
            className="public-direction-group"
            role="radiogroup"
            aria-label={formCopy.directionLabel}
          >
            {(
              [
                { value: "import", label: formCopy.importLabel },
                { value: "export", label: formCopy.exportLabel },
              ] as const
            ).map((opt) => {
              const selected = shipmentDirection === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isPending}
                  onClick={() => {
                    setShipmentDirection(opt.value);
                    clearFieldError("shipmentDirection");
                  }}
                  className={
                    selected
                      ? "public-direction-option public-direction-option--active"
                      : "public-direction-option"
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {fieldErrors.shipmentDirection && (
            <span className="public-field-error" role="alert">
              {fieldErrors.shipmentDirection}
            </span>
          )}
        </div>

        {/* 2 & 3. Origin country & destination port */}
        <div className="public-form__row">
          <div className="public-field">
            <label htmlFor="quote-origin" className="public-label">
              {formCopy.originCountryLabel} *
            </label>
            <input
              id="quote-origin"
              name="originCountry"
              type="text"
              list="quote-countries-list"
              className="public-input"
              value={originCountry}
              onChange={(e) => {
                setOriginCountry(e.target.value);
                clearFieldError("originCountry");
              }}
              placeholder="مثال: الصين"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.originCountry)}
              required
            />
            <datalist id="quote-countries-list">
              {COUNTRIES_AR.map((c) => (
                <option key={c.code} value={c.nameAr} />
              ))}
            </datalist>
            {fieldErrors.originCountry && (
              <span className="public-field-error" role="alert">
                {fieldErrors.originCountry}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="quote-port" className="public-label">
              {formCopy.destinationPortLabel} *
            </label>
            <input
              id="quote-port"
              name="destinationPort"
              type="text"
              className="public-input"
              value={destinationPort}
              onChange={(e) => {
                setDestinationPort(e.target.value);
                clearFieldError("destinationPort");
              }}
              placeholder="مثال: ميناء الإسكندرية"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.destinationPort)}
              required
            />
            {fieldErrors.destinationPort && (
              <span className="public-field-error" role="alert">
                {fieldErrors.destinationPort}
              </span>
            )}
          </div>
        </div>

        {/* 4, 5, 6. Goods type, approximate weight, packages count */}
        <div className="public-form__row public-form__row--3">
          <div className="public-field">
            <label htmlFor="quote-goods-type" className="public-label">
              {formCopy.goodsTypeLabel} *
            </label>
            <select
              id="quote-goods-type"
              name="goodsType"
              className="public-input"
              value={goodsType}
              onChange={(e) => {
                setGoodsType(e.target.value);
                clearFieldError("goodsType");
              }}
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.goodsType)}
            >
              {QUOTE_GOODS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {fieldErrors.goodsType && (
              <span className="public-field-error" role="alert">
                {fieldErrors.goodsType}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="quote-weight" className="public-label">
              {formCopy.approxWeightLabel}
            </label>
            <input
              id="quote-weight"
              name="approxWeightKg"
              type="number"
              min="0.01"
              step="any"
              inputMode="decimal"
              dir="ltr"
              className="public-input public-input--ltr"
              value={approxWeightKg}
              onChange={(e) => {
                setApproxWeightKg(e.target.value);
                clearFieldError("approxWeightKg");
              }}
              placeholder="مثال: 1500"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.approxWeightKg)}
            />
            {fieldErrors.approxWeightKg && (
              <span className="public-field-error" role="alert">
                {fieldErrors.approxWeightKg}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="quote-packages" className="public-label">
              {formCopy.packagesCountLabel}
            </label>
            <input
              id="quote-packages"
              name="packagesCount"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              dir="ltr"
              className="public-input public-input--ltr"
              value={packagesCount}
              onChange={(e) => {
                setPackagesCount(e.target.value);
                clearFieldError("packagesCount");
              }}
              placeholder="مثال: 40"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.packagesCount)}
            />
            {fieldErrors.packagesCount && (
              <span className="public-field-error" role="alert">
                {fieldErrors.packagesCount}
              </span>
            )}
          </div>
        </div>

        {/* 7. Goods description */}
        <div className="public-field">
          <label htmlFor="quote-description" className="public-label">
            {formCopy.goodsDescriptionLabel}
          </label>
          <textarea
            id="quote-description"
            name="goodsDescription"
            rows={4}
            className="public-textarea"
            value={goodsDescription}
            onChange={(e) => {
              setGoodsDescription(e.target.value);
              clearFieldError("goodsDescription");
            }}
            placeholder="اذكر تفاصيل البضاعة أو نوع الحاوية أو أي ملاحظات إضافية..."
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.goodsDescription)}
          />
          {fieldErrors.goodsDescription && (
            <span className="public-field-error" role="alert">
              {fieldErrors.goodsDescription}
            </span>
          )}
        </div>

        {/* 8, 9, 10. Name, phone, email */}
        <div className="public-form__row public-form__row--3">
          <div className="public-field">
            <label htmlFor="quote-name" className="public-label">
              {formCopy.nameLabel} *
            </label>
            <input
              id="quote-name"
              name="customerName"
              type="text"
              autoComplete="name"
              className="public-input"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                clearFieldError("customerName");
              }}
              placeholder="الاسم بالكامل"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.customerName)}
              required
            />
            {fieldErrors.customerName && (
              <span className="public-field-error" role="alert">
                {fieldErrors.customerName}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="quote-phone" className="public-label">
              {formCopy.phoneLabel} *
            </label>
            <input
              id="quote-phone"
              name="customerPhone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              className="public-input public-input--ltr"
              value={customerPhone}
              onChange={(e) => {
                setCustomerPhone(e.target.value);
                clearFieldError("customerPhone");
              }}
              placeholder="010xxxxxxxx"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.customerPhone)}
              required
            />
            {fieldErrors.customerPhone && (
              <span className="public-field-error" role="alert">
                {fieldErrors.customerPhone}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="quote-email" className="public-label">
              {formCopy.emailLabel}
            </label>
            <input
              id="quote-email"
              name="customerEmail"
              type="email"
              autoComplete="email"
              dir="ltr"
              className="public-input public-input--ltr"
              value={customerEmail}
              onChange={(e) => {
                setCustomerEmail(e.target.value);
                clearFieldError("customerEmail");
              }}
              placeholder="name@company.com"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.customerEmail)}
            />
            {fieldErrors.customerEmail && (
              <span className="public-field-error" role="alert">
                {fieldErrors.customerEmail}
              </span>
            )}
          </div>
        </div>

        <div className="public-form__actions">
          <button
            type="submit"
            disabled={isPending}
            className="landing-cta landing-cta--primary public-form__submit"
          >
            <Send size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              {isPending ? formCopy.submittingLabel : formCopy.submitLabel}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
