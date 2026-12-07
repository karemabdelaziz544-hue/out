"use server";

/**
 * Account Settings Server Actions
 *
 * Persists notification preferences to Supabase Auth user metadata so they survive
 * full page reloads and sessions. Manager role remains strictly read-only.
 */

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeNotificationPreferences,
  type NotificationPreferences,
} from "./preferences";

export interface SavePreferencesResult {
  success: boolean;
  preferences?: NotificationPreferences;
  message?: string;
  error?: string;
}

export async function saveNotificationPreferencesCore(
  params: {
    actorRole: string;
    rawPreferences: unknown;
  },
  deps: {
    updateUserMetadata: (
      prefs: NotificationPreferences,
    ) => Promise<{ error: { message?: string } | null }>;
  },
): Promise<SavePreferencesResult> {
  if (params.actorRole !== "admin") {
    return {
      success: false,
      error: "حفظ تفضيلات الإعدادات مقصور على مدير النظام (Admin) فقط؛ حساب المدير للقراءة فقط.",
    };
  }

  const normalized = normalizeNotificationPreferences(params.rawPreferences);
  const { error } = await deps.updateUserMetadata(normalized);

  if (error) {
    console.error("[settings/actions] Failed to persist notification preferences:", {
      error: error.message,
    });
    return {
      success: false,
      error: "تعذر حفظ تفضيلات الإشعارات، يرجى المحاولة مرة أخرى.",
    };
  }

  return {
    success: true,
    preferences: normalized,
    message: "تم حفظ تفضيلات الإشعارات بنجاح.",
  };
}

export async function updateNotificationPreferencesAction(
  preferences: NotificationPreferences,
): Promise<SavePreferencesResult> {
  try {
    const user = await requireRole(["admin"]);
    const supabase = await createClient();

    const result = await saveNotificationPreferencesCore(
      {
        actorRole: user.role,
        rawPreferences: preferences,
      },
      {
        updateUserMetadata: async (prefs) => {
          const { error } = await supabase.auth.updateUser({
            data: { notification_preferences: prefs },
          });
          return { error };
        },
      },
    );

    if (result.success) {
      revalidatePath("/settings");
    }

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "حدث خطأ غير متوقع.";
    console.error("[updateNotificationPreferencesAction] Exception:", { error: msg });
    return {
      success: false,
      error: "تعذر حفظ تفضيلات الإشعارات، يرجى المحاولة مرة أخرى.",
    };
  }
}
