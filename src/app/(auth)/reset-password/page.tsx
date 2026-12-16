import { connection } from "next/server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "./reset-password-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthUser } from "@/lib/auth/session";
import { DynamicIcon } from "@/components/ui/icon";
import { routes } from "@/config/app";
import { RECOVERY_COOKIE_NAME } from "@/lib/auth/constants";

export const instant = false;

export const metadata: Metadata = {
  title: "إعادة تعيين كلمة المرور",
  description: "إنشاء كلمة مرور جديدة لحسابك على منصة OUT للتخليص الجمركي",
};

interface ResetPasswordPageProps {
  searchParams: Promise<{
    token_hash?: string;
    token?: string;
    code?: string;
    type?: string;
  }>;
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  await connection();
  const params = await searchParams;
  const cookieStore = await cookies();
  const hasRecoveryCookie = cookieStore.get(RECOVERY_COOKIE_NAME)?.value === "1";

  // Never verify token_hash in a Server Component (cookies cannot be persisted here).
  // Delegate to the /auth/callback Route Handler so session + recovery cookies are set.
  if (params.token_hash && params.type === "recovery") {
    redirect(
      `/auth/callback?token_hash=${encodeURIComponent(params.token_hash)}&type=recovery&next=${encodeURIComponent(routes.resetPassword)}`,
    );
  }

  let hasValidRecoverySession = false;

  if (hasRecoveryCookie) {
    // Recovery session established via /auth/callback
    const user = await getAuthUser();
    hasValidRecoverySession = Boolean(user);
  }

  return (
    <AuthShell
      title={hasValidRecoverySession ? "تعيين كلمة المرور الجديدة" : undefined}
      subtitle={
        hasValidRecoverySession
          ? "أدخل كلمة المرور الجديدة لتأمين حسابك"
          : undefined
      }
    >
      {hasValidRecoverySession ? (
        <Suspense fallback={<div className="skeleton" style={{ height: "240px" }} />}>
          <ResetPasswordForm />
        </Suspense>
      ) : (
        <div className="auth-status-card" role="alert">
          <div className="auth-status-card__icon auth-status-card__icon--error" aria-hidden="true">
            <DynamicIcon name="AlertCircle" size={28} />
          </div>

          <h2 className="auth-status-card__title">الرابط غير صالح أو منتهي</h2>

          <p className="auth-status-card__text">
            يبدو أن رابط استعادة كلمة المرور مفقود أو انتهت صلاحيته أو تم استخدامه مسبقًا. لأسباب أمنية، روابط استعادة كلمة المرور صالحة للاستخدام لمرة واحدة فقط ولفترة زمنية محدودة.
          </p>

          <div className="auth-status-card__actions">
            <Link
              href={routes.forgotPassword}
              className="login-form__submit"
              id="request-new-reset-link-btn"
            >
              طلب رابط استعادة جديد
            </Link>

            <Link href={routes.login} className="auth-btn-secondary">
              العودة إلى تسجيل الدخول
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
