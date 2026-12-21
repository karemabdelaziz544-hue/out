import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { ContactForm } from "@/components/marketing/contact-form";
import { contactPageCopy, type ContactCardIcon } from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

const CONTACT_ICONS: Record<ContactCardIcon, typeof Phone> = {
  MessageCircle,
  Phone,
  Mail,
  MapPin,
  Clock,
};

export const metadata: Metadata = {
  title: contactPageCopy.metadata.title,
  description: contactPageCopy.metadata.description,
  robots: {
    // Flip to index: true once real verified contact details replace placeholders
    index: false,
    follow: false,
  },
};

export default function ContactPage() {
  return (
    <>
      <PublicPageHero
        badge={contactPageCopy.hero.badge}
        title={contactPageCopy.hero.title}
        lead={contactPageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={contactPageCopy.cardsTitle}>
        <div className="landing-container public-contact-layout">
          {/* Contact Info Cards — clearly marked placeholders */}
          <div className="public-contact-info">
            <div className="public-contact-info__head" data-reveal="">
              <h2 className="public-contact-info__title">
                {contactPageCopy.cardsTitle}
              </h2>
              <p className="public-contact-info__subtitle">
                {contactPageCopy.cardsSubtitle}
              </p>
            </div>

            <div className="public-contact-cards">
              {contactPageCopy.contactCards.map((card, index) => {
                const Icon = CONTACT_ICONS[card.icon];
                return (
                  <div
                    key={card.key}
                    className="public-contact-card"
                    data-reveal=""
                    style={
                      {
                        "--reveal-delay": `${Math.min(index * 60, 280)}ms`,
                      } as RevealStyle
                    }
                  >
                    <div
                      className="landing-service-card__icon public-contact-card__icon"
                      aria-hidden="true"
                    >
                      <Icon size={20} strokeWidth={1.75} />
                    </div>
                    <div className="public-contact-card__body">
                      <div className="public-contact-card__top">
                        <span className="public-contact-card__label">
                          {card.label}
                        </span>
                        {/* Placeholder badge — remove once real contact value is set */}
                        <span className="public-contact-card__placeholder-tag">
                          {contactPageCopy.placeholderBadge}
                        </span>
                      </div>
                      <span className="public-contact-card__value">
                        {card.value}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Real Submission Form */}
          <ContactForm />
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
