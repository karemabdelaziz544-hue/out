import type { ReactNode } from "react";
import { PublicSiteShell } from "@/components/marketing/public-site-shell";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicSiteShell>{children}</PublicSiteShell>;
}
