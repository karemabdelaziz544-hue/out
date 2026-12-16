import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { redirectIfAuthenticated } from "@/lib/auth/guards";

export const instant = false;

export const metadata: Metadata = {
  title: "تسجيل الدخول",
  description: "تسجيل الدخول إلى منصة OUT للتخليص الجمركي والخدمات اللوجستية",
};

export default async function LoginPage() {
  await redirectIfAuthenticated();

  return (
    <AuthShell
      title="تسجيل الدخول"
      subtitle="أدخل بياناتك للوصول إلى المنصة"
    >
      <Suspense fallback={<div className="skeleton" style={{ height: "260px" }} />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
