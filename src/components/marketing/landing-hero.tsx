import Link from "next/link";
import { Ship } from "lucide-react";
import { landingHeroCopy } from "@/config/landing";

export function LandingHero() {
  return (
    <section className="landing-container">
      <div className="landing-hero">
        <div className="landing-fade-up landing-fade-up--1">
          <span className="landing-eyebrow">
            <Ship
              size={16}
              strokeWidth={1.75}
              className="landing-eyebrow__icon"
              aria-hidden="true"
            />
            <span>{landingHeroCopy.eyebrow}</span>
          </span>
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
            <Link
              href={landingHeroCopy.secondaryCta.href}
              className="landing-cta landing-cta--secondary"
            >
              {landingHeroCopy.secondaryCta.label}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
