"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { registerAction, resendConfirmationAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { PasswordStrength } from "@/components/auth/password-strength";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { runSafeServerAction } from "@/lib/ui/action-error";
import { routes } from "@/config/app";
import { validateRegisterForm } from "@/lib/validation/forms";

const initialState: ActionResult = { success: true };
const initialResendState: ActionResult = { success: true };

export function RegisterForm() {
  const toast = useToast();
  const safeRegisterAction = useCallback(
    async (prevState: ActionResult, formData: FormData): Promise<ActionResult> => {
      const outcome = await runSafeServerAction(
        () => registerAction(prevState, formData),
        { fallbackError: "تعذر إنشاء الحساب. يرجى المحاولة مرة أخرى." },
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
  const safeResendAction = useCallback(
    async (prevState: ActionResult, formData: FormData): Promise<ActionResult> => {
      const outcome = await runSafeServerAction(
        () => resendConfirmationAction(prevState, formData),
        { fallbackError: "تعذر إعادة إرسال رابط التفعيل. يرجى المحاولة مرة أخرى." },
      );
      if (!outcome.ok) {
        toast.error(outcome.error);
        return { success: false, error: outcome.error };
      }
      if (!outcome.data.success && outcome.data.error) {
        toast.error(outcome.data.error);
      } else if (outcome.data.success && outcome.data.message) {
        toast.success(outcome.data.message);
      }
      return outcome.data;
    },
    [toast],
  );
  const [state, formAction, isPending] = useActionState(safeRegisterAction, initialState);
  const [resendState, resendAction, isResending] = useActionState(
    safeResendAction,
    initialResendState,
  );

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"fullName" | "phone" | "email" | "password" | "confirmPassword" | "terms", string>>
  >({});
  const [clientError, setClientError] = useState<string | null>(null);

  // If email confirmation is required after successful registration
  if (state.success && (state.requiresEmailConfirmation || state.message)) {
    return (
      <div className="auth-status-card" role="status">
        <div className="auth-status-card__icon" aria-hidden="true">
          <DynamicIcon name="Mail" size={28} />
        </div>

        <h3 className="auth-status-card__title">تحقق من بريدك الإلكتروني</h3>

        {email && (
          <span className="auth-status-card__email-badge">{email}</span>
        )}

        <p className="auth-status-card__text">
          تم إنشاء حسابك بنجاح! لقد أرسلنا رابط تفعيل إلى بريدك الإلكتروني. يرجى الضغط على الرابط لتأكيد حسابك والبدء في استخدامه.
        </p>

        <p className="auth-status-card__text auth-status-card__hint">
          إذا لم تجد الرسالة في صندوق الوارد، يرجى التحقق من مجلد الرسائل غير المرغوب فيها (Spam).
        </p>

        {/* Resend feedback */}
        {!resendState.success && resendState.error && (
          <div className="login-form__error" style={{ width: "100%" }} role="alert">
            {resendState.error}
          </div>
        )}
        {resendState.success && resendState.message && (
          <div className="login-form__success" style={{ width: "100%" }} role="status">
            {resendState.message}
          </div>
        )}

        <div className="auth-status-card__actions">
          {email && (
            <form action={resendAction} style={{ width: "100%" }} noValidate>
              <input type="hidden" name="email" value={email} />
              <AuthSubmitButton
                id="resend-confirmation-btn"
                isLoading={isResending}
                loadingText="جارٍ إعادة الإرسال..."
              >
                إعادة إرسال رابط التفعيل
              </AuthSubmitButton>
            </form>
          )}

          <Link href={routes.login} className="auth-btn-secondary">
            الانتقال إلى تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const result = validateRegisterForm({
      fullName,
      phone,
      email,
      password,
      confirmPassword,
      terms,
    });
    if (!result.valid) {
      e.preventDefault();
      setFieldErrors(result.errors);
      const firstErr = result.errorList[0] || "يرجى تصحيح الحقول المطلوبة.";
      setClientError(firstErr);
      toast.error(firstErr);
      return;
    }
    setFieldErrors({});
    setClientError(null);
  };

  return (
    <form action={formAction} onSubmit={handleSubmit} className="login-form" noValidate>
      {/* Feedback messages */}
      {(!state.success && state.error) || clientError ? (
        <div className="login-form__error" role="alert">
          {clientError || state.error}
        </div>
      ) : null}

      {/* Full Name */}
      <div className="login-form__field">
        <label htmlFor="fullName" className="login-form__label">
          الاسم بالكامل
        </label>
        <input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          required
          disabled={isPending}
          placeholder="أدخل اسمك بالكامل"
          className="login-form__input"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (fieldErrors.fullName) setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.fullName)}
        />
        {fieldErrors.fullName && (
          <span className="input-group__error" role="alert">
            {fieldErrors.fullName}
          </span>
        )}
      </div>

      {/* Phone Number */}
      <div className="login-form__field">
        <label htmlFor="phone" className="login-form__label">
          رقم الموبايل
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          disabled={isPending}
          placeholder="01xxxxxxxxx"
          className="login-form__input"
          dir="ltr"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.phone)}
        />
        {fieldErrors.phone ? (
          <span className="input-group__error" role="alert">
            {fieldErrors.phone}
          </span>
        ) : (
          <span className="input-group__hint">
            رقم موبايل مصري مكون من 11 رقمًا (مثال: 01012345678)
          </span>
        )}
      </div>

      {/* Email */}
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
          placeholder="example@email.com"
          className="login-form__input"
          dir="ltr"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.email)}
        />
        {fieldErrors.email && (
          <span className="input-group__error" role="alert">
            {fieldErrors.email}
          </span>
        )}
      </div>

      {/* Password with Strength Meter */}
      <div className="login-form__field">
        <PasswordInput
          id="password"
          name="password"
          label="كلمة المرور"
          autoComplete="new-password"
          required
          disabled={isPending}
          placeholder="أنشئ كلمة مرور قوية"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
            if (clientError) setClientError(null);
          }}
          error={fieldErrors.password}
        />
        <PasswordStrength password={password} />
      </div>

      {/* Confirm Password */}
      <div className="login-form__field">
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          label="تأكيد كلمة المرور"
          autoComplete="new-password"
          required
          disabled={isPending}
          placeholder="أعد كتابة كلمة المرور"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }
            if (clientError) setClientError(null);
          }}
          error={fieldErrors.confirmPassword}
        />
      </div>

      {/* Terms & Conditions */}
      <div className="login-form__field">
        <label className="login-form__checkbox-label">
          <input
            type="checkbox"
            name="terms"
            required
            disabled={isPending}
            checked={terms}
            onChange={(e) => {
              setTerms(e.target.checked);
              if (fieldErrors.terms) setFieldErrors((prev) => ({ ...prev, terms: undefined }));
            }}
            className="login-form__checkbox"
          />
          <span>
            أوافق على{" "}
            <Link href={routes.terms} className="login-form__link login-form__link--highlight">
              الشروط والأحكام
            </Link>{" "}
            و
            <Link href={routes.privacy} className="login-form__link login-form__link--highlight">
              سياسة الخصوصية
            </Link>
            .
          </span>
        </label>
        {fieldErrors.terms && (
          <span className="input-group__error" role="alert">
            {fieldErrors.terms}
          </span>
        )}
      </div>

      {/* Submit Button */}
      <AuthSubmitButton
        id="register-submit-btn"
        isLoading={isPending}
        loadingText="جارٍ إنشاء الحساب..."
      >
        إنشاء حساب
      </AuthSubmitButton>

      {/* Login Footer */}
      <div className="login-form__footer">
        <span>لديك حساب بالفعل؟ </span>
        <Link href={routes.login} className="login-form__link login-form__link--highlight">
          تسجيل الدخول
        </Link>
      </div>
    </form>
  );
}

export default RegisterForm;
