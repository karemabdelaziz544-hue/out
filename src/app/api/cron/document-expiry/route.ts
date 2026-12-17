import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runDocumentExpiryReminders } from "@/lib/company/expiry-reminders";

function isAuthorizedCronRequest(request: NextRequest): {
  authorized: boolean;
  reason?: string;
} {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return { authorized: false, reason: "CRON_SECRET_MISSING" };
  }

  const authHeader = request.headers.get("authorization")?.trim() || "";
  const headerSecret = request.headers.get("x-cron-secret")?.trim() || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const candidate = headerSecret || bearerToken;
  if (!candidate) {
    return { authorized: false, reason: "MISSING_TOKEN" };
  }

  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(configuredSecret, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { authorized: false, reason: "INVALID_TOKEN" };
  }

  return { authorized: true };
}

async function handleCron(request: NextRequest) {
  const authCheck = isAuthorizedCronRequest(request);
  if (!authCheck.authorized) {
    const status = authCheck.reason === "CRON_SECRET_MISSING" ? 500 : 401;
    return NextResponse.json(
      { ok: false, error: "غير مصرح بتشغيل مهمة التذكير." },
      { status },
    );
  }

  try {
    const result = await runDocumentExpiryReminders();
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error("[cron/document-expiry] Failed:", err);
    return NextResponse.json(
      { ok: false, error: "تعذر تنفيذ فحص صلاحية مستندات الشركات." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}
