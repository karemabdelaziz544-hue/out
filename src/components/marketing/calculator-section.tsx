import Link from "next/link";
import { landingCalculatorCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

export function CalculatorSection() {
  return (
    <section
      id="calculator"
      className="landing-band landing-calc-band landing-section"
      aria-labelledby="landing-calculator-title"
    >
      <div className="landing-container">
        <div className="landing-calc" data-reveal="">
          <div className="landing-calc__content">
            <LandingBadge>{landingCalculatorCopy.eyebrow}</LandingBadge>
            <h2 id="landing-calculator-title" className="landing-section__title">
              {landingCalculatorCopy.title}
              {landingCalculatorCopy.titleTail && (
                <>
                  {" "}
                  <span className="landing-section__title-tail">
                    {landingCalculatorCopy.titleTail}
                  </span>
                </>
              )}
            </h2>
            <p className="landing-section__lead">{landingCalculatorCopy.lead}</p>

            <div className="landing-portal__actions">
              <Link
                href={landingCalculatorCopy.primaryCta.href}
                className="landing-cta landing-cta--primary"
              >
                {landingCalculatorCopy.primaryCta.label}
              </Link>
              <Link
                href={landingCalculatorCopy.secondaryCta.href}
                className="landing-link-secondary"
              >
                {landingCalculatorCopy.secondaryCta.label}
              </Link>
            </div>
          </div>

          <div className="landing-calc__preview" aria-label={landingCalculatorCopy.eyebrow}>
            {landingCalculatorCopy.previewFields.map((field) => (
              <div key={field.id} className="landing-calc__field">
                <label htmlFor={field.id} className="landing-calc__label">
                  {field.label}
                </label>
                <input
                  id={field.id}
                  type="text"
                  disabled
                  aria-disabled="true"
                  tabIndex={-1}
                  placeholder={landingCalculatorCopy.previewPlaceholder}
                  className="landing-calc__input"
                />
              </div>
            ))}
            <p className="landing-calc__note">{landingCalculatorCopy.previewNote}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
