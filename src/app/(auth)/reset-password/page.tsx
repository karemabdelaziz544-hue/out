import { connection } from "next/server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "./reset-password-form";
import { getAuthUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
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

  let hasValidRecoverySession = false;

  // Support direct Supabase recovery links with token_hash & type=recovery
  if (params.token_hash && params.type === "recovery") {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.verifyOtp({
        type: "recovery",
        token_hash: params.token_hash,
      });
      if (!error && data?.user) {
        hasValidRecoverySession = true;
      }
    } catch {
      hasValidRecoverySession = false;
    }
  } else if (hasRecoveryCookie) {
    // Recovery session established via /auth/callback?code=...&next=/reset-password
    const user = await getAuthUser();
    hasValidRecoverySession = Boolean(user);
  }

  return (
    <main className="login-page">
      <div className="login-container">
        {/* Brand */}
        <div className="login-brand">
          <h1 className="login-brand__name">OUT</h1>
          <p className="login-brand__tagline">منصة التخليص الجمركي والخدمات اللوجستية</p>
        </div>

        {/* Card */}
        <div className="login-card">
          {hasValidRecoverySession ? (
            <>
              <h2 className="login-card__title">تعيين كلمة المرور الجديدة</h2>
              <p className="login-card__subtitle">
                أدخل كلمة المرور الجديدة لتأمين حسابك
              </p>
              <Suspense fallback={<div className="skeleton" style={{ height: "240px" }} />}>
                <ResetPasswordForm />
              </Suspense>
            </>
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
                  style={{ textDecoration: "none" }}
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
        </div>
      </div>
    </main>
  );
}
