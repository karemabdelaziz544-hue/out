"use server";

/**
 * Team Management Server Actions
 *
 * Strictly Admin-only (`requireRole(["admin"])`):
 *  1. Add team member (service-role createUser with email_confirm: true + random password; no emails sent)
 *  2. Change role (refuses self-change or demoting the last active admin)
 *  3. Activate / disable member (refuses self-disable or disabling the last active admin)
 *  4. Delete member (refuses self-delete or deleting the last remaining/active admin)
 * Every mutation writes an audit entry to `public.team_activity_logs`.
 */

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateEmailAddress } from "@/lib/whatsapp/phone";
import { STAFF_ROLE_LABELS, STAFF_ROLES, type StaffRole, type TeamMember } from "./types";

export interface TeamActionResult {
  success: boolean;
  message?: string;
  error?: string;
  memberId?: string;
  updatedMember?: {
    id: string;
    role?: StaffRole;
    is_active?: boolean;
  };
  deletedMemberId?: string;
  createdMember?: TeamMember;
}

export interface TeamActionDeps {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
  revalidatePath?: typeof revalidatePath;
}

export async function createTeamMemberAction(
  input: {
    full_name: string;
    email: string;
    phone?: string | null;
    role: StaffRole;
  },
  deps?: TeamActionDeps,
): Promise<TeamActionResult> {
  try {
    const actingAdmin = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actingAdmin || actingAdmin.role !== "admin") {
      return { success: false, error: "غير مصرح لك بإدارة أعضاء الفريق." };
    }

    const fullName = (input.full_name || "").trim();
    if (!fullName || fullName.length < 2) {
      return {
        success: false,
        error: "يرجى كتابة الاسم الكامل للعضو (حرفان على الأقل).",
      };
    }

    const emailCheck = validateEmailAddress(input.email || "");
    if (!emailCheck.valid) {
      return {
        success: false,
        error: "صيغة البريد الإلكتروني غير صحيحة.",
      };
    }
    const email = emailCheck.normalized;

    if (!(STAFF_ROLES as readonly string[]).includes(input.role)) {
      return { success: false, error: "الدور الوظيفي المختار غير صالح." };
    }

    const phone = input.phone?.trim() || null;
    const admin = deps?.admin ?? createAdminClient();

    // Check existing email in profiles first so duplicates fail cleanly without mutating anything
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .limit(1)
      .maybeSingle();

    if (existingProfile) {
      return {
        success: false,
        error: "هذا البريد الإلكتروني مسجل مسبقاً في النظام.",
      };
    }

    const randomPassword = crypto.randomBytes(24).toString("base64url") + "!9a";
    const { data: authData, error: authError } =
      await admin.auth.admin.createUser({
        email,
        password: randomPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone: phone || undefined,
        },
      });

    if (authError || !authData?.user?.id) {
      const msgLower = (authError?.message || "").toLowerCase();
      if (
        msgLower.includes("already") ||
        msgLower.includes("registered") ||
        msgLower.includes("exists")
      ) {
        return {
          success: false,
          error: "هذا البريد الإلكتروني مسجل مسبقاً في النظام.",
        };
      }
      console.error("[team/actions] createUser failed", {
        email,
        error: authError?.message,
      });
      return {
        success: false,
        error: "تعذر إنشاء حساب العضو الجديد. يرجى المحاولة مرة أخرى.",
      };
    }

    const memberId = authData.user.id;
    const nowIso = new Date().toISOString();

    const { error: profileErr } = await admin.from("profiles").upsert(
      {
        id: memberId,
        email,
        full_name: fullName,
        phone,
        role: input.role,
        is_active: true,
        updated_at: nowIso,
      },
      { onConflict: "id" },
    );

    if (profileErr) {
      console.error("[team/actions] profile upsert failed", {
        memberId,
        error: profileErr.message,
      });
      await admin.auth.admin.deleteUser(memberId);
      return {
        success: false,
        error: "تعذر حفظ بيانات ملف العضو الجديد. لم يتم حفظ الحساب.",
      };
    }

    const roleLabel = STAFF_ROLE_LABELS[input.role];
    const { error: logErr } = await admin.from("team_activity_logs").insert({
      actor_id: actingAdmin.id,
      target_user_id: memberId,
      action: "member_created",
      details: {
        email,
        full_name: fullName,
        role: input.role,
        is_active: true,
      },
      note: `أضاف ${actingAdmin.fullName} العضو ${fullName} (${email}) بدور ${roleLabel}`,
    });

    if (logErr) {
      console.error("[team/actions] activity log insert failed", {
        action: "member_created",
        memberId,
        error: logErr.message,
      });
    }

    (deps?.revalidatePath ?? revalidatePath)("/team");

    return {
      success: true,
      memberId,
      createdMember: {
        id: memberId,
        full_name: fullName,
        email,
        phone,
        role: input.role,
        is_active: true,
        created_at: nowIso,
      },
      message:
        "تم إضافة عضو الفريق بنجاح. يرجى إبلاغ العضو بتعيين كلمة المرور الخاصة به عبر صفحة «نسيت كلمة المرور» (/forgot-password) ثم تسجيل الدخول.",
    };
  } catch (error: unknown) {
    console.error("[team/actions] createTeamMemberAction unexpected error", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إضافة عضو الفريق.",
    };
  }
}

export async function changeTeamMemberRoleAction(
  targetUserId: string,
  newRole: StaffRole,
  deps?: TeamActionDeps,
): Promise<TeamActionResult> {
  try {
    const actingAdmin = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actingAdmin || actingAdmin.role !== "admin") {
      return { success: false, error: "غير مصرح لك بتعديل أدوار الفريق." };
    }

    if (!targetUserId?.trim()) {
      return { success: false, error: "معرّف العضو غير صالح." };
    }

    if (targetUserId === actingAdmin.id) {
      return {
        success: false,
        error: "لا يمكنك تغيير دورك الوظيفي بنفسك.",
      };
    }

    if (!(STAFF_ROLES as readonly string[]).includes(newRole)) {
      return { success: false, error: "الدور الوظيفي المختار غير صالح." };
    }

    const admin = deps?.admin ?? createAdminClient();
    const { data: targetRow } = await admin
      .from("profiles")
      .select("id, full_name, email, role, is_active")
      .eq("id", targetUserId)
      .maybeSingle();

    const target = targetRow as {
      id: string;
      full_name: string | null;
      email: string;
      role: string;
      is_active: boolean;
    } | null;

    if (!target || target.role === "customer") {
      return { success: false, error: "عضو الفريق غير موجود." };
    }

    if (target.role === newRole) {
      return { success: true, message: "الدور الوظيفي لم يتغير." };
    }

    // Refuse demoting the last remaining active admin
    if (target.role === "admin" && newRole !== "admin" && target.is_active) {
      const { data: activeAdmins } = await admin
        .from("profiles")
        .select("id")
        .eq("role", "admin")
        .eq("is_active", true);

      const remainingActiveAdmins = (activeAdmins || []).filter(
        (r: { id: string }) => r.id !== targetUserId,
      );
      if (remainingActiveAdmins.length === 0) {
        return {
          success: false,
          error: "لا يمكن تغيير دور آخر مدير نظام نشط في المنصة.",
        };
      }
    }

    const { error: updateErr } = await admin
      .from("profiles")
      .update({
        role: newRole,
        updated_at: new Date().toISOString(),
      })
      .eq("id", targetUserId);

    if (updateErr) {
      return { success: false, error: "تعذر تحديث الدور الوظيفي." };
    }

    const targetName = target.full_name?.trim() || target.email;
    const prevLabel =
      STAFF_ROLE_LABELS[target.role as StaffRole] || target.role;
    const nextLabel = STAFF_ROLE_LABELS[newRole];

    await admin.from("team_activity_logs").insert({
      actor_id: actingAdmin.id,
      target_user_id: targetUserId,
      action: "role_changed",
      details: {
        from_role: target.role,
        to_role: newRole,
      },
      note: `غيّر ${actingAdmin.fullName} دور ${targetName} من «${prevLabel}» إلى «${nextLabel}»`,
    });

    (deps?.revalidatePath ?? revalidatePath)("/team");

    return {
      success: true,
      memberId: targetUserId,
      updatedMember: {
        id: targetUserId,
        role: newRole,
      },
      message: `تم تغيير دور ${targetName} إلى «${nextLabel}» بنجاح.`,
    };
  } catch (error: unknown) {
    console.error("[team/actions] changeTeamMemberRoleAction error", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ أثناء تغيير الدور الوظيفي.",
    };
  }
}

export async function toggleTeamMemberActiveAction(
  targetUserId: string,
  nextIsActive: boolean,
  deps?: TeamActionDeps,
): Promise<TeamActionResult> {
  try {
    const actingAdmin = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actingAdmin || actingAdmin.role !== "admin") {
      return { success: false, error: "غير مصرح لك بتعديل حالة أعضاء الفريق." };
    }

    if (!targetUserId?.trim()) {
      return { success: false, error: "معرّف العضو غير صالح." };
    }

    if (targetUserId === actingAdmin.id && !nextIsActive) {
      return {
        success: false,
        error: "لا يمكنك تعطيل حسابك الخاص أثناء تسجيل الدخول.",
      };
    }

    const admin = deps?.admin ?? createAdminClient();
    const { data: targetRow } = await admin
      .from("profiles")
      .select("id, full_name, email, role, is_active")
      .eq("id", targetUserId)
      .maybeSingle();

    const target = targetRow as {
      id: string;
      full_name: string | null;
      email: string;
      role: string;
      is_active: boolean;
    } | null;

    if (!target || target.role === "customer") {
      return { success: false, error: "عضو الفريق غير موجود." };
    }

    if (target.is_active === nextIsActive) {
      return {
        success: true,
        message: nextIsActive ? "الحساب مفعّل بالفعل." : "الحساب معطّل بالفعل.",
      };
    }

    // Refuse disabling the last remaining active admin
    if (!nextIsActive && target.role === "admin" && target.is_active) {
      const { data: activeAdmins } = await admin
        .from("profiles")
        .select("id")
        .eq("role", "admin")
        .eq("is_active", true);

      const remainingActiveAdmins = (activeAdmins || []).filter(
        (r: { id: string }) => r.id !== targetUserId,
      );
      if (remainingActiveAdmins.length === 0) {
        return {
          success: false,
          error: "لا يمكن تعطيل آخر مدير نظام نشط في المنصة.",
        };
      }
    }

    const { error: updateErr } = await admin
      .from("profiles")
      .update({
        is_active: nextIsActive,
        updated_at: new Date().toISOString(),
      })
      .eq("id", targetUserId);

    if (updateErr) {
      return { success: false, error: "تعذر تحديث حالة العضو." };
    }

    const targetName = target.full_name?.trim() || target.email;

    await admin.from("team_activity_logs").insert({
      actor_id: actingAdmin.id,
      target_user_id: targetUserId,
      action: nextIsActive ? "member_activated" : "member_disabled",
      details: {
        is_active: nextIsActive,
      },
      note: nextIsActive
        ? `فعّل ${actingAdmin.fullName} حساب ${targetName}`
        : `عطّل ${actingAdmin.fullName} حساب ${targetName}`,
    });

    (deps?.revalidatePath ?? revalidatePath)("/team");

    return {
      success: true,
      memberId: targetUserId,
      updatedMember: {
        id: targetUserId,
        is_active: nextIsActive,
      },
      message: nextIsActive
        ? `تم تفعيل حساب ${targetName} بنجاح.`
        : `تم تعطيل حساب ${targetName} بنجاح.`,
    };
  } catch (error: unknown) {
    console.error("[team/actions] toggleTeamMemberActiveAction error", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ أثناء تحديث حالة الحساب.",
    };
  }
}

export async function deleteTeamMemberAction(
  targetUserId: string,
  deps?: TeamActionDeps,
): Promise<TeamActionResult> {
  try {
    const actingAdmin = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!actingAdmin || actingAdmin.role !== "admin") {
      return { success: false, error: "غير مصرح لك بحذف أعضاء الفريق." };
    }

    if (!targetUserId?.trim()) {
      return { success: false, error: "معرّف العضو غير صالح." };
    }

    if (targetUserId === actingAdmin.id) {
      return {
        success: false,
        error: "لا يمكنك حذف حسابك الخاص.",
      };
    }

    const admin = deps?.admin ?? createAdminClient();
    const { data: targetRow } = await admin
      .from("profiles")
      .select("id, full_name, email, role, is_active")
      .eq("id", targetUserId)
      .maybeSingle();

    const target = targetRow as {
      id: string;
      full_name: string | null;
      email: string;
      role: string;
      is_active: boolean;
    } | null;

    if (!target || target.role === "customer") {
      return { success: false, error: "عضو الفريق غير موجود." };
    }

    if (target.role === "admin") {
      const { data: adminRows } = await admin
        .from("profiles")
        .select("id, is_active")
        .eq("role", "admin");

      const allOtherAdmins = ((adminRows || []) as Array<{ id: string; is_active: boolean }>).filter(
        (r) => r.id !== targetUserId,
      );
      if (allOtherAdmins.length === 0) {
        return {
          success: false,
          error: "لا يمكن حذف آخر مدير نظام في المنصة.",
        };
      }
      if (target.is_active && !allOtherAdmins.some((r) => r.is_active)) {
        return {
          success: false,
          error: "لا يمكن حذف آخر مدير نظام نشط في المنصة.",
        };
      }
    }

    // Clear active stage assignments held by this user before deletion
    try {
      await admin
        .from("shipment_customs_stages")
        .update({ assigned_to: null })
        .eq("assigned_to", targetUserId);
    } catch {
      // Non-blocking if assignment table is unavailable in tests
    }

    const { error: deleteErr } = await admin.auth.admin.deleteUser(targetUserId);
    if (deleteErr) {
      console.error("[team/actions] deleteUser failed", {
        targetUserId,
        error: deleteErr.message,
      });
      const msgLower = (deleteErr.message || "").toLowerCase();
      if (msgLower.includes("constraint") || msgLower.includes("foreign") || msgLower.includes("referenced")) {
        return {
          success: false,
          error: "لا يمكن حذف هذا العضو لارتباطه بسجلات مالية أو تشغيلية محمية. يمكنك تعطيل الحساب بدلاً من حذفه.",
        };
      }
      return {
        success: false,
        error: "تعذر حذف حساب العضو. يرجى المحاولة مرة أخرى أو تعطيل الحساب بدلاً من حذفه.",
      };
    }

    const targetName = target.full_name?.trim() || target.email;
    const roleLabel = STAFF_ROLE_LABELS[target.role as StaffRole] || target.role;

    const { error: logErr } = await admin.from("team_activity_logs").insert({
      actor_id: actingAdmin.id,
      target_user_id: null,
      action: "member_deleted",
      details: {
        deleted_user_id: target.id,
        email: target.email,
        full_name: target.full_name,
        role: target.role,
        was_active: target.is_active,
      },
      note: `حذف ${actingAdmin.fullName} حساب العضو ${targetName} (${target.email}) — الدور السابق: «${roleLabel}»`,
    });

    if (logErr) {
      console.error("[team/actions] member_deleted audit insert failed", {
        targetUserId,
        error: logErr.message,
      });
    }

    (deps?.revalidatePath ?? revalidatePath)("/team");

    return {
      success: true,
      memberId: target.id,
      deletedMemberId: target.id,
      message: `تم حذف حساب ${targetName} نهائيًا بنجاح.`,
    };
  } catch (error: unknown) {
    console.error("[team/actions] deleteTeamMemberAction error", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء حذف عضو الفريق.",
    };
  }
}
