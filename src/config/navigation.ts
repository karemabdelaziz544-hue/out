/**
 * Navigation Configuration
 *
 * Central configuration for role-based navigation menus across OUT platform.
 * Supports: customer, admin, manager, data_entry, scout, inspector.
 */

import type { UserRole, Permission } from "@/types";
import { routes } from "./app";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: string; // Lucide icon identifier
  badge?: string;
  permission?: Permission;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export type RoleNavigation = Record<UserRole, NavItem[]>;

// ─── Primary Role Menus ───────────────────────────────────────────────────────

export const ROLE_NAVIGATION: RoleNavigation = {
  // Customer navigation
  customer: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "company",
      label: "بيانات الشركة",
      href: routes.company,
      icon: "Building2",
    },
    {
      id: "my-shipments",
      label: "شحناتي",
      href: "/my-shipments",
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "my-documents",
      label: "مستنداتي",
      href: "/my-documents",
      icon: "FileText",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
    {
      id: "profile",
      label: "حسابي",
      href: "/profile",
      icon: "User",
    },
  ],

  // Admin navigation
  admin: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "customers",
      label: "العملاء",
      href: routes.customers,
      icon: "Users",
    },
    {
      id: "shipments",
      label: "الشحنات",
      href: routes.shipments,
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "intake",
      label: "طلبات واتساب",
      href: routes.intake,
      icon: "Phone",
    },
    {
      id: "documents",
      label: "المستندات",
      href: routes.documents,
      icon: "FileText",
    },
    {
      id: "company-expiry",
      label: "صلاحية الشركات",
      href: routes.companyExpiry,
      icon: "FileClock",
    },
    {
      id: "tasks",
      label: "المهام",
      href: routes.tasks,
      icon: "CheckSquare",
    },
    {
      id: "team",
      label: "الفريق",
      href: routes.team,
      icon: "UsersRound",
    },
    {
      id: "messages",
      label: "رسايل التواصل",
      href: routes.messages,
      icon: "Mail",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
    {
      id: "reports",
      label: "التقارير",
      href: routes.reports,
      icon: "BarChart3",
    },
  ],

  // Manager navigation (future ready)
  manager: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "customers",
      label: "العملاء",
      href: routes.customers,
      icon: "Users",
    },
    {
      id: "shipments",
      label: "الشحنات",
      href: routes.shipments,
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "intake",
      label: "طلبات واتساب",
      href: routes.intake,
      icon: "Phone",
    },
    {
      id: "documents",
      label: "المستندات",
      href: routes.documents,
      icon: "FileText",
    },
    {
      id: "tasks",
      label: "المهام",
      href: routes.tasks,
      icon: "CheckSquare",
    },
    {
      id: "team",
      label: "الفريق",
      href: routes.team,
      icon: "UsersRound",
    },
    {
      id: "messages",
      label: "رسايل التواصل",
      href: routes.messages,
      icon: "Mail",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
    {
      id: "reports",
      label: "التقارير",
      href: routes.reports,
      icon: "BarChart3",
    },
  ],

  // Data Entry navigation
  data_entry: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "customers",
      label: "العملاء",
      href: routes.customers,
      icon: "Users",
    },
    {
      id: "shipments",
      label: "الشحنات",
      href: routes.shipments,
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "documents",
      label: "المستندات",
      href: routes.documents,
      icon: "FileText",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
  ],

  // Scout navigation
  scout: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "shipments",
      label: "الشحنات",
      href: routes.shipments,
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
  ],

  // Inspector navigation
  inspector: [
    {
      id: "dashboard",
      label: "الرئيسية",
      href: routes.dashboard,
      icon: "LayoutDashboard",
    },
    {
      id: "shipments",
      label: "الشحنات",
      href: routes.shipments,
      icon: "Package",
    },
    {
      id: "calculator",
      label: "حاسبة الجمارك",
      href: routes.calculator,
      icon: "Calculator",
    },
    {
      id: "documents",
      label: "المستندات",
      href: routes.documents,
      icon: "FileText",
    },
    {
      id: "notifications",
      label: "الإشعارات",
      href: routes.notifications,
      icon: "Bell",
    },
  ],
};

// ─── Secondary Bottom Menu (Consistent across all roles) ─────────────────────

export const BOTTOM_NAVIGATION: NavItem[] = [
  {
    id: "settings",
    label: "الإعدادات",
    href: routes.settings,
    icon: "Settings",
    permission: "view:settings",
  },
];

/**
 * Get the navigation items for a specific role
 */
export function getNavigationForRole(
  role?: UserRole | null,
  options?: { trackingEnabled?: boolean },
): NavItem[] {
  const base = !role || !(role in ROLE_NAVIGATION)
    ? ROLE_NAVIGATION.customer
    : ROLE_NAVIGATION[role];
  if (options?.trackingEnabled === false) {
    return base.filter((item) => item.href !== routes.track);
  }
  return base;
}
