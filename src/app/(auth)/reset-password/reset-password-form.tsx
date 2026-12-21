"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { resetPasswordAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { PasswordStrength } from "@/components/auth/password-strength";
import { useToast } from "@/components/ui/toast";
import { runSafeServerAction } from "@/lib/ui/action-error";
import { routes } from "@/config/app";
import { validateResetPasswordForm } from "@/lib/validation/forms";

const initialState: ActionResult = { success: true };

export function ResetPasswordForm() {
  const toast = useToast();
  const safeResetAction = useCallback(
    async (prevState: ActionResult, formData: FormData): Promise<ActionResult> => {
      const outcome = await runSafeServerAction(
        () => resetPasswordAction(prevState, formData),
        { fallbackError: "تعذر تحديث كلمة المرور. يرجى المحاولة مرة أخرى." },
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
  const [state, formAction, isPending] = useActionState(safeResetAction, initialState);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const result = validateResetPasswordForm({ password, confirmPassword });
    if (!result.valid) {
      e.preventDefault();
      const firstErr = result.errorList[0] || "يرجى التحقق من كلمة المرور.";
      setClientError(firstErr);
      toast.error(firstErr);
      return;
    }
    setClientError(null);
  };

  const isSessionError =
    !state.success &&
    state.error &&
    (state.error.includes("جلسة") || state.error.includes("صلاحية") || state.error.includes("الرابط"));

  return (
    <form action={formAction} onSubmit={handleSubmit} className="login-form" noValidate>
      {/* Error Message */}
      {((!state.success && state.error) || clientError) && (
        <div className="login-form__error" role="alert">
          {clientError || state.error}
          {isSessionError && (
            <div style={{ marginTop: "8px" }}>
              <Link
                href={routes.forgotPassword}
                className="login-form__link login-form__link--highlight"
                style={{ fontSize: "var(--font-size-xs)" }}
              >
                اضغط هنا لطلب رابط استعادة جديد
              </Link>
            </div>
          )}
        </div>
      )}

      {/* New Password */}
      <div className="login-form__field">
        <PasswordInput
          id="password"
          name="password"
          label="كلمة المرور الجديدة"
          autoComplete="new-password"
          required
          disabled={isPending}
          placeholder="أدخل كلمة المرور الجديدة"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (clientError) setClientError(null);
          }}
        />
        <PasswordStrength password={password} />
      </div>

      {/* Confirm New Password */}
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
            if (clientError) setClientError(null);
          }}
        />
      </div>

      {/* Submit Button */}
      <AuthSubmitButton
        id="reset-password-submit-btn"
        isLoading={isPending}
        loadingText="جارٍ تحديث كلمة المرور..."
      >
        تحديث كلمة المرور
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

export default ResetPasswordForm;
