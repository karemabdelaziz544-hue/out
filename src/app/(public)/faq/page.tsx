import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { faqPageCopy } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export const metadata: Metadata = {
  title: faqPageCopy.metadata.title,
  description: faqPageCopy.metadata.description,
  robots: {
    // Flip to index: true once public marketing site placeholders are finalized
    index: false,
    follow: false,
  },
};

export default function FaqPage() {
  return (
    <>
      <PublicPageHero
        badge={faqPageCopy.hero.badge}
        title={faqPageCopy.hero.title}
        lead={faqPageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={faqPageCopy.hero.title}>
        <div className="landing-container">
          <div className="landing-faq">
            {faqPageCopy.items.map((item, index) => (
              <details
                key={item.id}
                className="landing-faq__item"
                data-reveal=""
                style={
                  {
                    "--reveal-delay": `${Math.min(index * 40, 280)}ms`,
                  } as RevealStyle
                }
              >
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

      <PublicClosingCta />
    </>
  );
}
