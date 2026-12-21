import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { LandingBadge } from "@/components/marketing/landing-badge";
import { howItWorksPageCopy } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export const metadata: Metadata = {
  title: howItWorksPageCopy.metadata.title,
  description: howItWorksPageCopy.metadata.description,
  alternates: {
    canonical: howItWorksPageCopy.metadata.canonical,
  },
  openGraph: {
    title: `${howItWorksPageCopy.metadata.title} | OUT`,
    description: howItWorksPageCopy.metadata.description,
    url: howItWorksPageCopy.metadata.canonical,
    type: "website",
  },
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

      {/* Intro Section */}
      <section className="landing-section public-intro-section">
        <div className="landing-container">
          <p className="public-intro" data-reveal="">
            {howItWorksPageCopy.intro}
          </p>
        </div>
      </section>

      {/* Seven Stations Stepper */}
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
                    <dl className="public-stepper__meta">
                      <div className="public-stepper__meta-row">
                        <dt className="public-stepper__meta-label">
                          {howItWorksPageCopy.metaLabels.needed}:
                        </dt>
                        <dd className="public-stepper__meta-value">
                          {station.neededFromYou}
                        </dd>
                      </div>
                      <div className="public-stepper__meta-row">
                        <dt className="public-stepper__meta-label">
                          {howItWorksPageCopy.metaLabels.visible}:
                        </dt>
                        <dd className="public-stepper__meta-value">
                          {station.visibleInAccount}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Mapping: 7 customer stations -> 10 internal stages */}
      <section
        className="landing-section"
        aria-labelledby="how-it-works-mapping-title"
      >
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>
              {howItWorksPageCopy.mappingSection.badge}
            </LandingBadge>
            <h2
              id="how-it-works-mapping-title"
              className="landing-section__title"
            >
              {howItWorksPageCopy.mappingSection.title}
            </h2>
            <p className="landing-section__lead">
              {howItWorksPageCopy.mappingSection.lead}
            </p>
          </div>

          <div className="public-mapping-list" data-reveal="">
            <div className="public-mapping-list__head" aria-hidden="true">
              <span>{howItWorksPageCopy.mappingSection.columnHeaders.station}</span>
              <span>{howItWorksPageCopy.mappingSection.columnHeaders.stages}</span>
            </div>
            <ul className="public-mapping-list__rows">
              {howItWorksPageCopy.mappingSection.rows.map((row) => (
                <li key={row.station} className="public-mapping-list__row">
                  <span className="public-mapping-list__station">
                    {row.station}
                  </span>
                  <span className="public-mapping-list__stages">
                    {row.stages}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Notifications Section */}
      <section
        className="landing-section"
        aria-labelledby="how-it-works-notifications-title"
      >
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>
              {howItWorksPageCopy.notificationsSection.badge}
            </LandingBadge>
            <h2
              id="how-it-works-notifications-title"
              className="landing-section__title"
            >
              {howItWorksPageCopy.notificationsSection.title}
            </h2>
            <p className="landing-section__lead">
              {howItWorksPageCopy.notificationsSection.lead}
            </p>
          </div>

          <div className="public-checklist-card" data-reveal="">
            <ul className="public-service-block__list public-checklist-card__list">
              {howItWorksPageCopy.notificationsSection.items.map((item) => (
                <li key={item} className="public-service-block__bullet">
                  <span
                    className="public-service-block__bullet-icon"
                    aria-hidden="true"
                  >
                    <Check size={14} strokeWidth={2.25} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <PublicClosingCta
        footnote={
          <>
            {howItWorksPageCopy.faqFootnote.prefix}
            <Link
              href={howItWorksPageCopy.faqFootnote.linkHref}
              className="public-closing-cta__link"
            >
              {howItWorksPageCopy.faqFootnote.linkLabel}
            </Link>
            {howItWorksPageCopy.faqFootnote.suffix}
          </>
        }
      />
    </>
  );
}
