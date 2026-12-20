import type { ComponentType, CSSProperties } from "react";
import Link from "next/link";
import {
  Calculator,
  FileCheck,
  Files,
  MessageCircle,
  Package,
  Ship,
  type LucideProps,
} from "lucide-react";
import { landingServicesCopy, type LandingServiceIcon } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

const SERVICE_ICONS: Record<LandingServiceIcon, ComponentType<LucideProps>> = {
  Package,
  FileCheck,
  Files,
  Calculator,
  Ship,
  MessageCircle,
};

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export function ServicesSection() {
  return (
    <section
      id="services"
      className="landing-section"
      aria-labelledby="landing-services-title"
    >
      <div className="landing-container">
        <div className="landing-section__head" data-reveal="">
          <LandingBadge>{landingServicesCopy.eyebrow}</LandingBadge>
          <h2 id="landing-services-title" className="landing-section__title">
            {landingServicesCopy.title}
            {landingServicesCopy.titleTail && (
              <>
                {" "}
                <span className="landing-section__title-tail">
                  {landingServicesCopy.titleTail}
                </span>
              </>
            )}
          </h2>
          <p className="landing-section__lead">{landingServicesCopy.lead}</p>
        </div>

        <div className="landing-services">
          {landingServicesCopy.items.map((item, index) => {
            const Icon = SERVICE_ICONS[item.icon];
            const revealStyle: RevealStyle = {
              "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
            };
            return (
              <article
                key={item.title}
                className="landing-service-card"
                data-reveal=""
                style={revealStyle}
              >
                <span className="landing-service-card__icon" aria-hidden="true">
                  <Icon size={22} strokeWidth={1.75} />
                </span>
                <h3 className="landing-service-card__title">{item.title}</h3>
                <p className="landing-service-card__body">{item.body}</p>
                <Link href={item.href} className="landing-service-card__link">
                  {landingServicesCopy.ctaLabel}
                </Link>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
