import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { SettingsView } from "@/components/settings";

export const metadata: Metadata = {
  title: "الإعدادات",
  description: "تخصيص تفضيلات الحساب والإشعارات والأمان.",
};

export default async function SettingsPage() {
  await connection();
  const currentUser = await requireRole(["admin", "manager"]);

  return <SettingsView user={currentUser} />;
}
