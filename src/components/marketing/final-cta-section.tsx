import Link from "next/link";
import { landingFinalCtaCopy } from "@/config/landing";

export function FinalCtaSection() {
  return (
    <section
      className="landing-final-cta"
      aria-labelledby="landing-final-cta-title"
    >
      <div className="landing-final-cta__inner">
        <span className="landing-eyebrow">{landingFinalCtaCopy.eyebrow}</span>
        <h2
          id="landing-final-cta-title"
          className="landing-section__title"
        >
          {landingFinalCtaCopy.title}
        </h2>
        <p className="landing-section__lead">{landingFinalCtaCopy.lead}</p>
        <div className="landing-final-cta__actions">
          <Link
            href={landingFinalCtaCopy.primaryCta.href}
            className="landing-cta landing-cta--primary"
          >
            {landingFinalCtaCopy.primaryCta.label}
          </Link>
          <Link
            href={landingFinalCtaCopy.secondaryCta.href}
            className="landing-cta landing-cta--outline-light"
          >
            {landingFinalCtaCopy.secondaryCta.label}
          </Link>
        </div>
      </div>
    </section>
  );
}
