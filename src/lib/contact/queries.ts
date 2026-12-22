/**
 * Contact Messages Queries — Server Side
 *
 * Strictly restricted to `admin` and `manager` roles.
 */

import { getCurrentUser } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export interface ContactMessageRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  subject: string | null;
  message: string | null;
  source: string;
  status: "new" | "reviewed" | "archived";
  read_at: string | null;
  read_by: string | null;
  notified_admins_count: number;
  created_at: string;
}

export type ContactMessageFilter = "all" | "unread" | "read";

export async function getUnreadContactMessagesCount(): Promise<number> {
  const currentUser = await getCurrentUser();
  if (
    !currentUser ||
    (currentUser.role !== "admin" && currentUser.role !== "manager")
  ) {
    return 0;
  }

  try {
    const supabase = await createClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count, error } = await (supabase.from("contact_messages") as any)
      .select("id", { count: "exact", head: true })
      .is("read_at", null);

    if (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn("[contact/queries] unread count error:", error.message);
      }
      return 0;
    }

    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function getContactMessages({
  query,
  filter = "all",
  limit = 100,
}: {
  query?: string;
  filter?: ContactMessageFilter;
  limit?: number;
} = {}): Promise<{
  messages: ContactMessageRow[];
  unreadCount: number;
  totalCount: number;
}> {
  await requireRole(["admin", "manager"]);

  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("contact_messages") as any)
    .select(
      "id, name, phone, email, subject, message, source, status, read_at, read_by, notified_admins_count, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    if (process.env.NODE_ENV === "development" && error) {
      console.warn("[contact/queries] getContactMessages error:", error.message);
    }
    return { messages: [], unreadCount: 0, totalCount: 0 };
  }

  const allRows = data as ContactMessageRow[];
  const unreadCount = allRows.filter((row) => !row.read_at).length;
  const totalCount = allRows.length;

  let filtered = allRows;
  if (filter === "unread") {
    filtered = filtered.filter((row) => !row.read_at);
  } else if (filter === "read") {
    filtered = filtered.filter((row) => Boolean(row.read_at));
  }

  const q = (query ?? "").trim().toLowerCase();
  if (q) {
    filtered = filtered.filter((row) => {
      const nameMatch = row.name.toLowerCase().includes(q);
      const phoneMatch = row.phone.toLowerCase().includes(q);
      const emailMatch = (row.email ?? "").toLowerCase().includes(q);
      return nameMatch || phoneMatch || emailMatch;
    });
  }

  return {
    messages: filtered,
    unreadCount,
    totalCount,
  };
}
