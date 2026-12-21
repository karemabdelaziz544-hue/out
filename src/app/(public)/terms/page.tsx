import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { termsPageCopy } from "@/config/public-pages";

export const metadata: Metadata = {
  title: termsPageCopy.metadata.title,
  description: termsPageCopy.metadata.description,
  robots: {
    index: false,
    follow: false,
  },
};

export default function TermsPage() {
  return (
    <>
      <PublicPageHero
        badge={termsPageCopy.hero.badge}
        title={termsPageCopy.hero.title}
        lead={termsPageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={termsPageCopy.hero.title}>
        <div className="landing-container">
          <div className="public-legal-wrap">
            <div className="public-legal-notice" role="note" data-reveal="">
              <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
              <span>{termsPageCopy.draftNotice}</span>
            </div>

            <article className="public-legal-article">
              {termsPageCopy.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="public-legal-section"
                  data-reveal=""
                >
                  <h2 className="public-legal-section__title">
                    {section.title}
                  </h2>
                  <p className="public-legal-section__body">{section.body}</p>
                </section>
              ))}
            </article>
          </div>
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
