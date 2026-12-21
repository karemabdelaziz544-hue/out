"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { forgotPasswordAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { runSafeServerAction } from "@/lib/ui/action-error";
import { routes } from "@/config/app";
import { validateForgotPasswordForm } from "@/lib/validation/forms";

const initialState: ActionResult = { success: true };

export function ForgotPasswordForm() {
  const toast = useToast();
  const safeForgotAction = useCallback(
    async (prevState: ActionResult, formData: FormData): Promise<ActionResult> => {
      const outcome = await runSafeServerAction(
        () => forgotPasswordAction(prevState, formData),
        { fallbackError: "تعذر إرسال رابط الاستعادة. يرجى المحاولة مرة أخرى." },
      );
      if (!outcome.ok) {
        toast.error(outcome.error);
        return { success: false, error: outcome.error };
      }
      if (!outcome.data.success && outcome.data.error) {
        toast.error(outcome.data.error);
      }
      return outcome.data;
    },
    [toast],
  );
  const [state, formAction, isPending] = useActionState(safeForgotAction, initialState);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [dismissSuccess, setDismissSuccess] = useState(false);

  // If request succeeded, show the neutral status card
  if (state.success && state.message && !dismissSuccess) {
    return (
      <div className="auth-status-card" role="status">
        <div className="auth-status-card__icon" aria-hidden="true">
          <DynamicIcon name="Mail" size={28} />
        </div>

        <h3 className="auth-status-card__title">تم إرسال رابط الاستعادة</h3>

        {email && (
          <span className="auth-status-card__email-badge">{email}</span>
        )}

        <p className="auth-status-card__text">
          {state.message}
        </p>

        <p className="auth-status-card__text auth-status-card__hint">
          يرجى التحقق من صندوق الوارد ومجلد الرسائل غير المرغوب فيها (Spam). رابط الاستعادة صالح للاستخدام مرة واحدة فقط.
        </p>

        <div className="auth-status-card__actions">
          <Link href={routes.login} className="login-form__submit" style={{ textDecoration: "none" }}>
            العودة إلى تسجيل الدخول
          </Link>

          <button
            type="button"
            onClick={() => setDismissSuccess(true)}
            className="auth-btn-secondary"
          >
            إرسال رابط إلى بريد آخر
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const result = validateForgotPasswordForm({ email });
    if (!result.valid) {
      e.preventDefault();
      const msg = result.errors.email || "يرجى إدخال بريد إلكتروني صحيح.";
      setEmailError(msg);
      toast.error(msg);
      return;
    }
    setEmailError(null);
  };

  return (
    <form action={formAction} onSubmit={handleSubmit} className="login-form" noValidate>
      {/* Error Message */}
      {((!state.success && state.error) || emailError) && (
        <div className="login-form__error" role="alert">
          {emailError || state.error}
        </div>
      )}

      {/* Email Field */}
      <div className="login-form__field">
        <label htmlFor="email" className="login-form__label">
          البريد الإلكتروني
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          placeholder="أدخل بريدك الإلكتروني"
          className="login-form__input"
          dir="ltr"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError(null);
          }}
          aria-invalid={Boolean(emailError)}
        />
      </div>

      {/* Submit Button */}
      <AuthSubmitButton
        id="forgot-password-submit-btn"
        isLoading={isPending}
        loadingText="جارٍ الإرسال..."
      >
        إرسال رابط إعادة تعيين كلمة المرور
      </AuthSubmitButton>

      {/* Back to Login */}
      <div className="login-form__footer">
        <Link href={routes.login} className="login-form__link login-form__link--highlight">
          العودة إلى تسجيل الدخول
        </Link>
      </div>
    </form>
  );
}

export default ForgotPasswordForm;
