"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { loginAction, resendConfirmationAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { PasswordInput } from "@/components/auth/password-input";
import { AppShellDashboardSkeleton } from "@/components/ui/skeleton";
import { triggerNavigationProgress } from "@/components/ui/navigation-progress";
import { routes } from "@/config/app";
import { validateLoginForm } from "@/lib/validation/forms";

const initialState: ActionResult = { success: true };

export function LoginForm() {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);
  const [isResending, startResendTransition] = useTransition();

  useEffect(() => {
    if (state.success && state.redirectTo) {
      const target = state.redirectTo;
      triggerNavigationProgress();
      const frame = requestAnimationFrame(() => {
        setIsRedirecting(true);
        router.replace(target);
        router.refresh();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [state.success, state.redirectTo, router]);

  const searchParams = useSearchParams();
  const resetSuccess = searchParams.get("reset") === "success";
  const confirmedSuccess = searchParams.get("confirmed") === "true";
  const urlError = searchParams.get("error");
  const redirectParam = searchParams.get("redirect");

  const isUnconfirmedError =
    state.error?.includes("تأكيد بريدك الإلكتروني") ||
    urlError?.includes("تأكيد");

  const handleResendConfirmation = () => {
    if (!email) return;
    setResendFeedback(null);
    startResendTransition(async () => {
      const fd = new FormData();
      fd.append("email", email);
      const res = await resendConfirmationAction({ success: true }, fd);
      setResendFeedback(res.error || res.message || null);
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const result = validateLoginForm({ email, password });
    if (!result.valid) {
      e.preventDefault();
      setFieldErrors(result.errors);
      return;
    }
    setFieldErrors({});
  };

  const showTransitionSkeleton = isRedirecting || Boolean(state.success && state.redirectTo);

  return (
    <>
      {showTransitionSkeleton && (
        <div className="login-transition-overlay">
          <AppShellDashboardSkeleton />
        </div>
      )}
      <form action={formAction} onSubmit={handleSubmit} className="login-form" noValidate>
      {redirectParam && (
        <input type="hidden" name="redirect" value={redirectParam} />
      )}

      {/* Success banner if redirected after password reset */}
      {resetSuccess && (
        <div className="login-form__success" role="status">
          تم تحديث كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.
        </div>
      )}

      {/* Success banner if redirected after email confirmation */}
      {confirmedSuccess && (
        <div className="login-form__success" role="status">
          تم تأكيد بريدك الإلكتروني بنجاح! يمكنك الآن تسجيل الدخول إلى حسابك.
        </div>
      )}

      {/* Error Message */}
      {(!state.success && state.error) || urlError ? (
        <div className="login-form__error" role="alert">
          <div>{state.error || urlError}</div>
          {isUnconfirmedError && email && (
            <div className="login-form__error-divider">
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={isResending}
                className="login-form__link login-form__link--highlight login-form__resend-btn"
              >
                {isResending ? "جارٍ إرسال الرابط..." : "إعادة إرسال رابط التأكيد إلى بريدك"}
              </button>
              {resendFeedback && (
                <div className="login-form__resend-feedback">
                  {resendFeedback}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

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
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          placeholder="أدخل بريدك الإلكتروني"
          className="login-form__input"
          aria-invalid={Boolean(fieldErrors.email)}
          dir="ltr"
        />
        {fieldErrors.email && (
          <span className="input-group__error" role="alert">
            {fieldErrors.email}
          </span>
        )}
      </div>

      {/* Password with Show/Hide toggle */}
      <div className="login-form__field">
        <PasswordInput
          id="password"
          name="password"
          label="كلمة المرور"
          autoComplete="current-password"
          required
          disabled={isPending}
          placeholder="أدخل كلمة المرور"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={fieldErrors.password}
        />
      </div>

      {/* Remember me & Forgot password */}
      <div className="login-form__meta">
        <label className="login-form__checkbox-label">
          <input
            type="checkbox"
            name="rememberMe"
            disabled={isPending}
            className="login-form__checkbox"
          />
          <span>تذكرني</span>
        </label>

        <Link
          href={routes.forgotPassword}
          className="login-form__link"
        >
          هل نسيت كلمة المرور؟
        </Link>
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={isPending}
        className="login-form__submit"
        id="login-submit-btn"
      >
        {isPending ? (
          <>
            <span className="btn__spinner" aria-hidden="true" />
            <span style={{ marginInlineStart: "8px" }}>جاري تسجيل الدخول...</span>
          </>
        ) : (
          "تسجيل الدخول"
        )}
      </button>

      {/* Register Footer */}
      <div className="login-form__footer">
        <span>ليس لديك حساب؟ </span>
        <Link href={routes.register} className="login-form__link login-form__link--highlight">
          إنشاء حساب
        </Link>
      </div>
    </form>
    </>
  );
}

export default LoginForm;
