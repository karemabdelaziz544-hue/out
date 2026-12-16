import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import { getTeamMembers } from "@/lib/team/queries";
import { TeamManagementView } from "@/components/team/team-management-view";

export const metadata: Metadata = {
  title: "فريق العمل | OUT",
  description: "إدارة أعضاء فريق OUT وتعيين الأدوار الوظيفية وحالة الحسابات.",
};

export default async function TeamPage() {
  await connection();
  await requireRole(["admin"]);

  const { members, activityLogs, currentAdminId } = await getTeamMembers();

  return (
    <TeamManagementView
      members={members}
      activityLogs={activityLogs}
      currentAdminId={currentAdminId}
    />
  );
}
