import Link from "next/link";
import { Check } from "lucide-react";
import { landingHeroCardsCopy, landingHeroCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

export function LandingHero() {
  const { summaryCard, stationsCard, calculatorCard, srDescription } =
    landingHeroCardsCopy;

  return (
    <section className="landing-band landing-hero">
      <div className="landing-container landing-hero__inner">
        <div className="landing-fade-up landing-fade-up--1">
          <LandingBadge reveal={false}>{landingHeroCopy.eyebrow}</LandingBadge>
        </div>

        <h1 className="landing-hero__title landing-fade-up landing-fade-up--2">
          {landingHeroCopy.title}
        </h1>

        <div className="landing-fade-up landing-fade-up--3">
          <p className="landing-hero__lead">{landingHeroCopy.lead}</p>

          <div className="landing-hero__actions">
            <Link
              href={landingHeroCopy.primaryCta.href}
              className="landing-cta landing-cta--primary"
            >
              {landingHeroCopy.primaryCta.label}
            </Link>
            {landingHeroCopy.secondaryCta && (
              <Link
                href={landingHeroCopy.secondaryCta.href}
                className="landing-cta landing-cta--hero-secondary"
              >
                {landingHeroCopy.secondaryCta.label}
              </Link>
            )}
          </div>
        </div>

        <p className="landing-sr-only">{srDescription}</p>

        <div className="landing-hero__cards" aria-hidden="true">
          {/* Card 1 (start side): Shipment summary */}
          <div className="landing-hero-card landing-hero-card--start">
            <div className="landing-hero-card__title">{summaryCard.title}</div>
            <div className="landing-hero-card__row landing-hero-card__ref" dir="ltr">
              {summaryCard.reference}
            </div>
            <div className="landing-hero-card__row">{summaryCard.port}</div>
            <div className="landing-hero-card__track">
              <span className="landing-hero-card__fill" />
            </div>
            <div className="landing-hero-card__stage">{summaryCard.stageLabel}</div>
          </div>

          {/* Card 2 (middle): Shipment stations */}
          <div className="landing-hero-card landing-hero-card--middle">
            <div className="landing-hero-card__title">{stationsCard.title}</div>
            <ul className="landing-hero-card__stations">
              {stationsCard.rows.map((row, index) => {
                const isActive = index === stationsCard.rows.length - 1;
                return (
                  <li
                    key={row.key}
                    className={
                      isActive
                        ? "landing-hero-card__station-row landing-hero-card__station-row--active"
                        : "landing-hero-card__station-row"
                    }
                  >
                    <span className="landing-hero-card__dot" />
                    <span className="landing-hero-card__station-label">
                      {row.label}
                    </span>
                    {!isActive && (
                      <Check
                        size={14}
                        strokeWidth={2.25}
                        className="landing-hero-card__check"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Card 3 (end side): Customs calculator */}
          <div className="landing-hero-card landing-hero-card--end">
            <div className="landing-hero-card__title">{calculatorCard.title}</div>
            <div className="landing-hero-card__calc-rows">
              {calculatorCard.rows.map((row) => (
                <div key={row} className="landing-hero-card__row">
                  {row}
                </div>
              ))}
            </div>
            <div className="landing-hero-card__strip">
              {calculatorCard.footerStrip}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
