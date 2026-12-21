"use server";

/**
 * Account Settings Server Actions
 *
 * Self-service account settings available to all authenticated roles (including customers):
 *  1. Update display name & phone number on `public.profiles` (+ auth metadata sync).
 *  2. Change password after verifying the current password.
 *  3. Request an email change via Supabase confirmation link (never mutates `profiles.email`
 *     until the new email address is confirmed).
 */

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateEmailAddress } from "@/lib/whatsapp/phone";
import { resolveSiteOrigin } from "@/lib/whatsapp/account";
import { routes } from "@/config/app";
import type { CurrentUser } from "@/types";

export interface AccountActionResult {
  success: boolean;
  message?: string;
  error?: string;
  profile?: {
    fullName: string;
    phone: string | null;
  };
  pendingEmail?: string | null;
}

export interface ProfileSupabaseLike {
  from: (table: string) => {
    update: (values: Record<string, unknown>) => {
      eq: (col: string, val: string) => Promise<{ error: { message: string } | null }>;
    };
  };
  auth: {
    signInWithPassword: (credentials: {
      email: string;
      password: string;
    }) => Promise<{ error: { message: string } | null }>;
    updateUser: (
      attributes: { email?: string; password?: string; data?: Record<string, unknown> },
      options?: { emailRedirectTo?: string },
    ) => Promise<{
      data?: { user?: { email?: string | null; new_email?: string | null } | null };
      error: { message: string; code?: string } | null;
    }>;
  };
}

export interface ProfileAdminSupabaseLike {
  from: (table: string) => {
    select: (columns: string) => {
      ilike: (col: string, val: string) => {
        neq: (col: string, val: string) => {
          limit: (n: number) => {
            maybeSingle: () => Promise<{ data: { id: string } | null; error: { message: string } | null }>;
          };
        };
      };
    };
  };
}

export interface AccountActionDeps {
  requireAuth?: () => Promise<CurrentUser>;
  createClient?: () => Promise<ProfileSupabaseLike>;
  createAdminClient?: () => ProfileAdminSupabaseLike;
  revalidatePath?: typeof revalidatePath;
  resolveSiteOrigin?: () => string;
}

const PHONE_PATTERN = /^[+\d\s()-]{8,20}$/;

export async function updateAccountProfileAction(
  input: { fullName: string; phone?: string | null },
  deps?: AccountActionDeps,
): Promise<AccountActionResult> {
  try {
    const currentUser = await (deps?.requireAuth ?? requireAuth)();

    const fullName = (input.fullName ?? "").trim();
    if (fullName.length < 2 || fullName.length > 120) {
      return {
        success: false,
        error: "يرجى إدخال الاسم الكامل (حرفان على الأقل وبحد أقصى 120 حرفًا).",
      };
    }

    const rawPhone = (input.phone ?? "").trim();
    if (rawPhone && !PHONE_PATTERN.test(rawPhone)) {
      return {
        success: false,
        error: "صيغة رقم الهاتف غير صالحة. يرجى إدخال رقم هاتف صحيح.",
      };
    }
    const phone = rawPhone || null;

    const supabase = await (deps?.createClient ??
      (createClient as unknown as () => Promise<ProfileSupabaseLike>))();

    const { error: updateErr } = await supabase
      .from("profiles")
      .update({
        full_name: fullName,
        phone,
        updated_at: new Date().toISOString(),
      })
      .eq("id", currentUser.id);

    if (updateErr) {
      console.error("[profile/actions] profile update failed", {
        userId: currentUser.id,
        error: updateErr.message,
      });
      return {
        success: false,
        error: "تعذر تحديث بيانات الحساب حاليًا. يرجى المحاولة مرة أخرى.",
      };
    }

    // Best-effort sync of auth user metadata for display convenience
    try {
      await supabase.auth.updateUser({
        data: {
          full_name: fullName,
          phone,
        },
      });
    } catch {
      // Non-blocking: `public.profiles` is the single source of truth
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate(routes.profile);
    revalidate(routes.profileSettings);
    revalidate(routes.dashboard);

    return {
      success: true,
      message: "تم تحديث بيانات الحساب بنجاح.",
      profile: {
        fullName,
        phone,
      },
    };
  } catch (err) {
    console.error("[profile/actions] updateAccountProfileAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تحديث بيانات الحساب.",
    };
  }
}

export async function changeAccountPasswordAction(
  input: { currentPassword: string; newPassword: string; confirmPassword: string },
  deps?: AccountActionDeps,
): Promise<AccountActionResult> {
  try {
    const currentUser = await (deps?.requireAuth ?? requireAuth)();

    const currentPassword = input.currentPassword ?? "";
    const newPassword = input.newPassword ?? "";
    const confirmPassword = input.confirmPassword ?? "";

    if (!currentPassword) {
      return {
        success: false,
        error: "يرجى إدخال كلمة المرور الحالية.",
      };
    }

    if (newPassword.length < 8) {
      return {
        success: false,
        error: "يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.",
      };
    }

    if (newPassword !== confirmPassword) {
      return {
        success: false,
        error: "تأكيد كلمة المرور غير مطابق لكلمة المرور الجديدة.",
      };
    }

    if (newPassword === currentPassword) {
      return {
        success: false,
        error: "يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية.",
      };
    }

    const supabase = await (deps?.createClient ??
      (createClient as unknown as () => Promise<ProfileSupabaseLike>))();

    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: currentUser.email,
      password: currentPassword,
    });

    if (verifyErr) {
      return {
        success: false,
        error: "كلمة المرور الحالية غير صحيحة.",
      };
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateErr) {
      const msg = (updateErr.message || "").toLowerCase();
      if (msg.includes("same") || msg.includes("different")) {
        return {
          success: false,
          error: "يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية.",
        };
      }
      if (msg.includes("weak") || msg.includes("short")) {
        return {
          success: false,
          error: "كلمة المرور الجديدة ضعيفة، يرجى اختيار كلمة مرور أقوى (8 أحرف على الأقل).",
        };
      }
      console.error("[profile/actions] password update failed", {
        userId: currentUser.id,
        error: updateErr.message,
      });
      return {
        success: false,
        error: "تعذر تغيير كلمة المرور حاليًا. يرجى المحاولة مرة أخرى.",
      };
    }

    return {
      success: true,
      message: "تم تغيير كلمة المرور بنجاح.",
    };
  } catch (err) {
    console.error("[profile/actions] changeAccountPasswordAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تغيير كلمة المرور.",
    };
  }
}

export async function requestEmailChangeAction(
  input: { newEmail: string },
  deps?: AccountActionDeps,
): Promise<AccountActionResult> {
  try {
    const currentUser = await (deps?.requireAuth ?? requireAuth)();

    const emailCheck = validateEmailAddress(input.newEmail ?? "");
    if (!emailCheck.valid) {
      return {
        success: false,
        error: "يرجى إدخال بريد إلكتروني صحيح.",
      };
    }
    const normalized = emailCheck.normalized;

    if (normalized === currentUser.email.trim().toLowerCase()) {
      return {
        success: false,
        error: "البريد الإلكتروني الجديد مطابق لبريدك الحالي.",
      };
    }

    const admin = (deps?.createAdminClient ??
      (createAdminClient as unknown as () => ProfileAdminSupabaseLike))();

    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", normalized)
      .neq("id", currentUser.id)
      .limit(1)
      .maybeSingle();

    if (existingProfile) {
      return {
        success: false,
        error: "هذا البريد الإلكتروني مستخدم لحساب آخر بالفعل.",
      };
    }

    const origin = (deps?.resolveSiteOrigin ?? resolveSiteOrigin)();
    const emailRedirectTo = `${origin}/auth/callback?next=${encodeURIComponent(
      `${routes.profileSettings}?email_confirmed=1`,
    )}`;

    const supabase = await (deps?.createClient ??
      (createClient as unknown as () => Promise<ProfileSupabaseLike>))();

    // Note: intentionally NEVER update public.profiles.email here.
    // The new email stays pending until the user clicks the confirmation link.
    const { data, error: updateErr } = await supabase.auth.updateUser(
      { email: normalized },
      { emailRedirectTo },
    );

    if (updateErr) {
      const msg = (updateErr.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
        return {
          success: false,
          error: "هذا البريد الإلكتروني مستخدم لحساب آخر بالفعل.",
        };
      }
      if (msg.includes("rate") || msg.includes("limit")) {
        return {
          success: false,
          error: "تم إرسال عدة طلبات مؤخرًا. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.",
        };
      }
      if (msg.includes("not authorized") || msg.includes("email_address_not_authorized")) {
        return {
          success: false,
          error: "تعذر إرسال رابط التأكيد إلى هذا العنوان عبر خادم البريد الحالي.",
        };
      }
      console.error("[profile/actions] email change request failed", {
        userId: currentUser.id,
        error: updateErr.message,
      });
      return {
        success: false,
        error: "تعذر إرسال رابط تأكيد البريد الإلكتروني الجديد. يرجى المحاولة مرة أخرى.",
      };
    }

    const pendingEmail = data?.user?.new_email ?? normalized;

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate(routes.profile);
    revalidate(routes.profileSettings);

    return {
      success: true,
      pendingEmail,
      message:
        "تم إرسال رابط التأكيد إلى البريد الإلكتروني الجديد. لن يتم التغيير إلا بعد تأكيد الرابط.",
    };
  } catch (err) {
    console.error("[profile/actions] requestEmailChangeAction unexpected error", {
      error: err instanceof Error ? err.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء طلب تغيير البريد الإلكتروني.",
    };
  }
}
