"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { DynamicIcon } from "@/components/ui/icon";
import { RoleBadge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { COMPANY_EXPIRY_UPDATED_EVENT } from "@/lib/company/expiry-sync";
import type { UserRole, Profile, CurrentUser } from "@/types";
import type { HeaderExpiryAlert } from "@/lib/company/expiry";

interface HeaderProps {
  role?: UserRole | null;
  currentUser?: CurrentUser | null;
  profile?: Profile | null;
  userEmail?: string;
  unreadNotificationsCount?: number;
  expiryAlert?: HeaderExpiryAlert | null;
  onOpenMobileMenu?: () => void;
}

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "الرئيسية",
  "/customers": "إدارة العملاء",
  "/shipments": "إدارة الشحنات",
  "/shipments/new": "إنشاء طلب تخليص شحنة",
  "/my-shipments": "شحناتي",
  "/documents": "إدارة المستندات",
  "/my-documents": "مستنداتي",
  "/company": "بيانات الشركة",
  "/company-documents": "مستندات الشركات",
  "/company-expiry": "صلاحية مستندات الشركات",
  "/intake": "طلبات واتساب",
  "/calculator": "حاسبة الجمارك",
  "/tasks": "المهام والعمليات",
  "/team": "فريق العمل",
  "/notifications": "الإشعارات",
  "/reports": "التقارير والإحصائيات",
  "/settings": "الإعدادات",
  "/profile": "حسابي",
};

export function Header({
  role,
  currentUser,
  profile,
  userEmail,
  unreadNotificationsCount = 0,
  expiryAlert = null,
  onOpenMobileMenu,
}: HeaderProps) {
  const pathname = usePathname();
  const [prevExpiryProp, setPrevExpiryProp] = useState<HeaderExpiryAlert | null>(expiryAlert);
  const [liveExpiryAlert, setLiveExpiryAlert] = useState<HeaderExpiryAlert | null>(expiryAlert);
  const pageTitle = PAGE_TITLES[pathname] || "لوحة التحكم";
  const activeRole = role ?? currentUser?.role ?? "customer";
  const displayName = currentUser?.fullName || profile?.full_name || userEmail || "المستخدم";

  if (expiryAlert !== prevExpiryProp) {
    setPrevExpiryProp(expiryAlert);
    setLiveExpiryAlert(expiryAlert);
  }

  useEffect(() => {
    const handleExpiryUpdate = (event: Event) => {
      const detail = (event as CustomEvent<HeaderExpiryAlert | null>).detail;
      setLiveExpiryAlert(detail ?? null);
    };
    window.addEventListener(COMPANY_EXPIRY_UPDATED_EVENT, handleExpiryUpdate);
    return () => {
      window.removeEventListener(COMPANY_EXPIRY_UPDATED_EVENT, handleExpiryUpdate);
    };
  }, []);

  return (
    <header className="app-header" aria-label="الشريط العلوي">
      {/* ─── Right: Mobile Menu + Current Page Title ────────────────────────── */}
      <div className="app-header__right">
        {onOpenMobileMenu && (
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onOpenMobileMenu}
            aria-label="فتح القائمة الرئيسية"
          >
            <DynamicIcon name="Menu" size={22} />
          </button>
        )}

        <div className="app-header__title-wrapper">
          <h1 className="app-header__title">{pageTitle}</h1>
        </div>
      </div>

      {/* ─── Left: Expiry Alert, Theme Toggle, Notifications & User Summary ── */}
      <div className="app-header__left">
        {liveExpiryAlert && (
          <Link
            href={liveExpiryAlert.href}
            role="status"
            title={liveExpiryAlert.title}
            aria-label={liveExpiryAlert.title}
            className={`header-expiry-alert ${
              liveExpiryAlert.state === "expired"
                ? "header-expiry-alert--expired"
                : "header-expiry-alert--expiring"
            }`}
          >
            <DynamicIcon name="AlertTriangle" size={15} />
            <span>{liveExpiryAlert.label}</span>
          </Link>
        )}

        {/* Theme Toggle */}
        <ThemeToggle variant="icon" />

        {/* Notification Bell */}
        <Link
          href="/notifications"
          className="header-icon-btn"
          aria-label={
            unreadNotificationsCount > 0
              ? `عرض الإشعارات (${unreadNotificationsCount} غير مقروء)`
              : "عرض الإشعارات"
          }
          title={
            unreadNotificationsCount > 0
              ? `الإشعارات (${unreadNotificationsCount} جديدة)`
              : "الإشعارات"
          }
        >
          <DynamicIcon name="Bell" size={20} />
          {unreadNotificationsCount > 0 ? (
            <span className="header-icon-btn__badge-count" aria-hidden="true">
              {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
            </span>
          ) : null}
        </Link>

        {/* User Mini Profile */}
        <div className="header-user">
          <Avatar
            name={displayName}
            src={profile?.avatar_url}
            size="sm"
            className="header-user__avatar"
          />
          <div className="header-user__details">
            <span className="header-user__name">{displayName}</span>
            {activeRole && <RoleBadge role={activeRole} />}
          </div>
        </div>
      </div>
    </header>
  );
}
