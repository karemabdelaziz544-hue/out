import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { routes } from "@/config/app";
import { landingMetadata } from "@/config/landing";
import { getAuthUser } from "@/lib/auth/session";
import { SiteHeader } from "@/components/marketing/site-header";
import { LandingHero } from "@/components/marketing/landing-hero";
import { PortsStrip } from "@/components/marketing/ports-strip";
import { ServicesSection } from "@/components/marketing/services-section";
import { StagesSection } from "@/components/marketing/stages-section";
import { PortalSection } from "@/components/marketing/portal-section";
import { CalculatorSection } from "@/components/marketing/calculator-section";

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
      <SiteHeader />
      <main className="landing-main">
        <LandingHero />
        <PortsStrip />
        {/* Part 2 sections */}
        <ServicesSection />
        <StagesSection />
        <PortalSection />
        <CalculatorSection />
        {/* Part 3 sections will be inserted here */}
      </main>
    </div>
  );
}
