import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { routes } from "@/config/app";
import { landingHeaderCopy, landingMetadata } from "@/config/landing";
import { getAuthUser } from "@/lib/auth/session";
import { SiteHeader } from "@/components/marketing/site-header";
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
 * Root page — redirects authenticated users to the dashboard and renders
 * the public marketing landing page for anonymous visitors.
 */
export default async function RootPage() {
  await connection();
  const user = await getAuthUser();
  if (user) {
    redirect(routes.dashboard);
  }

  return (
    <div className="landing-page">
      <noscript>
        <style>{`[data-reveal]{opacity:1;transform:none}`}</style>
      </noscript>
      <RevealObserver />
      <a href="#main" className="landing-skip-link">
        {landingHeaderCopy.skipToContentLabel}
      </a>
      <SiteHeader />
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
