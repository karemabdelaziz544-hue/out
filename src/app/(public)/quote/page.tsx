import type { Metadata } from "next";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { QuoteForm } from "@/components/marketing/quote-form";
import { quotePageCopy } from "@/config/public-pages";

export const metadata: Metadata = {
  title: quotePageCopy.metadata.title,
  description: quotePageCopy.metadata.description,
  robots: {
    index: false,
    follow: false,
  },
};

export default function QuotePage() {
  return (
    <>
      <PublicPageHero
        badge={quotePageCopy.hero.badge}
        title={quotePageCopy.hero.title}
        lead={quotePageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={quotePageCopy.hero.title}>
        <div className="landing-container">
          <QuoteForm />
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
