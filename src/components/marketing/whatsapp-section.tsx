import type { CSSProperties } from "react";
import {
  FileCheck,
  MessageCircle,
  MessageSquare,
  PackageCheck,
} from "lucide-react";
import {
  landingContact,
  landingWhatsappCopy,
  type LandingWhatsappStepIcon,
} from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

function renderStepIcon(icon: LandingWhatsappStepIcon) {
  switch (icon) {
    case "MessageSquare":
      return <MessageSquare size={20} aria-hidden="true" />;
    case "FileCheck":
      return <FileCheck size={20} aria-hidden="true" />;
    case "PackageCheck":
      return <PackageCheck size={20} aria-hidden="true" />;
  }
}

export function WhatsappSection() {
  const whatsappUrl = `https://wa.me/${landingContact.whatsapp}`;

  return (
    <section
      id="whatsapp"
      className="landing-section"
      aria-labelledby="landing-whatsapp-title"
    >
      <div className="landing-container">
        <div className="landing-whatsapp">
          <div className="landing-whatsapp__content" data-reveal="">
            <LandingBadge>{landingWhatsappCopy.eyebrow}</LandingBadge>
            <h2
              id="landing-whatsapp-title"
              className="landing-section__title"
            >
              {landingWhatsappCopy.title}
              {landingWhatsappCopy.titleTail && (
                <>
                  {" "}
                  <span className="landing-section__title-tail">
                    {landingWhatsappCopy.titleTail}
                  </span>
                </>
              )}
            </h2>
            <p className="landing-section__lead">{landingWhatsappCopy.lead}</p>
            {/* Placeholder WhatsApp number — update landingContact.whatsapp in src/config/landing.ts before going live */}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-cta landing-cta--primary"
            >
              <MessageCircle size={18} aria-hidden="true" />
              {landingWhatsappCopy.ctaLabel}
            </a>
          </div>

          <ol className="landing-whatsapp__steps">
            {landingWhatsappCopy.steps.map((step, index) => (
              <li
                key={step.number}
                className="landing-step"
                data-reveal=""
                style={{ "--reveal-delay": `${Math.min(index * 70, 280)}ms` } as RevealStyle}
              >
                <span className="landing-step__icon">
                  {renderStepIcon(step.icon)}
                </span>
                <div className="landing-step__body">
                  <h3 className="landing-step__title">{step.title}</h3>
                  <p className="landing-step__desc">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
