/**
 * Auth Callback Handler Logic
 *
 * Extracted from `src/app/auth/callback/route.ts` so both the Next.js Route Handler
 * and unit tests exercise the exact same code path.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/config/app";
import { getSafeRedirectUrl } from "@/lib/auth/redirect";
import { RECOVERY_COOKIE_NAME } from "@/lib/auth/constants";

export interface AuthCallbackSupabaseLike {
  auth: {
    exchangeCodeForSession: (
      code: string,
    ) => Promise<{ error: { message: string } | null }>;
    verifyOtp: (params: {
      type: "recovery" | "email_change";
      token_hash: string;
    }) => Promise<{ error: { message: string } | null }>;
  };
}

function setRecoverySessionCookie(response: NextResponse): void {
  response.cookies.set(RECOVERY_COOKIE_NAME, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 15, // 15 minutes
  });
}

function mapTokenErrorToArabic(message: string): string {
  return message.toLowerCase().includes("expired")
    ? "رابط التأكيد منتهي الصلاحية، يرجى طلب رابط جديد."
    : "رابط التأكيد غير صالح أو تم استخدامه مسبقًا.";
}

export async function handleAuthCallback(
  request: Request,
  getClient: () => Promise<AuthCallbackSupabaseLike> = createClient,
): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const safeNext = getSafeRedirectUrl(rawNext, routes.dashboard);

  // Check for error parameters sent by Supabase Auth
  const errCode = searchParams.get("error_code");
  const errDesc = searchParams.get("error_description") || "";

  if (errCode || errDesc) {
    let arabicError = "فشلت عملية التحقق، يرجى المحاولة مجددًا.";
    if (errCode === "otp_expired" || errDesc.toLowerCase().includes("expired")) {
      arabicError = "رابط التأكيد منتهي الصلاحية، يرجى طلب رابط جديد.";
    } else if (errDesc.toLowerCase().includes("invalid")) {
      arabicError = "رابط التأكيد غير صالح أو تم استخدامه مسبقًا.";
    }

    return NextResponse.redirect(
      `${origin}${routes.login}?error=${encodeURIComponent(arabicError)}`,
    );
  }

  if (code) {
    const supabase = await getClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const targetUrl =
        safeNext === routes.dashboard
          ? `${origin}${routes.login}?confirmed=true`
          : `${origin}${safeNext}`;
      const response = NextResponse.redirect(targetUrl);

      if (safeNext.startsWith(routes.resetPassword)) {
        setRecoverySessionCookie(response);
      }

      return response;
    }

    const exchangeErrorMessage = mapTokenErrorToArabic(error.message);
    return NextResponse.redirect(
      `${origin}${routes.login}?error=${encodeURIComponent(exchangeErrorMessage)}`,
    );
  }

  if (type === "recovery" && tokenHash) {
    const supabase = await getClient();
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });

    if (!error) {
      const targetNext = rawNext ? safeNext : routes.resetPassword;
      const response = NextResponse.redirect(`${origin}${targetNext}`);
      setRecoverySessionCookie(response);
      return response;
    }

    const verifyErrorMessage = mapTokenErrorToArabic(error.message);
    return NextResponse.redirect(
      `${origin}${routes.login}?error=${encodeURIComponent(verifyErrorMessage)}`,
    );
  }

  if (type === "email_change" && tokenHash) {
    const supabase = await getClient();
    const { error } = await supabase.auth.verifyOtp({
      type: "email_change",
      token_hash: tokenHash,
    });

    if (!error) {
      const targetNext = rawNext
        ? safeNext
        : `${routes.profileSettings}?email_confirmed=1`;
      return NextResponse.redirect(`${origin}${targetNext}`);
    }

    const verifyErrorMessage = mapTokenErrorToArabic(error.message);
    return NextResponse.redirect(
      `${origin}${routes.login}?error=${encodeURIComponent(verifyErrorMessage)}`,
    );
  }

  return NextResponse.redirect(
    `${origin}${routes.login}?error=${encodeURIComponent("رمز المصادقة مفقود أو غير صالح.")}`,
  );
}
