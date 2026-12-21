import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Eye, FolderOpen, MessageCircle, ReceiptText } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { LandingBadge } from "@/components/marketing/landing-badge";
import { aboutPageCopy, type AboutFeatureIcon } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

const FEATURE_ICONS: Record<AboutFeatureIcon, typeof Eye> = {
  Eye,
  FolderOpen,
  ReceiptText,
  MessageCircle,
};

export const metadata: Metadata = {
  title: aboutPageCopy.metadata.title,
  description: aboutPageCopy.metadata.description,
  robots: {
    // Flip to index: true once placeholder metrics and contact channels are finalized
    index: false,
    follow: false,
  },
};

export default function AboutPage() {
  return (
    <>
      <PublicPageHero
        badge={aboutPageCopy.hero.badge}
        title={aboutPageCopy.hero.title}
        lead={aboutPageCopy.hero.lead}
      />

      {/* Intro Section */}
      <section className="landing-section public-intro-section">
        <div className="landing-container">
          <p className="public-intro" data-reveal="">
            {aboutPageCopy.intro}
          </p>
        </div>
      </section>

      {/* Why OUT Section */}
      <section
        className="landing-section"
        aria-labelledby="about-why-title"
      >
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

      {/* Numbers Section — placeholders intentionally set to "—" */}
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
            {aboutPageCopy.numbersSection.items.map((item, index) => (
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
                {/* Placeholder metric — replace with verified figure before launch */}
                <span className="public-metric-card__value">{item.value}</span>
                <span className="public-metric-card__label">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
