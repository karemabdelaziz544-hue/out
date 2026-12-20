import { Plus } from "lucide-react";
import { landingFaqCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

export function FaqSection() {
  return (
    <section
      id="faq"
      className="landing-section"
      aria-labelledby="landing-faq-title"
    >
      <div className="landing-container">
        <div className="landing-section__head">
          <LandingBadge>{landingFaqCopy.eyebrow}</LandingBadge>
          <h2 id="landing-faq-title" className="landing-section__title">
            {landingFaqCopy.title}
            {landingFaqCopy.titleTail && (
              <>
                {" "}
                <span className="landing-section__title-tail">
                  {landingFaqCopy.titleTail}
                </span>
              </>
            )}
          </h2>
        </div>

        <div className="landing-faq">
          {landingFaqCopy.items.map((item) => (
            <details key={item.id} className="landing-faq__item">
              <summary className="landing-faq__summary">
                <span>{item.question}</span>
                <Plus
                  size={18}
                  className="landing-faq__icon"
                  aria-hidden="true"
                />
              </summary>
              <p className="landing-faq__answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
