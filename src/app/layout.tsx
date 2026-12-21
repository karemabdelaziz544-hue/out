import type { Metadata } from "next";
import { cookies } from "next/headers";
import "@/styles/globals.css";
import { brand } from "@/config/app";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { NavigationProgress } from "@/components/ui/navigation-progress";
import { LoginTransitionOverlay } from "@/components/ui/login-transition-overlay";
import { ToastProvider } from "@/components/ui/toast";
import {
  getThemeInitScript,
  parseThemeCookie,
  THEME_COOKIE_NAME,
} from "@/lib/theme";

export const instant = false;

export const metadata: Metadata = {
  title: {
    default: brand.name,
    template: `%s | ${brand.name}`,
  },
  description: brand.tagline,
  robots: {
    index: false, // Internal platform — not for public indexing
    follow: false,
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const cookieTheme = parseThemeCookie(cookieStore.get(THEME_COOKIE_NAME)?.value);

  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme={cookieTheme ?? undefined}
      data-theme-source={cookieTheme ? "explicit" : undefined}
      style={cookieTheme ? { colorScheme: cookieTheme } : undefined}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: getThemeInitScript() }} />
      </head>
      <body>
        <ThemeProvider initialCookieTheme={cookieTheme}>
          <NavigationProgress />
          <LoginTransitionOverlay />
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
