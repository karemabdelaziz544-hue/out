import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Calculator,
  Check,
  FileCheck,
  MapPin,
  MessageCircle,
  Package,
  Ship,
} from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import {
  contactInfo,
  getWhatsAppUrl,
} from "@/lib/public/contact-info";
import {
  servicesPageCopy,
  type ServicePageIcon,
} from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

const SERVICE_ICONS: Record<ServicePageIcon, typeof Package> = {
  Ship,
  Package,
  FileCheck,
  Calculator,
  MapPin,
  MessageCircle,
};

export const metadata: Metadata = {
  title: servicesPageCopy.metadata.title,
  description: servicesPageCopy.metadata.description,
  alternates: {
    canonical: servicesPageCopy.metadata.canonical,
  },
  openGraph: {
    title: `${servicesPageCopy.metadata.title} | OUT`,
    description: servicesPageCopy.metadata.description,
    url: servicesPageCopy.metadata.canonical,
    type: "website",
  },
  robots: {
    // Flip to index: true once public marketing site placeholders are finalized
    index: false,
    follow: false,
  },
};

export default function ServicesPage() {
  const whatsappUrl = getWhatsAppUrl(contactInfo);

  return (
    <>
      <PublicPageHero
        badge={servicesPageCopy.hero.badge}
        title={servicesPageCopy.hero.title}
        lead={servicesPageCopy.hero.lead}
      />

      <section
        className="landing-section"
        aria-labelledby="services-catalog-title"
      >
        <div className="landing-container">
          <h2 id="services-catalog-title" className="landing-sr-only">
            {servicesPageCopy.sectionSrTitle}
          </h2>
          <p className="landing-section__lead public-services-intro">
            {servicesPageCopy.introLead}
          </p>

          <div className="public-services-grid">
            {servicesPageCopy.blocks.map((block, index) => {
              const Icon = SERVICE_ICONS[block.icon];
              const useWhatsappLink = Boolean(block.isWhatsapp && whatsappUrl);
              const ctaLabel = useWhatsappLink
                ? servicesPageCopy.whatsappCtaLabel
                : block.ctaLabel;
              const ctaHref = useWhatsappLink ? whatsappUrl! : block.href;

              return (
                <article
                  key={block.key}
                  className="public-service-block"
                  style={
                    {
                      "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
                    } as RevealStyle
                  }
                >
                  <div className="public-service-block__head">
                    <div
                      className="landing-service-card__icon"
                      aria-hidden="true"
                    >
                      <Icon size={22} strokeWidth={1.75} />
                    </div>
                    <h3 className="public-service-block__title">
                      {block.title}
                    </h3>
                  </div>

                  <p className="public-service-block__body">{block.body}</p>

                  <div className="public-service-block__bottom">
                    <ul className="public-service-block__list">
                      {block.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="public-service-block__bullet"
                        >
                          <span
                            className="public-service-block__bullet-icon"
                            aria-hidden="true"
                          >
                            <Check size={14} strokeWidth={2.25} />
                          </span>
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>

                    {block.note && (
                      <p className="public-service-block__note">{block.note}</p>
                    )}

                    <div className="public-service-block__footer">
                      {useWhatsappLink ? (
                        <a
                          href={ctaHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="public-service-block__cta"
                        >
                          <span>{ctaLabel}</span>
                          <ArrowLeft
                            size={16}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <Link
                          href={ctaHref}
                          className="public-service-block__cta"
                        >
                          <span>{ctaLabel}</span>
                          <ArrowLeft
                            size={16}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <PublicClosingCta />
    </>
  );
}
