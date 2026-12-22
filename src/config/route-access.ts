/**
 * Authoritative Route Access Matrix
 *
 * Single source of truth used by Next.js proxy/middleware (`src/proxy.ts`)
 * and server-side route guards to enforce consistent role-based access control.
 * Every denied authenticated request lands on `/unauthorized`.
 */

import type { UserRole } from "@/types";

export const ALL_AUTHENTICATED_ROLES: UserRole[] = [
  "admin",
  "manager",
  "data_entry",
  "scout",
  "inspector",
  "customer",
];

export const STAFF_OPERATIONAL_ROLES: UserRole[] = [
  "admin",
  "manager",
  "data_entry",
  "scout",
  "inspector",
];

export interface RouteAccessRule {
  prefix: string;
  allowedRoles: UserRole[];
  exact?: boolean;
}

/**
 * Ordered from most-specific path to least-specific path.
 * First matching rule governs access.
 */
export const ROUTE_ACCESS_RULES: RouteAccessRule[] = [
  // Shared shipment creation flow (customers, admins & data_entry)
  {
    prefix: "/shipments/new",
    allowedRoles: ["customer", "admin", "data_entry"],
    exact: true,
  },

  // Admin-only routes
  { prefix: "/team", allowedRoles: ["admin"] },
  { prefix: "/documents", allowedRoles: ["admin"] },
  { prefix: "/company-documents", allowedRoles: ["admin"] },
  { prefix: "/company-expiry", allowedRoles: ["admin"] },

  // Admin, Manager & Data Entry routes
  { prefix: "/customers", allowedRoles: ["admin", "manager", "data_entry"] },

  // Admin & Manager routes
  { prefix: "/intake", allowedRoles: ["admin", "manager"] },
  { prefix: "/settings", allowedRoles: ["admin", "manager"] },
  { prefix: "/reports", allowedRoles: ["admin", "manager"] },
  { prefix: "/tasks", allowedRoles: ["admin", "manager"] },
  { prefix: "/messages", allowedRoles: ["admin", "manager"] },

  // Staff operational routes (never customers)
  { prefix: "/shipments", allowedRoles: STAFF_OPERATIONAL_ROLES },

  // Customer portal routes
  { prefix: "/my-shipments", allowedRoles: ["customer"] },
  { prefix: "/my-documents", allowedRoles: ["customer"] },
  { prefix: "/company", allowedRoles: ["customer"] },

  // Shared authenticated routes
  { prefix: "/calculator", allowedRoles: ALL_AUTHENTICATED_ROLES },
  { prefix: "/dashboard", allowedRoles: ALL_AUTHENTICATED_ROLES },
  { prefix: "/notifications", allowedRoles: ALL_AUTHENTICATED_ROLES },
  { prefix: "/profile", allowedRoles: ALL_AUTHENTICATED_ROLES },
];

function normalizePathname(pathname: string): string {
  if (!pathname) return "/";
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function getRouteAccessRule(pathname: string): RouteAccessRule | null {
  const normalized = normalizePathname(pathname);

  for (const rule of ROUTE_ACCESS_RULES) {
    if (rule.exact) {
      if (normalized === rule.prefix) return rule;
    } else if (
      normalized === rule.prefix ||
      normalized.startsWith(`${rule.prefix}/`)
    ) {
      return rule;
    }
  }

  return null;
}

export function isProtectedRoute(pathname: string): boolean {
  return getRouteAccessRule(pathname) !== null;
}

export function canRoleAccessRoute(
  role: UserRole | null | undefined,
  pathname: string,
): boolean {
  const rule = getRouteAccessRule(pathname);
  if (!rule) return true;
  if (!role) return false;
  return rule.allowedRoles.includes(role);
}
