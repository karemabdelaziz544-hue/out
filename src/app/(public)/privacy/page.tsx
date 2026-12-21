import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { privacyPageCopy } from "@/config/public-pages";
import { routes } from "@/config/app";

export const metadata: Metadata = {
  title: privacyPageCopy.metadata.title,
  description: privacyPageCopy.metadata.description,
  robots: {
    index: false,
    follow: false,
  },
};

export default function PrivacyPage() {
  return (
    <>
      <PublicPageHero
        badge={privacyPageCopy.hero.badge}
        title={privacyPageCopy.hero.title}
        lead={privacyPageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={privacyPageCopy.hero.title}>
        <div className="landing-container">
          <div className="public-legal-wrap">
            <div className="public-legal-notice" role="note" data-reveal="">
              <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
              <span>{privacyPageCopy.draftNotice}</span>
            </div>

            <article className="public-legal-article">
              {privacyPageCopy.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="public-legal-section"
                  data-reveal=""
                >
                  <h2 className="public-legal-section__title">
                    {section.title}
                  </h2>
                  <p className="public-legal-section__body">
                    {section.body}
                    {section.id === "privacy-contact" && (
                      <>
                        {" "}
                        <Link
                          href={routes.contact}
                          className="public-legal-link"
                        >
                          انتقل إلى صفحة تواصل معنا
                        </Link>
                        .
                      </>
                    )}
                  </p>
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
