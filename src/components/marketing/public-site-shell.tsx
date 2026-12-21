import type { ReactNode } from "react";
import { landingHeaderCopy } from "@/config/landing";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { RevealObserver } from "@/components/marketing/reveal-observer";
import { PublicPrefetchLinks } from "@/components/marketing/public-prefetch-links";

interface PublicSiteShellProps {
  children: ReactNode;
  isAuthenticated?: boolean;
}

export function PublicSiteShell({
  children,
  isAuthenticated = false,
}: PublicSiteShellProps) {
  return (
    <div className="landing-page">
      <noscript>
        <style>{`[data-reveal]{opacity:1;transform:none}`}</style>
      </noscript>
      <PublicPrefetchLinks />
      <RevealObserver />
      <a href="#main" className="landing-skip-link">
        {landingHeaderCopy.skipToContentLabel}
      </a>
      <SiteHeader isAuthenticated={isAuthenticated} />
      <main id="main" className="landing-main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
