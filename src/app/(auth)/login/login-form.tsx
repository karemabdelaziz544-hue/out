"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resendConfirmationAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { startLoginTransition } from "@/components/ui/login-transition-overlay";
import { triggerNavigationProgress } from "@/components/ui/navigation-progress";
import { useToast } from "@/components/ui/toast";
import { runSafeServerAction } from "@/lib/ui/action-error";
import { routes } from "@/config/app";
import { validateLoginForm } from "@/lib/validation/forms";

export function LoginForm() {
  const router = useRouter();
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);
  const [isResending, startResendTransition] = useTransition();
  const rafRef = useRef<{ outer: number; inner: number }>({ outer: 0, inner: 0 });

  useEffect(() => {
    const timers = rafRef.current;
    return () => {
      if (timers.outer) cancelAnimationFrame(timers.outer);
      if (timers.inner) cancelAnimationFrame(timers.inner);
    };
  }, []);

  const searchParams = useSearchParams();
  const resetSuccess = searchParams.get("reset") === "success";
  const confirmedSuccess = searchParams.get("confirmed") === "true";
  const urlError = searchParams.get("error");
  const redirectParam = searchParams.get("redirect");

  const isUnconfirmedError =
    serverError?.includes("تأكيد بريدك الإلكتروني") ||
    urlError?.includes("تأكيد");

  const handleResendConfirmation = () => {
    if (!email) return;
    setResendFeedback(null);
    startResendTransition(async () => {
      const fd = new FormData();
      fd.append("email", email);
      const outcome = await runSafeServerAction(
        () => resendConfirmationAction({ success: true }, fd),
        { fallbackError: "تعذر إعادة إرسال رابط التأكيد. يرجى المحاولة مرة أخرى." },
      );
      if (!outcome.ok) {
        setResendFeedback(outcome.error);
        toast.error(outcome.error);
        return;
      }
      const res = outcome.data;
      setResendFeedback(res.error || res.message || null);
      if (!res.success && res.error) {
        toast.error(res.error);
      } else if (res.success && res.message) {
        toast.success(res.message);
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending || isRedirecting) return;

    const result = validateLoginForm({ email, password });
    if (!result.valid) {
      setFieldErrors(result.errors);
      const firstError =
        result.errors.email || result.errors.password || "يرجى إدخال البريد الإلكتروني وكلمة المرور.";
      toast.error(firstError);
      return;
    }

    setFieldErrors({});
    setServerError(null);
    setResendFeedback(null);
    setIsPending(true);

    const formData = new FormData(e.currentTarget);

    const outcome = await runSafeServerAction(
      async () => {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          body: formData,
          credentials: "same-origin",
        });
        const data = (await response.json()) as ActionResult;
        return data;
      },
      { fallbackError: "تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى." },
    );

    if (!outcome.ok) {
      setServerError(outcome.error);
      toast.error(outcome.error);
      setIsPending(false);
      return;
    }

    const res = outcome.data;
    if (!res.success || !res.redirectTo) {
      const msg = res.error || "بيانات الدخول غير صحيحة.";
      setServerError(msg);
      toast.error(msg);
      setIsPending(false);
      return;
    }

    const target = res.redirectTo;
    setIsRedirecting(true);
    startLoginTransition(target);
    triggerNavigationProgress();

    // Let the root-level skeleton overlay paint at least one full frame before navigating
    rafRef.current.outer = requestAnimationFrame(() => {
      rafRef.current.inner = requestAnimationFrame(() => {
        router.replace(target);
      });
    });
  };

  return (
    <form onSubmit={handleSubmit} className="login-form" noValidate>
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
      {serverError || urlError ? (
        <div className="login-form__error" role="alert">
          <div>{serverError || urlError}</div>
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
          disabled={isPending || isRedirecting}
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
          disabled={isPending || isRedirecting}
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
            disabled={isPending || isRedirecting}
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
      <AuthSubmitButton
        id="login-submit-btn"
        isLoading={isPending || isRedirecting}
        loadingText="جاري تسجيل الدخول..."
      >
        تسجيل الدخول
      </AuthSubmitButton>

      {/* Register Footer */}
      <div className="login-form__footer">
        <span>ليس لديك حساب؟ </span>
        <Link href={routes.register} className="login-form__link login-form__link--highlight">
          إنشاء حساب
        </Link>
      </div>
    </form>
  );
}

export default LoginForm;
