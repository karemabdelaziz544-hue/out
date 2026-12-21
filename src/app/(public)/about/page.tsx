import type { CSSProperties } from "react";
import type { Metadata } from "next";
import {
  Calculator,
  Eye,
  FolderOpen,
  MessageCircle,
  ReceiptText,
  Users,
} from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { LandingBadge } from "@/components/marketing/landing-badge";
import {
  companyMetrics,
  getVisibleCompanyMetrics,
} from "@/lib/public/company-metrics";
import { aboutPageCopy, type AboutFeatureIcon } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

const FEATURE_ICONS: Record<AboutFeatureIcon, typeof Eye> = {
  Eye,
  FolderOpen,
  ReceiptText,
  Users,
  MessageCircle,
  Calculator,
};

export const metadata: Metadata = {
  title: aboutPageCopy.metadata.title,
  description: aboutPageCopy.metadata.description,
  alternates: {
    canonical: aboutPageCopy.metadata.canonical,
  },
  openGraph: {
    title: `${aboutPageCopy.metadata.title} | OUT`,
    description: aboutPageCopy.metadata.description,
    url: aboutPageCopy.metadata.canonical,
    type: "website",
  },
  robots: {
    // Flip to index: true once verified company figures and contact channels are finalized
    index: false,
    follow: false,
  },
};

export default function AboutPage() {
  const { items: visibleMetrics, portsList, shouldRenderBand } =
    getVisibleCompanyMetrics(companyMetrics);

  return (
    <>
      <PublicPageHero
        badge={aboutPageCopy.hero.badge}
        title={aboutPageCopy.hero.title}
        lead={aboutPageCopy.hero.lead}
      />

      {/* Intro Section */}
      <section className="landing-section public-intro-section">
        <div className="landing-container public-intro-stack">
          {aboutPageCopy.introParagraphs.map((paragraph, index) => (
            <p
              key={index}
              className="public-intro"
              data-reveal=""
              style={
                {
                  "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                } as RevealStyle
              }
            >
              {paragraph}
            </p>
          ))}
        </div>
      </section>

      {/* Why OUT Section */}
      <section className="landing-section" aria-labelledby="about-why-title">
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>{aboutPageCopy.whySection.badge}</LandingBadge>
            <h2 id="about-why-title" className="landing-section__title">
              {aboutPageCopy.whySection.title}
            </h2>
          </div>

          <div className="public-features-grid">
            {aboutPageCopy.whySection.cards.map((card, index) => {
              const Icon = FEATURE_ICONS[card.icon];
              return (
                <article
                  key={card.title}
                  className="public-feature-card"
                  data-reveal=""
                  style={
                    {
                      "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                    } as RevealStyle
                  }
                >
                  <div className="landing-service-card__icon" aria-hidden="true">
                    <Icon size={22} strokeWidth={1.75} />
                  </div>
                  <h3 className="public-feature-card__title">{card.title}</h3>
                  <p className="public-feature-card__body">{card.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* How We Work Section */}
      <section
        className="landing-section"
        aria-labelledby="about-how-we-work-title"
      >
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>{aboutPageCopy.howWeWorkSection.badge}</LandingBadge>
            <h2 id="about-how-we-work-title" className="landing-section__title">
              {aboutPageCopy.howWeWorkSection.title}
            </h2>
          </div>

          <div className="public-features-grid public-features-grid--3">
            {aboutPageCopy.howWeWorkSection.cards.map((card, index) => (
              <article
                key={card.title}
                className="public-feature-card"
                data-reveal=""
                style={
                  {
                    "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                  } as RevealStyle
                }
              >
                <h3 className="public-feature-card__title">{card.title}</h3>
                <p className="public-feature-card__body">{card.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Team Roles Section */}
      <section className="landing-section" aria-labelledby="about-team-title">
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>{aboutPageCopy.teamSection.badge}</LandingBadge>
            <h2 id="about-team-title" className="landing-section__title">
              {aboutPageCopy.teamSection.title}
            </h2>
          </div>

          <div className="public-features-grid public-features-grid--3">
            {aboutPageCopy.teamSection.cards.map((member, index) => (
              <article
                key={member.title}
                className="public-feature-card public-feature-card--compact"
                data-reveal=""
                style={
                  {
                    "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                  } as RevealStyle
                }
              >
                <h3 className="public-feature-card__title">{member.title}</h3>
                <p className="public-feature-card__body">{member.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Conditional Metrics Band — hidden entirely when all three metrics are null */}
      {shouldRenderBand && (
        <section
          className="landing-band public-metrics-band landing-section"
          aria-labelledby="about-numbers-title"
        >
          <div className="landing-container">
            <div className="landing-section__head" data-reveal="">
              <LandingBadge>{aboutPageCopy.numbersSection.badge}</LandingBadge>
              <h2 id="about-numbers-title" className="landing-section__title">
                {aboutPageCopy.numbersSection.title}
              </h2>
            </div>

            <div className="public-metrics-grid">
              {visibleMetrics.map((item, index) => (
                <div
                  key={item.key}
                  className="public-metric-card"
                  data-reveal=""
                  style={
                    {
                      "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                    } as RevealStyle
                  }
                >
                  <span className="public-metric-card__value">
                    {item.value.toLocaleString("ar-EG")}
                  </span>
                  <span className="public-metric-card__label">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            {portsList && (
              <p className="public-metrics-ports" data-reveal="">
                {aboutPageCopy.numbersSection.portsListPrefix}{" "}
                {portsList.join("، ")}
              </p>
            )}
          </div>
        </section>
      )}

      <PublicClosingCta />
    </>
  );
}
