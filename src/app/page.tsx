import type { Metadata } from "next";
import { connection } from "next/server";
import { landingHeaderCopy, landingMetadata } from "@/config/landing";
import { getOptionalAuthUserFast } from "@/lib/auth/session";
import { SiteHeader } from "@/components/marketing/site-header";
import { PublicPrefetchLinks } from "@/components/marketing/public-prefetch-links";
import { LandingHero } from "@/components/marketing/landing-hero";
import { PortsMarquee } from "@/components/marketing/ports-marquee";
import { RevealObserver } from "@/components/marketing/reveal-observer";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";
import { WhatsappSection } from "@/components/marketing/whatsapp-section";
import { FaqSection } from "@/components/marketing/faq-section";
import { FinalCtaSection } from "@/components/marketing/final-cta-section";
import { SiteFooter } from "@/components/marketing/site-footer";

export const instant = false;

export const metadata: Metadata = {
  title: {
    absolute: landingMetadata.title,
  },
  description: landingMetadata.description,
  robots: {
    // Flip to index: true once the real company phone and email are configured in src/config/landing.ts
    index: false,
    follow: false,
  },
};

/**
 * Root page — renders the public marketing landing page for all visitors.
 * Signed-in users stay on `/` cleanly and receive a direct dashboard link in the header.
 */
export default async function RootPage() {
  await connection();
  const user = await getOptionalAuthUserFast();
  const isAuthenticated = Boolean(user);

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
        <LandingHero />
        <PortsMarquee />
        {/* Part 2 sections */}
        <ServicesSection />
        <StagesSection />
        <PortalSection />
        <CalculatorSection />
        {/* Part 3 sections */}
        <WhatsappSection />
        <FaqSection />
        <FinalCtaSection />
      </main>
      <SiteFooter />
    </div>
  );
}
