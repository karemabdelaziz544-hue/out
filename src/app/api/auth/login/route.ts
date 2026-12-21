import { NextResponse } from "next/server";
import { loginAction } from "@/lib/auth/actions";

/**
 * Login Route Handler
 *
 * Delegates directly to `loginAction` without triggering Next.js Server Action
 * re-render of `/login` (which otherwise hits `redirectIfAuthenticated()` and
 * unmounts `LoginForm` before the persistent root skeleton overlay can paint).
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const result = await loginAction({ success: true }, formData);
    return NextResponse.json(result, {
      status: result.success ? 200 : 401,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[api/auth/login] login failed:", err);
    return NextResponse.json(
      {
        success: false,
        error: "حدث خطأ أثناء تسجيل الدخول، يرجى المحاولة مرة أخرى.",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
