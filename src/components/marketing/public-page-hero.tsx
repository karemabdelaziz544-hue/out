import { LandingBadge } from "@/components/marketing/landing-badge";

interface PublicPageHeroProps {
  badge: string;
  title: string;
  lead: string;
}

export function PublicPageHero({ badge, title, lead }: PublicPageHeroProps) {
  return (
    <section className="landing-band public-hero">
      <div className="landing-container public-hero__inner">
        <div className="landing-fade-up landing-fade-up--1">
          <LandingBadge reveal={false}>{badge}</LandingBadge>
        </div>

        <h1 className="public-hero__title landing-fade-up landing-fade-up--2">
          {title}
        </h1>

        <p className="public-hero__lead landing-fade-up landing-fade-up--3">
          {lead}
        </p>
      </div>
    </section>
  );
}
