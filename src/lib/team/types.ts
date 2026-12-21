/**
 * Team Management Types & Constants
 */

export type StaffRole =
  | "admin"
  | "manager"
  | "data_entry"
  | "scout"
  | "inspector";

export const STAFF_ROLES: readonly StaffRole[] = [
  "admin",
  "manager",
  "data_entry",
  "scout",
  "inspector",
] as const;

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  admin: "مدير النظام",
  manager: "مدير",
  data_entry: "مدخل بيانات",
  scout: "مندوب كشف",
  inspector: "مفتش معاينة",
};

export interface TeamMember {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  role: StaffRole;
  is_active: boolean;
  created_at: string;
}

export interface AssignableStaffMember {
  id: string;
  full_name: string | null;
  email: string;
  role: "scout" | "inspector";
}

export type TeamAuditAction =
  | "member_created"
  | "role_changed"
  | "member_activated"
  | "member_disabled"
  | "member_deleted";

export const TEAM_AUDIT_ACTION_LABELS: Record<TeamAuditAction, string> = {
  member_created: "إضافة عضو جديد",
  role_changed: "تغيير الدور الوظيفي",
  member_activated: "تفعيل الحساب",
  member_disabled: "تعطيل الحساب",
  member_deleted: "حذف عضو",
};

export interface TeamActivityLogItem {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  target_user_id: string | null;
  target_name: string | null;
  action: TeamAuditAction | string;
  details: Record<string, unknown>;
  note: string | null;
  created_at: string;
}
