"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Send } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import {
  validateContactFormInput,
  type ContactFieldErrors,
} from "@/lib/contact/validation";
import { submitContactMessageAction } from "@/lib/contact/actions";
import { contactPageCopy } from "@/config/public-pages";

export function ContactForm() {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
      subject,
      message,
    });

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      const firstErr =
        validation.fieldErrors.name ||
        validation.fieldErrors.phone ||
        validation.fieldErrors.email ||
        validation.fieldErrors.subject ||
        validation.fieldErrors.message ||
        "يرجى مراجعة البيانات المدخلة.";
      setFeedback({ type: "error", text: firstErr });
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
          subject,
          message,
        });

        if (!res.success) {
          const msg = res.error || "تعذر إرسال رسالتك حاليًا. يرجى المحاولة مرة أخرى.";
          if (res.fieldErrors) setFieldErrors(res.fieldErrors);
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
          return;
        }

        const successMsg =
          res.message || "تم إرسال رسالتك بنجاح. سيتواصل معك فريق OUT قريبًا.";
        setFeedback({ type: "success", text: successMsg });
        toast.success(successMsg);
        setName("");
        setPhone("");
        setEmail("");
        setSubject("");
        setMessage("");
      } catch (err) {
        const msg = formatActionErrorAr(
          err,
          "تعذر إرسال رسالتك حاليًا. يرجى المحاولة مرة أخرى.",
        );
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  };

  const { formCopy } = contactPageCopy;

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
          <span>{feedback.text}</span>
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
              placeholder="الاسم بالكامل"
              disabled={isPending}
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
              placeholder="010xxxxxxxx"
              disabled={isPending}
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
              placeholder="name@company.com"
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
            <label htmlFor="contact-subject" className="public-label">
              {formCopy.subjectLabel}
            </label>
            <input
              id="contact-subject"
              name="subject"
              type="text"
              className="public-input"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                clearFieldError("subject");
              }}
              placeholder="مثال: استفسار عن تخليص حاوية"
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.subject)}
              aria-describedby={fieldErrors.subject ? "contact-subject-error" : undefined}
            />
            {fieldErrors.subject && (
              <span
                id="contact-subject-error"
                className="public-field-error"
                role="alert"
              >
                {fieldErrors.subject}
              </span>
            )}
          </div>
        </div>

        <div className="public-field">
          <label htmlFor="contact-message" className="public-label">
            {formCopy.messageLabel}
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
            placeholder="اكتب تفاصيل شحنتك أو سؤالك..."
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.message)}
            aria-describedby={fieldErrors.message ? "contact-message-error" : undefined}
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
      </form>
    </div>
  );
}
