import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { LandingBadge } from "@/components/marketing/landing-badge";
import { howItWorksPageCopy } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export const metadata: Metadata = {
  title: howItWorksPageCopy.metadata.title,
  description: howItWorksPageCopy.metadata.description,
  robots: {
    // Flip to index: true once public marketing site placeholders are finalized
    index: false,
    follow: false,
  },
};

export default function HowItWorksPage() {
  return (
    <>
      <PublicPageHero
        badge={howItWorksPageCopy.hero.badge}
        title={howItWorksPageCopy.hero.title}
        lead={howItWorksPageCopy.hero.lead}
      />

      <section
        className="landing-section"
        aria-labelledby="how-it-works-stations-title"
      >
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>{howItWorksPageCopy.sectionBadge}</LandingBadge>
            <h2
              id="how-it-works-stations-title"
              className="landing-section__title"
            >
              {howItWorksPageCopy.sectionTitle}
            </h2>
          </div>

          <ol className="public-stepper">
            {howItWorksPageCopy.stations.map((station, index) => {
              const isLast = index === howItWorksPageCopy.stations.length - 1;
              return (
                <li
                  key={station.key}
                  className="public-stepper__item"
                  data-reveal=""
                  style={
                    {
                      "--reveal-delay": `${Math.min(index * 45, 280)}ms`,
                    } as RevealStyle
                  }
                >
                  <div className="public-stepper__rail" aria-hidden="true">
                    <span className="public-stepper__marker">
                      {station.number}
                    </span>
                    {!isLast && <span className="public-stepper__line" />}
                  </div>

                  <div className="public-stepper__card">
                    <h3 className="public-stepper__title">{station.title}</h3>
                    <p className="public-stepper__desc">
                      {station.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
