import type { ReactNode } from "react";
import { getOptionalAuthUserFast } from "@/lib/auth/session";
import { PublicSiteShell } from "@/components/marketing/public-site-shell";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const user = await getOptionalAuthUserFast();
  return <PublicSiteShell isAuthenticated={Boolean(user)}>{children}</PublicSiteShell>;
}
