import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { normalizeNotificationPreferences } from "@/lib/settings/preferences";
import { SettingsView } from "@/components/settings";

export const instant = false;

export const metadata: Metadata = {
  title: "الإعدادات",
  description: "تخصيص تفضيلات الحساب والإشعارات والأمان.",
};

export default async function SettingsPage() {
  await connection();
  const currentUser = await requireRole(["admin", "manager"]);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const initialPreferences = normalizeNotificationPreferences(
    data?.user?.user_metadata?.notification_preferences,
  );

  return (
    <SettingsView
      user={currentUser}
      initialPreferences={initialPreferences}
      isReadOnly={currentUser.role !== "admin"}
    />
  );
}
