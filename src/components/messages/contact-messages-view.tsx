"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Modal, ModalBodySkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { formatDateAr } from "@/lib/utils";
import {
  deleteContactMessageAction,
  markContactMessageReadAction,
} from "@/lib/contact/actions";
import { dispatchUnreadContactMessagesCount } from "@/lib/contact/messages-sync";
import type {
  ContactMessageFilter,
  ContactMessageRow,
} from "@/lib/contact/queries";

interface ContactMessagesViewProps {
  initialMessages: ContactMessageRow[];
  initialUnreadCount: number;
  initialTotalCount: number;
  initialQuery?: string;
  initialFilter?: ContactMessageFilter;
  initialOpenId?: string | null;
  canDelete: boolean;
}

function buildWhatsAppReplyUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `2${digits}` : digits;
  return `https://wa.me/${intl}`;
}

export function ContactMessagesView({
  initialMessages,
  initialUnreadCount,
  initialTotalCount,
  initialQuery = "",
  initialFilter = "all",
  initialOpenId = null,
  canDelete,
}: ContactMessagesViewProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [prevMessagesProp, setPrevMessagesProp] = useState(initialMessages);
  const [messages, setMessages] = useState<ContactMessageRow[]>(initialMessages);
  if (initialMessages !== prevMessagesProp) {
    setPrevMessagesProp(initialMessages);
    setMessages(initialMessages);
  }

  const [prevUnreadProp, setPrevUnreadProp] = useState(initialUnreadCount);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  if (initialUnreadCount !== prevUnreadProp) {
    setPrevUnreadProp(initialUnreadCount);
    setUnreadCount(initialUnreadCount);
  }

  const [prevTotalProp, setPrevTotalProp] = useState(initialTotalCount);
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount);
  if (initialTotalCount !== prevTotalProp) {
    setPrevTotalProp(initialTotalCount);
    setTotalCount(initialTotalCount);
  }

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<ContactMessageFilter>(initialFilter);

  const initialMatch = initialOpenId
    ? initialMessages.find((m) => m.id === initialOpenId) ?? null
    : null;
  const [selectedMessage, setSelectedMessage] =
    useState<ContactMessageRow | null>(initialMatch);
  const [isModalLoading, setIsModalLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContactMessageRow | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const visibleMessages = messages.filter((row) => {
    if (filter === "unread" && row.read_at) return false;
    if (filter === "read" && !row.read_at) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return (
        row.name.toLowerCase().includes(q) ||
        row.phone.toLowerCase().includes(q) ||
        (row.email ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleOpenMessage = (msg: ContactMessageRow) => {
    setIsModalLoading(true);
    setSelectedMessage(msg);
    requestAnimationFrame(() => setIsModalLoading(false));
  };

  const handleCloseModal = () => {
    if (isPending || isDeleting) return;
    setSelectedMessage(null);
  };

  const handleMarkRead = (msg: ContactMessageRow) => {
    if (msg.read_at) return;
    startTransition(async () => {
      try {
        const res = await markContactMessageReadAction(msg.id);
        if (!res.success || !res.readAt) {
          toast.error(res.error || "تعذر تمييز الرسالة كمقروءة.");
          return;
        }
        const readAt = res.readAt;
        setMessages((prev) =>
          prev.map((row) =>
            row.id === msg.id
              ? { ...row, read_at: readAt, status: "reviewed" }
              : row,
          ),
        );
        setSelectedMessage((prev) =>
          prev && prev.id === msg.id
            ? { ...prev, read_at: readAt, status: "reviewed" }
            : prev,
        );
        const nextUnread =
          typeof res.unreadCount === "number"
            ? res.unreadCount
            : Math.max(0, unreadCount - 1);
        setUnreadCount(nextUnread);
        dispatchUnreadContactMessagesCount(nextUnread);
        toast.success(res.message || "تم تمييز الرسالة كمقروءة.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر تمييز الرسالة كمقروءة."));
      }
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    startDeleteTransition(async () => {
      try {
        const res = await deleteContactMessageAction(target.id);
        if (!res.success) {
          toast.error(res.error || "تعذر حذف الرسالة.");
          return;
        }
        setMessages((prev) => prev.filter((row) => row.id !== target.id));
        setTotalCount((c) => Math.max(0, c - 1));
        const nextUnread =
          typeof res.unreadCount === "number"
            ? res.unreadCount
            : !target.read_at
              ? Math.max(0, unreadCount - 1)
              : unreadCount;
        setUnreadCount(nextUnread);
        dispatchUnreadContactMessagesCount(nextUnread);
        setDeleteTarget(null);
        setSelectedMessage((prev) => (prev?.id === target.id ? null : prev));
        toast.success(res.message || "تم حذف الرسالة بنجاح.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر حذف الرسالة."));
      }
    });
  };

  const readCount = Math.max(0, totalCount - unreadCount);
  const selectedWhatsAppUrl = selectedMessage
    ? buildWhatsAppReplyUrl(selectedMessage.phone)
    : null;

  return (
    <div className="ship-stack ship-stack--md" dir="rtl">
      {/* Header Banner */}
      <section className="dashboard-welcome-banner">
        <div className="dashboard-welcome-banner__content">
          <div className="dashboard-welcome-banner__badge">
            رسائل صفحة «تواصل معنا»
          </div>
          <h1 className="dashboard-welcome-banner__title">رسايل التواصل</h1>
          <p className="dashboard-welcome-banner__desc">
            مراجعة والرد على الرسائل الواردة من العملاء والزوار، مع تتبع حالة القراءة.
          </p>
        </div>

        <div className="dashboard-welcome-banner__role-card">
          <span className="dashboard-welcome-banner__role-label">غير مقروءة</span>
          <span
            className="dashboard-welcome-banner__role-val"
            style={{ color: "var(--color-accent)" }}
          >
            {unreadCount}
          </span>
          <span
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-sidebar-text-muted)",
            }}
          >
            من إجمالي {totalCount} رسالة
          </span>
        </div>
      </section>

      {/* Stats Row */}
      <div className="ship-grid ship-grid--3">
        <div className="dashboard-stat-card">
          <span className="dashboard-stat-card__label">إجمالي الرسايل</span>
          <span className="dashboard-stat-card__val">{totalCount}</span>
        </div>
        <div className="dashboard-stat-card">
          <span className="dashboard-stat-card__label">غير مقروءة</span>
          <span
            className="dashboard-stat-card__val"
            style={{ color: "var(--color-warning)" }}
          >
            {unreadCount}
          </span>
        </div>
        <div className="dashboard-stat-card">
          <span className="dashboard-stat-card__label">مقروءة</span>
          <span
            className="dashboard-stat-card__val"
            style={{ color: "var(--color-success)" }}
          >
            {readCount}
          </span>
        </div>
      </div>

      {/* Toolbar: Search + Filter Tabs */}
      <div
        className="card"
        style={{
          padding: "var(--space-4)",
          display: "flex",
          flexWrap: "wrap",
          gap: "var(--space-3)",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ flex: "1 1 auto", width: "100%", maxWidth: "420px" }}>
          <div className="customers-search-box">
            <span className="customers-search-box__icon" aria-hidden="true">
              <DynamicIcon name="Search" size={16} />
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم أو رقم التليفون أو الإيميل..."
              aria-label="بحث في رسايل التواصل"
              className="customers-search-box__input"
            />
          </div>
        </div>

        <div className="ship-row ship-row--sm ship-row--wrap" role="tablist" aria-label="تصفية الرسايل">
          {(
            [
              { key: "all", label: `الكل (${totalCount})` },
              { key: "unread", label: `غير مقروء (${unreadCount})` },
              { key: "read", label: `مقروء (${readCount})` },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              variant={filter === tab.key ? "primary" : "secondary"}
              size="sm"
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Table / Empty State */}
      {visibleMessages.length === 0 ? (
        <div className="customers-table-card">
          <div className="customers-state-box">
            <div className="customers-state-box__icon">
              <DynamicIcon name="Mail" size={28} />
            </div>
            <h2 className="customers-state-box__title">لا توجد رسايل مطابقة</h2>
            <p className="customers-state-box__desc">
              {searchQuery.trim() || filter !== "all"
                ? "جرّب تغيير كلمة البحث أو اختيار فلتر آخر."
                : "ستظهر رسائل العملاء هنا فور إرسالها من صفحة تواصل معنا."}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="customers-table-card tasks-desktop-container">
            <div style={{ overflowX: "auto" }}>
              <table className="customers-table" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>المرسل</th>
                    <th>التواصل</th>
                    <th>نوع الشحنة</th>
                    <th>مقتطف الرسالة</th>
                    <th>التاريخ</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMessages.map((msg) => {
                    const isUnread = !msg.read_at;
                    const excerpt = msg.message
                      ? msg.message.length > 72
                        ? `${msg.message.slice(0, 72)}...`
                        : msg.message
                      : "—";
                    return (
                      <tr
                        key={msg.id}
                        onClick={() => handleOpenMessage(msg)}
                        style={{
                          cursor: "pointer",
                          backgroundColor: isUnread
                            ? "var(--color-accent-tint)"
                            : undefined,
                        }}
                      >
                        <td>
                          <strong style={{ color: "var(--color-text-primary)" }}>
                            {msg.name}
                          </strong>
                        </td>
                        <td>
                          <span
                            dir="ltr"
                            className="ship-ltr"
                            style={{ display: "block", fontWeight: 600 }}
                          >
                            {msg.phone}
                          </span>
                          {msg.email && (
                            <span
                              dir="ltr"
                              className="ship-ltr"
                              style={{
                                display: "block",
                                fontSize: "var(--font-size-xs)",
                                color: "var(--color-text-muted)",
                              }}
                            >
                              {msg.email}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="ship-badge ship-badge--neutral">
                            {msg.subject || "استفسار عام"}
                          </span>
                        </td>
                        <td
                          style={{
                            maxWidth: "280px",
                            fontSize: "var(--font-size-sm)",
                            color: "var(--color-text-secondary)",
                          }}
                        >
                          {excerpt}
                        </td>
                        <td
                          style={{
                            fontSize: "var(--font-size-xs)",
                            color: "var(--color-text-secondary)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {formatDateAr(msg.created_at)}
                        </td>
                        <td>
                          <span
                            className={
                              isUnread
                                ? "ship-badge"
                                : "ship-badge ship-badge--outline"
                            }
                            style={
                              isUnread
                                ? {
                                    backgroundColor: "var(--color-accent-subtle)",
                                    color: "var(--color-warning)",
                                    border: "1px solid var(--color-accent-border)",
                                  }
                                : undefined
                            }
                          >
                            {isUnread ? "غير مقروء" : "مقروء"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="tasks-mobile-container ship-stack ship-stack--sm">
            {visibleMessages.map((msg) => {
              const isUnread = !msg.read_at;
              const excerpt = msg.message
                ? msg.message.length > 90
                  ? `${msg.message.slice(0, 90)}...`
                  : msg.message
                : "بدون نص رسالة";
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => handleOpenMessage(msg)}
                  className="card"
                  style={{
                    width: "100%",
                    textAlign: "start",
                    padding: "var(--space-4)",
                    border: isUnread
                      ? "1px solid var(--color-accent-border)"
                      : "1px solid var(--color-border)",
                    backgroundColor: isUnread
                      ? "var(--color-accent-tint)"
                      : "var(--color-surface)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-2)",
                  }}
                >
                  <div className="ship-row ship-row--between ship-row--wrap">
                    <strong style={{ color: "var(--color-text-primary)" }}>
                      {msg.name}
                    </strong>
                    <span
                      className={
                        isUnread ? "ship-badge" : "ship-badge ship-badge--outline"
                      }
                      style={
                        isUnread
                          ? {
                              backgroundColor: "var(--color-accent-subtle)",
                              color: "var(--color-warning)",
                              border: "1px solid var(--color-accent-border)",
                            }
                          : undefined
                      }
                    >
                      {isUnread ? "غير مقروء" : "مقروء"}
                    </span>
                  </div>
                  <div
                    className="ship-row ship-row--sm ship-row--wrap"
                    style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}
                  >
                    <span dir="ltr" className="ship-ltr">
                      {msg.phone}
                    </span>
                    {msg.subject && <span>• {msg.subject}</span>}
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "var(--font-size-sm)",
                      color: "var(--color-text-secondary)",
                      lineHeight: 1.6,
                    }}
                  >
                    {excerpt}
                  </p>
                  <span
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {formatDateAr(msg.created_at)}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Full Message Detail Modal */}
      <Modal
        isOpen={Boolean(selectedMessage)}
        onClose={handleCloseModal}
        title={selectedMessage ? `رسالة من ${selectedMessage.name}` : "تفاصيل الرسالة"}
        headerVariant="light"
        size="md"
        preventClose={isPending || isDeleting}
        badge={<DynamicIcon name="Mail" size={18} />}
        footer={
          selectedMessage && (
            <div
              className="ship-row ship-row--between ship-row--wrap"
              style={{ width: "100%", gap: "var(--space-2)" }}
            >
              <div className="ship-row ship-row--sm ship-row--wrap">
                {canDelete && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={isPending || isDeleting}
                    onClick={() => setDeleteTarget(selectedMessage)}
                  >
                    حذف
                  </Button>
                )}
              </div>

              <div className="ship-row ship-row--sm ship-row--wrap">
                {!selectedMessage.read_at && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    isLoading={isPending}
                    disabled={isPending || isDeleting}
                    onClick={() => handleMarkRead(selectedMessage)}
                  >
                    تمييز كمقروء
                  </Button>
                )}
                {selectedWhatsAppUrl && (
                  <a
                    href={selectedWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--secondary btn--sm"
                    style={{ textDecoration: "none" }}
                  >
                    <DynamicIcon name="Phone" size={14} />
                    <span>رد على واتساب</span>
                  </a>
                )}
                {selectedMessage.email && (
                  <a
                    href={`mailto:${selectedMessage.email}`}
                    className="btn btn--secondary btn--sm"
                    style={{ textDecoration: "none" }}
                  >
                    <DynamicIcon name="Mail" size={14} />
                    <span>رد على الإيميل</span>
                  </a>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isPending || isDeleting}
                  onClick={handleCloseModal}
                >
                  إغلاق
                </Button>
              </div>
            </div>
          )
        }
      >
        {isModalLoading || !selectedMessage ? (
          <ModalBodySkeleton />
        ) : (
          <div className="ship-stack ship-stack--md">
            <div className="ship-box ship-grid ship-grid--2" style={{ gap: "var(--space-3)" }}>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  المرسل
                </span>
                <strong style={{ display: "block", color: "var(--color-text-primary)" }}>
                  {selectedMessage.name}
                </strong>
              </div>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  الحالة
                </span>
                <span
                  className={
                    !selectedMessage.read_at
                      ? "ship-badge"
                      : "ship-badge ship-badge--outline"
                  }
                  style={
                    !selectedMessage.read_at
                      ? {
                          backgroundColor: "var(--color-accent-subtle)",
                          color: "var(--color-warning)",
                          border: "1px solid var(--color-accent-border)",
                        }
                      : undefined
                  }
                >
                  {!selectedMessage.read_at ? "غير مقروء" : "مقروء"}
                </span>
              </div>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  رقم التليفون
                </span>
                <span dir="ltr" className="ship-ltr" style={{ display: "block", fontWeight: 600 }}>
                  {selectedMessage.phone}
                </span>
              </div>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  الإيميل
                </span>
                {selectedMessage.email ? (
                  <span dir="ltr" className="ship-ltr" style={{ display: "block" }}>
                    {selectedMessage.email}
                  </span>
                ) : (
                  <span style={{ color: "var(--color-text-muted)" }}>غير مضاف</span>
                )}
              </div>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  نوع الشحنة
                </span>
                <span style={{ display: "block", color: "var(--color-text-primary)" }}>
                  {selectedMessage.subject || "استفسار عام"}
                </span>
              </div>
              <div>
                <span className="ship-label" style={{ color: "var(--color-text-muted)" }}>
                  تاريخ الإرسال
                </span>
                <span style={{ display: "block", color: "var(--color-text-primary)" }}>
                  {formatDateAr(selectedMessage.created_at)}
                </span>
              </div>
            </div>

            <div className="ship-box">
              <span
                className="ship-label"
                style={{ display: "block", marginBlockEnd: "var(--space-2)" }}
              >
                نص الرسالة
              </span>
              <p
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.8,
                  color: "var(--color-text-primary)",
                  fontSize: "var(--font-size-sm)",
                }}
              >
                {selectedMessage.message || "لا يوجد نص إضافي."}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="حذف رسالة التواصل"
        description={
          deleteTarget
            ? `هل أنت متأكد من حذف رسالة «${deleteTarget.name}» وإشعارها المرتبط نهائيًا؟`
            : ""
        }
        confirmText="تأكيد الحذف"
        cancelText="إلغاء"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
