"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Send } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import {
  CONTACT_SHIPMENT_TYPES,
  validateContactFormInput,
  type ContactFieldErrors,
} from "@/lib/contact/validation";
import { submitContactMessageAction } from "@/lib/contact/actions";
import {
  contactInfo,
  getWhatsAppUrl,
  type ContactInfoConfig,
} from "@/lib/public/contact-info";
import { contactPageCopy } from "@/config/public-pages";

export interface ContactFormProps {
  contact?: ContactInfoConfig;
}

export function ContactForm({ contact = contactInfo }: ContactFormProps) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [shipmentType, setShipmentType] = useState("");
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
    isSubmitError?: boolean;
  } | null>(null);

  const whatsappUrl = getWhatsAppUrl(contact);
  const { formCopy } = contactPageCopy;

  const clearFieldError = (field: keyof ContactFieldErrors) => {
    setFieldErrors((prev) =>
      prev[field] ? { ...prev, [field]: undefined } : prev,
    );
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const validation = validateContactFormInput({
      name,
      phone,
      email,
      shipmentType,
      message,
    });

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      const firstErr =
        validation.fieldErrors.name ||
        validation.fieldErrors.phone ||
        validation.fieldErrors.email ||
        validation.fieldErrors.shipmentType ||
        validation.fieldErrors.message ||
        "يرجى مراجعة البيانات المدخلة.";
      setFeedback({ type: "error", text: firstErr, isSubmitError: false });
      toast.error(firstErr);
      return;
    }

    setFieldErrors({});

    startTransition(async () => {
      try {
        const res = await submitContactMessageAction({
          name,
          phone,
          email,
          shipmentType,
          message,
        });

        if (!res.success) {
          const msg = res.error || formCopy.errorMessage;
          if (res.fieldErrors) setFieldErrors(res.fieldErrors);
          setFeedback({ type: "error", text: msg, isSubmitError: true });
          toast.error(msg);
          return;
        }

        const successMsg = res.message || formCopy.successMessage;
        setFeedback({ type: "success", text: successMsg });
        toast.success(successMsg);
        setName("");
        setPhone("");
        setEmail("");
        setShipmentType("");
        setMessage("");
      } catch (err) {
        const msg = formatActionErrorAr(err, formCopy.errorMessage);
        setFeedback({ type: "error", text: msg, isSubmitError: true });
        toast.error(msg);
      }
    });
  };

  const responseNote = contact.workingHours?.trim()
    ? `${formCopy.responseTimePrefix} ${contact.workingHours.trim()}`
    : formCopy.responseTimeFallback;

  return (
    <div className="public-form-card" data-reveal="">
      <div className="public-form-card__head">
        <h2 className="public-form-card__title">{formCopy.title}</h2>
        <p className="public-form-card__subtitle">{formCopy.subtitle}</p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "success"
              ? "public-form-alert public-form-alert--success"
              : "public-form-alert public-form-alert--error"
          }
        >
          {feedback.type === "success" ? (
            <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
          ) : (
            <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
          )}
          <span>
            {feedback.text}
            {feedback.isSubmitError && whatsappUrl && (
              <>
                {" "}
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="public-legal-link"
                >
                  {formCopy.errorWhatsappSuffix}
                </a>
              </>
            )}
          </span>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="public-form">
        <div className="public-form__row">
          <div className="public-field">
            <label htmlFor="contact-name" className="public-label">
              {formCopy.nameLabel} *
            </label>
            <input
              id="contact-name"
              name="name"
              type="text"
              autoComplete="name"
              className="public-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearFieldError("name");
              }}
              placeholder={formCopy.namePlaceholder}
              disabled={isPending}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "contact-name-error" : undefined}
              required
            />
            {fieldErrors.name && (
              <span
                id="contact-name-error"
                className="public-field-error"
                role="alert"
              >
                {fieldErrors.name}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="contact-phone" className="public-label">
              {formCopy.phoneLabel} *
            </label>
            <input
              id="contact-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              className="public-input public-input--ltr"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                clearFieldError("phone");
              }}
              placeholder={formCopy.phonePlaceholder}
              disabled={isPending}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={fieldErrors.phone ? "contact-phone-error" : undefined}
              required
            />
            {fieldErrors.phone && (
              <span
                id="contact-phone-error"
                className="public-field-error"
                role="alert"
              >
                {fieldErrors.phone}
              </span>
            )}
          </div>
        </div>

        <div className="public-form__row">
          <div className="public-field">
            <label htmlFor="contact-email" className="public-label">
              {formCopy.emailLabel}
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              className="public-input public-input--ltr"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
              placeholder={formCopy.emailPlaceholder}
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "contact-email-error" : undefined}
            />
            {fieldErrors.email && (
              <span
                id="contact-email-error"
                className="public-field-error"
                role="alert"
              >
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="public-field">
            <label htmlFor="contact-shipment-type" className="public-label">
              {formCopy.shipmentTypeLabel} *
            </label>
            <select
              id="contact-shipment-type"
              name="shipmentType"
              className="public-input public-select"
              value={shipmentType}
              onChange={(e) => {
                setShipmentType(e.target.value);
                clearFieldError("shipmentType");
              }}
              disabled={isPending}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.shipmentType)}
              aria-describedby={
                fieldErrors.shipmentType
                  ? "contact-shipment-type-error"
                  : undefined
              }
              required
            >
              <option value="">{formCopy.shipmentTypePlaceholder}</option>
              {CONTACT_SHIPMENT_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            {fieldErrors.shipmentType && (
              <span
                id="contact-shipment-type-error"
                className="public-field-error"
                role="alert"
              >
                {fieldErrors.shipmentType}
              </span>
            )}
          </div>
        </div>

        <div className="public-field">
          <label htmlFor="contact-message" className="public-label">
            {formCopy.messageLabel} *
          </label>
          <textarea
            id="contact-message"
            name="message"
            rows={5}
            className="public-textarea"
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              clearFieldError("message");
            }}
            placeholder={formCopy.messagePlaceholder}
            disabled={isPending}
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.message)}
            aria-describedby={fieldErrors.message ? "contact-message-error" : undefined}
            required
          />
          {fieldErrors.message && (
            <span
              id="contact-message-error"
              className="public-field-error"
              role="alert"
            >
              {fieldErrors.message}
            </span>
          )}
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

        <p className="public-form__note">{responseNote}</p>
      </form>
    </div>
  );
}
