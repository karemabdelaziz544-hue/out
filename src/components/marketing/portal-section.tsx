import type { CSSProperties } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { landingPortalCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export function PortalSection() {
  return (
    <section
      id="portal"
      className="landing-section"
      aria-labelledby="landing-portal-title"
    >
      <div className="landing-container">
        <div className="landing-portal">
          <div className="landing-portal__content" data-reveal="">
            <LandingBadge>{landingPortalCopy.eyebrow}</LandingBadge>
            <h2 id="landing-portal-title" className="landing-section__title">
              {landingPortalCopy.title}
              {landingPortalCopy.titleTail && (
                <>
                  {" "}
                  <span className="landing-section__title-tail">
                    {landingPortalCopy.titleTail}
                  </span>
                </>
              )}
            </h2>
            <p className="landing-section__lead">{landingPortalCopy.lead}</p>

            <ul className="landing-portal__points">
              {landingPortalCopy.points.map((point) => (
                <li key={point} className="landing-portal__point">
                  <Check
                    size={18}
                    strokeWidth={2.25}
                    className="landing-portal__check"
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>

            <div className="landing-portal__actions">
              <Link
                href={landingPortalCopy.primaryCta.href}
                className="landing-cta landing-cta--primary"
              >
                {landingPortalCopy.primaryCta.label}
              </Link>
              <Link
                href={landingPortalCopy.secondaryCta.href}
                className="landing-link-secondary"
              >
                {landingPortalCopy.secondaryCta.label}
              </Link>
            </div>
          </div>

          {/* Replace mock with public/marketing/customer-portal.png, alt "بوابة العميل في منصة OUT" */}
          <div
            className="landing-portal__mock"
            role="img"
            aria-label={landingPortalCopy.mockAriaLabel}
            data-reveal=""
            style={{ "--reveal-delay": "70ms" } as RevealStyle}
          >
            <div className="landing-portal__mock-header" aria-hidden="true">
              {landingPortalCopy.mockHeader}
            </div>

            {landingPortalCopy.stations.map((station, index) => {
              const state =
                index < 4 ? "completed" : index === 4 ? "current" : "upcoming";
              return (
                <div
                  key={station.key}
                  className={`landing-station landing-station--${state}`}
                  aria-hidden="true"
                >
                  <span className="landing-station__dot" />
                  <span className="landing-station__number" dir="ltr">
                    {station.number}
                  </span>
                  <span className="landing-station__label">{station.label}</span>
                  {state === "completed" && (
                    <Check
                      size={16}
                      strokeWidth={2.25}
                      className="landing-station__check"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
