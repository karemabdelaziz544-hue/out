import { Suspense } from "react";
import type { Metadata } from "next";
import { ForgotPasswordForm } from "./forgot-password-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { redirectIfAuthenticated } from "@/lib/auth/guards";

export const instant = false;

export const metadata: Metadata = {
  title: "نسيت كلمة المرور",
  description: "استعادة كلمة المرور لمنصة OUT للتخليص الجمركي",
};

export default async function ForgotPasswordPage() {
  await redirectIfAuthenticated();

  return (
    <AuthShell
      title="استعادة كلمة المرور"
      subtitle="أدخل بريدك الإلكتروني المسجل وسنرسل لك رابطًا لإعادة تعيين كلمة المرور"
    >
      <Suspense fallback={<div className="skeleton" style={{ height: "200px" }} />}>
        <ForgotPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
