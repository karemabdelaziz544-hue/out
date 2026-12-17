/**
 * Notification Queries & Service
 *
 * Real in-app notification queries and creation helpers.
 * Never swallows service-role misconfiguration or DB failures silently.
 */

import { createClient as createServerClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { AppNotification, NotificationType } from "@/types";
import type { Database } from "@/types/database";

export interface NotificationDispatchResult {
  ok: boolean;
  sentCount: number;
  persisted?: boolean;
  livePushFailed?: boolean;
  error?: string;
  warning?: string;
}

export type ServiceRoleKeyCheck =
  | { valid: true; role: "service_role" }
  | { valid: false; reason: string };

/**
 * Inspect a Supabase admin/service key without exposing its secret value.
 * Supports both legacy `service_role` JWTs (`eyJ...`) and Supabase Secret API
 * keys (`sb_secret_...`), while rejecting `anon` JWTs and `sb_publishable_...` keys.
 */
export function inspectServiceRoleKey(key: string | undefined): ServiceRoleKeyCheck {
  const trimmed = key?.trim();
  if (!trimmed) {
    return { valid: false, reason: "missing_service_role_key" };
  }

  if (trimmed.startsWith("sb_publishable_")) {
    return { valid: false, reason: "unexpected_key_type:publishable" };
  }

  if (trimmed.startsWith("sb_secret_")) {
    if (trimmed.length >= 20) {
      return { valid: true, role: "service_role" };
    }
    return { valid: false, reason: "malformed_secret_key" };
  }

  const parts = trimmed.split(".");
  if (parts.length !== 3) {
    return { valid: false, reason: "malformed_jwt" };
  }

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as {
      role?: string;
    };

    if (decoded.role === "service_role") {
      return { valid: true, role: "service_role" };
    }

    return {
      valid: false,
      reason: `unexpected_jwt_role:${decoded.role || "unknown"}`,
    };
  } catch {
    return { valid: false, reason: "unparseable_jwt_payload" };
  }
}

type AdminClientFactory = (context: string) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any | null;
  error?: string;
};

let adminClientFactoryOverride: AdminClientFactory | null = null;

/**
 * Test-only hook to inject a mocked Supabase admin client (e.g. to simulate
 * rejected `notifications.insert` calls and verify caller failure handling).
 */
export function __setNotificationAdminClientFactoryForTests(
  factory: AdminClientFactory | null,
): void {
  adminClientFactoryOverride = factory;
}

function getValidatedAdminClient(context: string): {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any | null;
  error?: string;
} {
  if (adminClientFactoryOverride) {
    return adminClientFactoryOverride(context);
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl) {
    const reason = "NEXT_PUBLIC_SUPABASE_URL is missing";
    console.error(`[notifications/${context}] Misconfiguration:`, { reason });
    return { client: null, error: reason };
  }

  const keyCheck = inspectServiceRoleKey(serviceRoleKey);
  if (!keyCheck.valid) {
    const reason = `SUPABASE_SERVICE_ROLE_KEY is invalid (${keyCheck.reason})`;
    console.error(`[notifications/${context}] Misconfiguration:`, {
      reason,
      keyCheckReason: keyCheck.reason,
    });
    return { client: null, error: reason };
  }

  return {
    client: createSupabaseClient<Database>(supabaseUrl, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
}

/**
 * Append a user-visible Arabic warning when an action succeeded in the DB
 * but its associated notification failed to dispatch.
 */
export function appendNotificationWarning(
  baseMessage: string,
  result: NotificationDispatchResult | null | undefined,
): string {
  if (!result || result.ok) return baseMessage;
  if (result.persisted && result.livePushFailed) {
    return `${baseMessage} (تنبيه: تم حفظ الإشعار في سجل الإشعارات، لكن تعذر التحديث اللحظي.)`;
  }
  return `${baseMessage} (تنبيه: تعذر إرسال الإشعار الفوري، يرجى إبلاغ الطرف الآخر يدويًا.)`;
}

/**
 * Standardized caller-side notification result handler.
 * Logs the failing action name and shipmentId with full error context,
 * and returns a user-visible Arabic warning message instead of silent success.
 */
export function finalizeNotificationDispatch({
  action,
  shipmentId,
  baseMessage,
  result,
}: {
  action: string;
  shipmentId: string | null | undefined;
  baseMessage: string;
  result: NotificationDispatchResult | null | undefined;
}): { message: string; notificationWarning?: string } {
  if (!result || result.ok) {
    return { message: baseMessage };
  }

  console.error(`[${action}] Notification dispatch failed`, {
    action,
    shipmentId: shipmentId ?? null,
    error: result.error || "unknown_notification_error",
  });

  const warning =
    result.warning || "تعذر إرسال الإشعار الفوري المرتبط بهذا الإجراء.";

  return {
    message: appendNotificationWarning(baseMessage, result),
    notificationWarning: warning,
  };
}

/**
 * Fetch notifications for a user.
 */
export async function getUserNotifications(
  userId: string,
  options?: {
    unreadOnly?: boolean;
    limit?: number;
  },
): Promise<AppNotification[]> {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (options?.unreadOnly) {
    query = query.eq("is_read", false);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  } else {
    query = query.limit(50);
  }

  const { data, error } = await query;
  if (error) {
    console.error("[notifications/queries] Error fetching notifications:", {
      userId,
      code: error.code,
      message: error.message,
    });
    return [];
  }

  return (data || []) as AppNotification[];
}

/**
 * Get count of unread notifications for a user.
 */
export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count, error } = await (supabase as any)
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_read", false);

  if (error) {
    console.error("[notifications/queries] Error fetching unread count:", {
      userId,
      code: error.code,
      message: error.message,
    });
    return 0;
  }

  return count || 0;
}

/**
 * Create a notification for a user (called from Server Actions upon business events).
 * Uses validated service-role client to bypass RLS across user boundaries.
 * Logs full structured diagnostic context on failure and returns a dispatch result.
 */
export async function createNotification({
  userId,
  shipmentId = null,
  title,
  message,
  type = "info",
  link = null,
}: {
  userId: string;
  shipmentId?: string | null;
  title: string;
  message: string;
  type?: NotificationType;
  link?: string | null;
}): Promise<NotificationDispatchResult> {
  const { client: admin, error: configError } = getValidatedAdminClient("create");
  if (!admin) {
    console.error("[notifications/create] Notification dropped due to configuration error:", {
      userId,
      shipmentId,
      title,
      type,
      error: configError,
    });
    return {
      ok: false,
      persisted: false,
      sentCount: 0,
      error: configError,
      warning: "تعذر إرسال الإشعار المرتبط بهذا الإجراء.",
    };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (admin as any).from("notifications").insert({
      user_id: userId,
      shipment_id: shipmentId,
      title,
      message,
      type,
      link,
      is_read: false,
    });

    if (error) {
      console.error("[notifications/create] DB insert failed:", {
        userId,
        shipmentId,
        title,
        type,
        code: error.code,
        message: error.message,
        details: error.details,
      });
      return {
        ok: false,
        persisted: false,
        sentCount: 0,
        error: error.message,
        warning: "تعذر إرسال الإشعار المرتبط بهذا الإجراء.",
      };
    }

    return { ok: true, persisted: true, sentCount: 1 };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("[notifications/create] Unexpected exception:", {
      userId,
      shipmentId,
      title,
      type,
      error: errorMessage,
    });
    return {
      ok: false,
      persisted: false,
      sentCount: 0,
      error: errorMessage,
      warning: "تعذر إرسال الإشعار المرتبط بهذا الإجراء.",
    };
  }
}

/**
 * Notify all active admins/managers about an event.
 * Logs structured errors for lookup failures, empty recipient lists, and insert failures.
 */
export async function notifyAdmins({
  shipmentId = null,
  title,
  message,
  type = "info",
  link = null,
}: {
  shipmentId?: string | null;
  title: string;
  message: string;
  type?: NotificationType;
  link?: string | null;
}): Promise<NotificationDispatchResult> {
  const { client: admin, error: configError } = getValidatedAdminClient("notifyAdmins");
  if (!admin) {
    console.error("[notifications/notifyAdmins] Admin notification dropped due to configuration error:", {
      shipmentId,
      title,
      type,
      error: configError,
    });
    return {
      ok: false,
      persisted: false,
      sentCount: 0,
      error: configError,
      warning: "تعذر إرسال الإشعار لإدارة العمليات.",
    };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: admins, error: adminsError } = await (admin as any)
      .from("profiles")
      .select("id")
      .in("role", ["admin", "manager"])
      .eq("is_active", true);

    if (adminsError) {
      console.error("[notifications/notifyAdmins] Failed to query active admins:", {
        shipmentId,
        title,
        type,
        code: adminsError.code,
        message: adminsError.message,
      });
      return {
        ok: false,
        persisted: false,
        sentCount: 0,
        error: adminsError.message,
        warning: "تعذر إرسال الإشعار لإدارة العمليات.",
      };
    }

    if (!admins || admins.length === 0) {
      const reason = "No active admin/manager recipients found";
      console.error("[notifications/notifyAdmins] Zero recipients:", {
        shipmentId,
        title,
        type,
        reason,
      });
      return {
        ok: false,
        persisted: false,
        sentCount: 0,
        error: reason,
        warning: "تعذر إرسال الإشعار لعدم وجود مشرفين نشطين.",
      };
    }

    const rows = admins.map((a: { id: string }) => ({
      user_id: a.id,
      shipment_id: shipmentId,
      title,
      message,
      type,
      link,
      is_read: false,
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: insertError } = await (admin as any).from("notifications").insert(rows);
    if (insertError) {
      console.error("[notifications/notifyAdmins] DB insert failed:", {
        shipmentId,
        title,
        type,
        recipientCount: rows.length,
        code: insertError.code,
        message: insertError.message,
        details: insertError.details,
      });
      return {
        ok: false,
        persisted: false,
        sentCount: 0,
        error: insertError.message,
        warning: "تعذر إرسال الإشعار لإدارة العمليات.",
      };
    }

    return { ok: true, persisted: true, sentCount: rows.length };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("[notifications/notifyAdmins] Unexpected exception:", {
      shipmentId,
      title,
      type,
      error: errorMessage,
    });
    return {
      ok: false,
      persisted: false,
      sentCount: 0,
      error: errorMessage,
      warning: "تعذر إرسال الإشعار لإدارة العمليات.",
    };
  }
}
