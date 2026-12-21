/**
 * Next.js Proxy (replaces deprecated middleware convention)
 *
 * Runs on every matched request.
 * Responsibilities:
 *  1. Refresh the Supabase auth session (required by @supabase/ssr)
 *  2. Protect routes — redirect unauthenticated users to /login
 *  3. Enforce the single-source-of-truth route RBAC matrix using server-side
 *     `profiles.role` (NEVER trusting JWT metadata) and always landing denied
 *     authenticated users on /unauthorized
 *  4. Redirect authenticated users away from auth pages
 */

import { NextResponse, type NextRequest } from "next/server";
import { createMiddlewareClient } from "@/lib/supabase/middleware";
import { routes } from "@/config/app";
import { canRoleAccessRoute, isProtectedRoute } from "@/config/route-access";
import { PUBLIC_TRACKING_VISIBLE } from "@/lib/tracking/config";
import type { UserRole } from "@/types";

/** Routes that authenticated users should be redirected away from */
const AUTH_ROUTES = ["/login", "/register", "/forgot-password"];

const SUPABASE_AUTH_COOKIE_RE = /^sb-.+-auth-token(?:\.\d+)?$/;

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;

  if (
    !PUBLIC_TRACKING_VISIBLE &&
    (pathname === routes.track || pathname.startsWith(`${routes.track}/`))
  ) {
    return NextResponse.redirect(new URL(routes.home, request.url));
  }

  const protectedPath = isProtectedRoute(pathname);
  const isAuthRoute = AUTH_ROUTES.some((route) => pathname.startsWith(route));
  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => SUPABASE_AUTH_COOKIE_RE.test(cookie.name));

  // Skip the Supabase network round-trip for anonymous visitors on public routes
  if (!protectedPath && !isAuthRoute && !hasAuthCookie) {
    return response;
  }

  let user = null;
  let supabase: ReturnType<typeof createMiddlewareClient> | null = null;

  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    try {
      // Always refresh the session — required by @supabase/ssr
      supabase = createMiddlewareClient(request, response);
      const { data } = await supabase.auth.getUser();
      user = data.user;
    } catch (error) {
      console.error("[proxy] Failed to refresh Supabase session:", error);
    }
  } else {
    console.error(
      "[proxy] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables.",
    );
  }

  // Redirect authenticated users away from auth routes
  if (user && isAuthRoute) {
    return NextResponse.redirect(new URL(routes.dashboard, request.url));
  }

  // Protect authenticated routes
  if (!user && protectedPath) {
    const loginUrl = new URL(routes.login, request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Enforce consistent route RBAC matrix server-side from public.profiles
  if (user && protectedPath && supabase) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: profile, error: profileError } = await (supabase.from("profiles") as any)
        .select("role, is_active")
        .eq("id", user.id)
        .maybeSingle();

      const resolvedRole = (profile?.role ?? null) as UserRole | null;
      const isActive = profile?.is_active !== false;

      if (profileError || !resolvedRole || !isActive || !canRoleAccessRoute(resolvedRole, pathname)) {
        return NextResponse.redirect(new URL(routes.unauthorized, request.url));
      }
    } catch (error) {
      console.error("[proxy] Failed to verify role for protected route:", {
        pathname,
        error,
      });
      return NextResponse.redirect(new URL(routes.unauthorized, request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     * - public assets
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
