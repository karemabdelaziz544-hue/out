import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import { LandingBadge } from "@/components/marketing/landing-badge";
import { ContactForm } from "@/components/marketing/contact-form";
import {
  contactInfo,
  getEmailHref,
  getMapsHref,
  getPhoneHref,
  getWhatsAppUrl,
  type ContactInfoConfig,
} from "@/lib/public/contact-info";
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
  alternates: {
    canonical: contactPageCopy.metadata.canonical,
  },
  openGraph: {
    title: `${contactPageCopy.metadata.title} | OUT`,
    description: contactPageCopy.metadata.description,
    url: contactPageCopy.metadata.canonical,
    type: "website",
  },
  robots: {
    // Flip to index: true once real verified contact details replace placeholders
    index: false,
    follow: false,
  },
};

function resolveContactCard(
  key: (typeof contactPageCopy.placeholderCards)[number]["key"],
  contact: ContactInfoConfig,
): { value: string | null; href: string | null; external: boolean } {
  switch (key) {
    case "whatsapp": {
      const value = contact.whatsappNumber?.trim() || null;
      return { value, href: value ? getWhatsAppUrl(contact) : null, external: true };
    }
    case "phone": {
      const value = contact.phone?.trim() || null;
      return { value, href: value ? getPhoneHref(contact) : null, external: false };
    }
    case "email": {
      const value = contact.email?.trim() || null;
      return { value, href: value ? getEmailHref(contact) : null, external: false };
    }
    case "address": {
      const value = contact.address?.trim() || null;
      return { value, href: value ? getMapsHref(contact) : null, external: true };
    }
    case "workingHours": {
      const value = contact.workingHours?.trim() || null;
      return { value, href: null, external: false };
    }
  }
}

export default function ContactPage() {
  const hasWhatsapp = Boolean(getWhatsAppUrl(contactInfo));
  const cardsSubtitle = hasWhatsapp
    ? contactPageCopy.cardsSubtitleWithWhatsapp
    : contactPageCopy.cardsSubtitleWithoutWhatsapp;

  return (
    <>
      <PublicPageHero
        badge={contactPageCopy.hero.badge}
        title={contactPageCopy.hero.title}
        lead={contactPageCopy.hero.lead}
      />

      {/* Prep Checklist Section */}
      <section
        className="landing-section public-intro-section"
        aria-labelledby="contact-prep-title"
      >
        <div className="landing-container">
          <div className="landing-section__head" data-reveal="">
            <LandingBadge>{contactPageCopy.prepSection.badge}</LandingBadge>
            <h2 id="contact-prep-title" className="landing-section__title">
              {contactPageCopy.prepSection.title}
            </h2>
          </div>

          <div className="public-checklist-card" data-reveal="">
            <ul className="public-service-block__list public-checklist-card__list">
              {contactPageCopy.prepSection.items.map((item) => (
                <li key={item} className="public-service-block__bullet">
                  <span
                    className="public-service-block__bullet-icon"
                    aria-hidden="true"
                  >
                    <Check size={14} strokeWidth={2.25} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="public-checklist-card__footer">
              <p className="public-checklist-card__note">
                {contactPageCopy.prepSection.note}
              </p>
              <Link
                href={contactPageCopy.prepSection.ctaHref}
                className="public-service-block__cta"
              >
                <span>{contactPageCopy.prepSection.ctaLabel}</span>
                <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-section" aria-label={contactPageCopy.cardsTitle}>
        <div className="landing-container public-contact-layout">
          {/* Contact Info Cards — driven solely by contactInfo */}
          <div className="public-contact-info">
            <div className="public-contact-info__head" data-reveal="">
              <h2 className="public-contact-info__title">
                {contactPageCopy.cardsTitle}
              </h2>
              <p className="public-contact-info__subtitle">{cardsSubtitle}</p>
            </div>

            <div className="public-contact-cards">
              {contactPageCopy.placeholderCards.map((card, index) => {
                const Icon = CONTACT_ICONS[card.icon];
                const resolved = resolveContactCard(card.key, contactInfo);
                const isPlaceholder = !resolved.value;
                const displayValue = resolved.value ?? card.placeholderText;
                const style = {
                  "--reveal-delay": `${Math.min(index * 60, 280)}ms`,
                } as RevealStyle;

                const inner = (
                  <>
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
                        {isPlaceholder && (
                          <span className="public-contact-card__placeholder-tag">
                            {contactPageCopy.placeholderBadge}
                          </span>
                        )}
                      </div>
                      <span
                        className="public-contact-card__value"
                        dir={
                          !isPlaceholder &&
                          (card.key === "phone" ||
                            card.key === "whatsapp" ||
                            card.key === "email")
                            ? "ltr"
                            : undefined
                        }
                      >
                        {displayValue}
                      </span>
                    </div>
                  </>
                );

                if (resolved.href) {
                  return (
                    <a
                      key={card.key}
                      href={resolved.href}
                      target={resolved.external ? "_blank" : undefined}
                      rel={resolved.external ? "noopener noreferrer" : undefined}
                      className="public-contact-card public-contact-card--link"
                      data-reveal=""
                      style={style}
                    >
                      {inner}
                    </a>
                  );
                }

                return (
                  <div
                    key={card.key}
                    className="public-contact-card"
                    data-reveal=""
                    style={style}
                  >
                    {inner}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Real Submission Form */}
          <ContactForm contact={contactInfo} />
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
