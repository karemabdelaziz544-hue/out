import { Plus } from "lucide-react";
import { landingFaqCopy } from "@/config/landing";

export function FaqSection() {
  return (
    <section
      id="faq"
      className="landing-section"
      aria-labelledby="landing-faq-title"
    >
      <div className="landing-container">
        <div className="landing-section__head landing-faq__head">
          <span className="landing-eyebrow">{landingFaqCopy.eyebrow}</span>
          <h2 id="landing-faq-title" className="landing-section__title">
            {landingFaqCopy.title}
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
