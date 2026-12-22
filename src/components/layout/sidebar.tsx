"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SidebarItem } from "./sidebar-item";
import { Avatar } from "@/components/ui/avatar";
import { RoleBadge } from "@/components/ui/badge";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { logoutAction } from "@/lib/auth/actions";
import { CONTACT_MESSAGES_UNREAD_EVENT } from "@/lib/contact/messages-sync";
import { PROFILE_NAME_UPDATED_EVENT } from "@/lib/profile/profile-sync";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { getNavigationForRole, BOTTOM_NAVIGATION } from "@/config/navigation";
import { hasPermission } from "@/config/permissions";
import { cn } from "@/lib/utils";
import type { UserRole, Profile, CurrentUser } from "@/types";

interface SidebarProps {
  role?: UserRole | null;
  currentUser?: CurrentUser | null;
  profile?: Profile | null;
  userEmail?: string;
  unreadMessagesCount?: number;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  className?: string;
}

export function Sidebar({
  role,
  currentUser,
  profile,
  userEmail,
  unreadMessagesCount = 0,
  isCollapsed = false,
  onToggleCollapse,
  onNavigate,
  className,
}: SidebarProps) {
  const toast = useToast();
  const activeRole = role ?? currentUser?.role ?? "customer";
  const baseNavItems = getNavigationForRole(activeRole);
  const propDisplayName =
    currentUser?.fullName || profile?.full_name || userEmail || "المستخدم";

  const [prevDisplayNameProp, setPrevDisplayNameProp] = useState(propDisplayName);
  const [liveDisplayName, setLiveDisplayName] = useState(propDisplayName);
  if (propDisplayName !== prevDisplayNameProp) {
    setPrevDisplayNameProp(propDisplayName);
    setLiveDisplayName(propDisplayName);
  }

  const [prevUnreadProp, setPrevUnreadProp] = useState(unreadMessagesCount);
  const [liveUnreadMessages, setLiveUnreadMessages] = useState(unreadMessagesCount);
  if (unreadMessagesCount !== prevUnreadProp) {
    setPrevUnreadProp(unreadMessagesCount);
    setLiveUnreadMessages(unreadMessagesCount);
  }

  useEffect(() => {
    const handleProfileName = (event: Event) => {
      const name = (event as CustomEvent<string>).detail;
      if (typeof name === "string" && name.trim()) {
        setLiveDisplayName(name.trim());
      }
    };
    const handleUnreadMessages = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      if (typeof count === "number") {
        setLiveUnreadMessages(Math.max(0, count));
      }
    };
    window.addEventListener(PROFILE_NAME_UPDATED_EVENT, handleProfileName);
    window.addEventListener(CONTACT_MESSAGES_UNREAD_EVENT, handleUnreadMessages);
    return () => {
      window.removeEventListener(PROFILE_NAME_UPDATED_EVENT, handleProfileName);
      window.removeEventListener(CONTACT_MESSAGES_UNREAD_EVENT, handleUnreadMessages);
    };
  }, []);

  const displayName = liveDisplayName;
  const navItems = baseNavItems.map((item) =>
    item.id === "messages" && liveUnreadMessages > 0
      ? { ...item, badge: liveUnreadMessages > 99 ? "99+" : String(liveUnreadMessages) }
      : item,
  );

  return (
    <aside
      className={cn(
        "app-sidebar",
        isCollapsed && "app-sidebar--collapsed",
        className,
      )}
      aria-label="القائمة الجانبية الرئيسية"
    >
      {/* ─── Top: Brand ──────────────────────────────────────────────────────── */}
      <div className="sidebar-brand">
        <Link href="/dashboard" className="sidebar-brand__link" onClick={onNavigate}>
          <span className="sidebar-brand__logo">OUT</span>
          {!isCollapsed && (
            <span className="sidebar-brand__sub">لوجستيات وتخليص جمركي</span>
          )}
        </Link>

        {/* Desktop Collapse Button */}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="sidebar-collapse-btn"
            aria-label={isCollapsed ? "توسيع القائمة" : "تصغير القائمة"}
            title={isCollapsed ? "توسيع القائمة" : "تصغير القائمة"}
          >
            <DynamicIcon
              name={isCollapsed ? "PanelRightOpen" : "PanelRightClose"}
              size={18}
            />
          </button>
        )}
      </div>

      {/* ─── User Profile Card ──────────────────────────────────────────────── */}
      <div className="sidebar-user">
        <Avatar
          name={displayName}
          src={profile?.avatar_url}
          size={isCollapsed ? "sm" : "md"}
          className="sidebar-user__avatar"
        />
        {!isCollapsed && (
          <div className="sidebar-user__info">
            <span className="sidebar-user__name" title={displayName}>
              {displayName}
            </span>
            <div className="sidebar-user__role">
              {activeRole && <RoleBadge role={activeRole} />}
            </div>
          </div>
        )}
      </div>

      {/* ─── Main Navigation ────────────────────────────────────────────────── */}
      <nav className="sidebar-nav" aria-label="تنقل المنصة">
        <div className="sidebar-nav__list">
          {navItems.map((item) => (
            <SidebarItem
              key={item.id}
              item={item}
              isCollapsed={isCollapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </nav>

      {/* ─── Bottom Navigation & Logout ─────────────────────────────────────── */}
      <div className="sidebar-bottom">
        <div className="sidebar-nav__list">
          {BOTTOM_NAVIGATION.filter(
            (item) =>
              !item.permission ||
              (activeRole ? hasPermission(activeRole, item.permission) : false),
          ).map((item) => (
            <SidebarItem
              key={item.id}
              item={item}
              isCollapsed={isCollapsed}
              onNavigate={onNavigate}
            />
          ))}

          {/* Logout Action */}
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await logoutAction();
              } catch (err) {
                const digest =
                  typeof err === "object" && err !== null && "digest" in err
                    ? String((err as { digest?: unknown }).digest ?? "")
                    : "";
                if (digest.startsWith("NEXT_REDIRECT")) {
                  throw err;
                }
                toast.error(
                  formatActionErrorAr(err, "تعذر تسجيل الخروج. يرجى التحقق من اتصال الإنترنت."),
                );
              }
            }}
            className="sidebar-logout-form"
          >
            <button
              type="submit"
              className={cn(
                "sidebar-nav__item",
                "sidebar-nav__item--logout",
                isCollapsed && "sidebar-nav__item--collapsed",
              )}
              title={isCollapsed ? "تسجيل الخروج" : undefined}
            >
              <span className="sidebar-nav__icon" aria-hidden="true">
                <DynamicIcon name="LogOut" size={20} />
              </span>
              {!isCollapsed && (
                <span className="sidebar-nav__label">تسجيل الخروج</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
