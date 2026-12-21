import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Calculator,
  Check,
  FileCheck,
  Package,
  Ship,
} from "lucide-react";
import { PublicPageHero } from "@/components/marketing/public-page-hero";
import { PublicClosingCta } from "@/components/marketing/public-closing-cta";
import {
  servicesPageCopy,
  type ServicePageIcon,
} from "@/config/public-pages";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

const SERVICE_ICONS: Record<ServicePageIcon, typeof Package> = {
  Package,
  FileCheck,
  Calculator,
  Ship,
};

export const metadata: Metadata = {
  title: servicesPageCopy.metadata.title,
  description: servicesPageCopy.metadata.description,
  robots: {
    // Flip to index: true once public marketing site placeholders are finalized
    index: false,
    follow: false,
  },
};

export default function ServicesPage() {
  return (
    <>
      <PublicPageHero
        badge={servicesPageCopy.hero.badge}
        title={servicesPageCopy.hero.title}
        lead={servicesPageCopy.hero.lead}
      />

      <section className="landing-section" aria-label={servicesPageCopy.hero.title}>
        <div className="landing-container">
          <div className="public-services-grid">
            {servicesPageCopy.blocks.map((block, index) => {
              const Icon = SERVICE_ICONS[block.icon];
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
                    <h2 className="public-service-block__title">
                      {block.title}
                    </h2>
                  </div>

                  <p className="public-service-block__body">{block.body}</p>

                  <div className="public-service-block__bottom">
                    <ul className="public-service-block__list">
                      {block.bullets.map((bullet) => (
                        <li key={bullet} className="public-service-block__bullet">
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

                    <div className="public-service-block__footer">
                      <Link
                        href={block.href}
                        className="public-service-block__cta"
                      >
                        <span>{servicesPageCopy.ctaLabel}</span>
                        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
                      </Link>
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
