import Link from "next/link";
import { landingFinalCtaCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

export function FinalCtaSection() {
  return (
    <section
      className="landing-band landing-final-cta"
      aria-labelledby="landing-final-cta-title"
    >
      <div className="landing-final-cta__inner" data-reveal="">
        <LandingBadge>{landingFinalCtaCopy.eyebrow}</LandingBadge>
        <h2
          id="landing-final-cta-title"
          className="landing-section__title"
        >
          {landingFinalCtaCopy.title}
          {landingFinalCtaCopy.titleTail && (
            <>
              {" "}
              <span className="landing-section__title-tail">
                {landingFinalCtaCopy.titleTail}
              </span>
            </>
          )}
        </h2>
        <p className="landing-section__lead">{landingFinalCtaCopy.lead}</p>
        <div className="landing-final-cta__actions">
          <Link
            href={landingFinalCtaCopy.primaryCta.href}
            className="landing-cta landing-cta--primary"
          >
            {landingFinalCtaCopy.primaryCta.label}
          </Link>
          {landingFinalCtaCopy.secondaryCta && (
            <Link
              href={landingFinalCtaCopy.secondaryCta.href}
              className="landing-cta landing-cta--outline-light"
            >
              {landingFinalCtaCopy.secondaryCta.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
