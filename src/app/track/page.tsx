import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Clock, LogIn } from "lucide-react";
import { routes } from "@/config/app";
import { getOptionalAuthUserFast } from "@/lib/auth/session";
import {
  isPublicTrackingEnabled,
  PUBLIC_TRACKING_VISIBLE,
} from "@/lib/tracking/config";
import { SiteHeader } from "@/components/marketing/site-header";
import { PublicPrefetchLinks } from "@/components/marketing/public-prefetch-links";
import TrackingPageClient from "./tracking-page-client";

export const instant = false;

export const metadata: Metadata = {
  title: "تتبع الشحنات",
  description: "متابعة الشحنات عبر منصة OUT للتخليص الجمركي والخدمات اللوجستية.",
};

export default async function TrackPage() {
  await connection();

  if (!PUBLIC_TRACKING_VISIBLE) {
    redirect(routes.home);
  }

  const user = await getOptionalAuthUserFast();
  const isAuthenticated = Boolean(user);

  return (
    <div className="tracking-page-wrapper" dir="rtl">
      <PublicPrefetchLinks />
      <SiteHeader isAuthenticated={isAuthenticated} />

      {!isPublicTrackingEnabled() ? (
        <main
          className="tracking-results-section"
          style={{
            minHeight: "65vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "calc(var(--space-24) + var(--space-8)) 1rem 2rem",
          }}
        >
          <div
            role="status"
            style={{
              maxWidth: "480px",
              width: "100%",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "1rem",
              padding: "2.25rem 1.75rem",
              textAlign: "center",
              boxShadow: "var(--shadow-sm)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "0.875rem",
            }}
          >
            <div
              style={{
                width: "52px",
                height: "52px",
                borderRadius: "9999px",
                backgroundColor: "var(--color-accent-subtle)",
                color: "var(--color-warning)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              aria-hidden="true"
            >
              <Clock size={24} />
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: "1.35rem",
                fontWeight: 800,
                color: "var(--color-text-primary)",
              }}
            >
              الخدمة غير متاحة حالياً
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: "0.925rem",
                color: "var(--color-text-secondary)",
                lineHeight: 1.7,
              }}
            >
              الخدمة غير متاحة حالياً، حاول لاحقاً. يمكنك تسجيل الدخول إلى حسابك لمتابعة حالة شحناتك مباشرة.
            </p>

            <Link
              href="/login"
              className="btn btn--primary"
              style={{
                marginTop: "0.5rem",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <LogIn size={16} />
              <span>تسجيل الدخول لبوابة العملاء</span>
            </Link>
          </div>
        </main>
      ) : (
        <TrackingPageClient />
      )}
    </div>
  );
}
