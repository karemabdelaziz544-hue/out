import type { CSSProperties } from "react";
import Link from "next/link";
import { landingFooterCopy } from "@/config/landing";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export function SiteFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container">
        <div className="landing-footer__grid">
          <div
            className="landing-footer__brand"
            data-reveal=""
            style={{ "--reveal-delay": "0ms" } as RevealStyle}
          >
            <span className="landing-footer__brand-name">
              {landingFooterCopy.brandName}
            </span>
            <span className="landing-footer__brand-tagline">
              {landingFooterCopy.tagline}
            </span>
            <p className="landing-footer__desc">
              {landingFooterCopy.description}
            </p>
          </div>

          {landingFooterCopy.columns.map((column, index) => (
            <div
              key={column.title}
              className="landing-footer__col"
              data-reveal=""
              style={
                {
                  "--reveal-delay": `${Math.min((index + 1) * 70, 280)}ms`,
                } as RevealStyle
              }
            >
              <h3 className="landing-footer__col-title">{column.title}</h3>
              <ul className="landing-footer__list">
                {column.links.map((link) => (
                  <li key={`${column.title}-${link.href}`}>
                    <Link href={link.href} className="landing-footer__link">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="landing-footer__bottom">
          <p className="landing-footer__copyright">
            {landingFooterCopy.copyright}
          </p>
          <nav className="landing-footer__legal" aria-label="الروابط القانونية">
            {landingFooterCopy.legalLinks.map((link) => (
              <Link key={link.href} href={link.href} className="landing-footer__link">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <span className="landing-footer__wordmark" aria-hidden="true">
        {landingFooterCopy.brandName}
      </span>
    </footer>
  );
}
