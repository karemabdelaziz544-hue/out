import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "./register-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { redirectIfAuthenticated } from "@/lib/auth/guards";

export const instant = false;

export const metadata: Metadata = {
  title: "إنشاء حساب جديد",
  description: "إنشاء حساب جديد على منصة OUT للتخليص الجمركي والخدمات اللوجستية",
};

export default async function RegisterPage() {
  await redirectIfAuthenticated();

  return (
    <AuthShell
      title="إنشاء حساب جديد"
      subtitle="سجّل بياناتك للبدء في استخدام المنصة"
    >
      <Suspense fallback={<div className="skeleton" style={{ height: "350px" }} />}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
