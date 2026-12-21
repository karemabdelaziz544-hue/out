import type { ReactNode } from "react";
import Link from "next/link";
import { LandingBadge } from "@/components/marketing/landing-badge";
import { publicClosingCtaCopy } from "@/config/public-pages";

export interface PublicClosingCtaProps {
  footnote?: ReactNode;
}

export function PublicClosingCta({ footnote }: PublicClosingCtaProps) {
  return (
    <section
      className="landing-band landing-final-cta"
      aria-labelledby="public-closing-cta-title"
    >
      <div className="landing-final-cta__inner" data-reveal="">
        <LandingBadge>{publicClosingCtaCopy.badge}</LandingBadge>
        <h2
          id="public-closing-cta-title"
          className="landing-section__title"
        >
          {publicClosingCtaCopy.title}
        </h2>
        <p className="landing-section__lead">{publicClosingCtaCopy.lead}</p>
        {footnote && (
          <p className="landing-section__lead public-closing-cta__note">
            {footnote}
          </p>
        )}
        <div className="landing-final-cta__actions">
          <Link
            href={publicClosingCtaCopy.primaryCta.href}
            className="landing-cta landing-cta--primary"
          >
            {publicClosingCtaCopy.primaryCta.label}
          </Link>
          <Link
            href={publicClosingCtaCopy.secondaryCta.href}
            className="landing-cta landing-cta--outline-light"
          >
            {publicClosingCtaCopy.secondaryCta.label}
          </Link>
        </div>
      </div>
    </section>
  );
}
