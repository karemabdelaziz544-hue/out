import type { Metadata } from "next";
import { connection } from "next/server";
import { requireAuth } from "@/lib/auth/guards";
import { getAuthUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { AccountSettingsView } from "@/components/profile/account-settings-view";

export const metadata: Metadata = {
  title: "إعدادات الحساب",
  description: "تعديل الاسم ورقم الهاتف والبريد الإلكتروني وكلمة المرور لحسابك في منصة OUT.",
};

interface ProfileSettingsPageProps {
  searchParams: Promise<{
    email_confirmed?: string;
  }>;
}

export default async function ProfileSettingsPage({
  searchParams,
}: ProfileSettingsPageProps) {
  await connection();
  const [currentUser, authUser, params] = await Promise.all([
    requireAuth(),
    getAuthUser(),
    searchParams,
  ]);

  let currentEmail = currentUser.email;

  // Sync confirmed email from Supabase Auth back into public.profiles when it has changed
  if (
    authUser?.email &&
    authUser.email.trim().toLowerCase() !== currentUser.email.trim().toLowerCase()
  ) {
    currentEmail = authUser.email;
    try {
      const admin = createAdminClient();
      await admin
        .from("profiles")
        .update({
          email: authUser.email,
          updated_at: new Date().toISOString(),
        })
        .eq("id", currentUser.id);
    } catch {
      // Non-blocking sync; Auth user email remains authoritative
    }
  }

  const pendingEmail = authUser?.new_email ?? null;
  const emailConfirmedJustNow = params.email_confirmed === "1";

  return (
    <AccountSettingsView
      initialFullName={currentUser.fullName}
      initialPhone={currentUser.phone ?? ""}
      currentEmail={currentEmail}
      initialPendingEmail={pendingEmail}
      emailConfirmedJustNow={emailConfirmedJustNow}
    />
  );
}
