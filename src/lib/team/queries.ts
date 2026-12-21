/**
 * Team Management Queries — Server Side Only
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  STAFF_ROLES,
  type AssignableStaffMember,
  type StaffRole,
  type TeamActivityLogItem,
  type TeamMember,
} from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/team/queries.ts is server-only.");
}

export interface TeamMembersPayload {
  members: TeamMember[];
  activityLogs: TeamActivityLogItem[];
  currentAdminId: string;
}

/**
 * Fetch all non-customer team profiles plus recent team activity log entries.
 * Admin only.
 */
export async function getTeamMembers(deps?: {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
}): Promise<TeamMembersPayload> {
  const currentUser = await (deps?.requireRole ?? requireRole)(["admin"]);
  const admin = deps?.admin ?? createAdminClient();

  const [membersRes, logsRes] = await Promise.all([
    admin
      .from("profiles")
      .select("id, full_name, email, phone, role, is_active, created_at")
      .neq("role", "customer")
      .order("created_at", { ascending: false }),
    admin
      .from("team_activity_logs")
      .select("id, actor_id, target_user_id, action, details, note, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const rawMembers = (membersRes.data || []) as Array<{
    id: string;
    full_name: string | null;
    email: string;
    phone: string | null;
    role: string;
    is_active: boolean;
    created_at: string;
  }>;

  const members: TeamMember[] = rawMembers
    .filter((m) => (STAFF_ROLES as readonly string[]).includes(m.role))
    .map((m) => ({
      id: m.id,
      full_name: m.full_name,
      email: m.email,
      phone: m.phone,
      role: m.role as StaffRole,
      is_active: m.is_active !== false,
      created_at: m.created_at,
    }));

  const nameById = new Map<string, string>();
  for (const m of members) {
    nameById.set(m.id, m.full_name?.trim() || m.email);
  }

  const rawLogs = (logsRes.data || []) as Array<{
    id: string;
    actor_id: string | null;
    target_user_id: string | null;
    action: string;
    details: Record<string, unknown> | null;
    note: string | null;
    created_at: string;
  }>;

  const activityLogs: TeamActivityLogItem[] = rawLogs.map((l) => {
    const details = l.details || {};
    const detailName =
      typeof details.full_name === "string" && details.full_name.trim()
        ? details.full_name.trim()
        : typeof details.email === "string" && details.email.trim()
          ? details.email.trim()
          : null;

    return {
      id: l.id,
      actor_id: l.actor_id,
      actor_name: l.actor_id ? (nameById.get(l.actor_id) ?? "مدير النظام") : "النظام",
      target_user_id: l.target_user_id,
      target_name: l.target_user_id
        ? (nameById.get(l.target_user_id) ?? detailName ?? "عضو")
        : detailName,
      action: l.action,
      details,
      note: l.note,
      created_at: l.created_at,
    };
  });

  return {
    members,
    activityLogs,
    currentAdminId: currentUser.id,
  };
}

/**
 * Fetch active scouts and inspectors eligible for shipment stage assignment.
 */
export async function getAssignableStaff(deps?: {
  admin?: SupabaseClient;
}): Promise<AssignableStaffMember[]> {
  try {
    const admin = deps?.admin ?? createAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .select("id, full_name, email, role")
      .in("role", ["scout", "inspector"])
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    if (error || !data) {
      return [];
    }

    return data as AssignableStaffMember[];
  } catch {
    return [];
  }
}
