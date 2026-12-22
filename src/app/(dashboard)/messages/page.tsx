import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import {
  getContactMessages,
  type ContactMessageFilter,
} from "@/lib/contact/queries";
import { ContactMessagesView } from "@/components/messages/contact-messages-view";

export const metadata: Metadata = {
  title: "رسايل التواصل",
  description: "مراجعة رسائل العملاء القادمة من صفحة تواصل معنا.",
};

interface MessagesPageProps {
  searchParams: Promise<{
    q?: string;
    filter?: string;
    open?: string;
  }>;
}

export default async function MessagesPage({ searchParams }: MessagesPageProps) {
  await connection();
  const currentUser = await requireRole(["admin", "manager"]);

  const params = await searchParams;
  const filter: ContactMessageFilter =
    params.filter === "unread" || params.filter === "read"
      ? params.filter
      : "all";

  const { messages, unreadCount, totalCount } = await getContactMessages({
    query: params.q,
    filter,
  });

  return (
    <div className="dashboard-content">
      <ContactMessagesView
        initialMessages={messages}
        initialUnreadCount={unreadCount}
        initialTotalCount={totalCount}
        initialQuery={params.q ?? ""}
        initialFilter={filter}
        initialOpenId={params.open ?? null}
        canDelete={currentUser.role === "admin"}
      />
    </div>
  );
}
