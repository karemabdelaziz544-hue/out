import Link from "next/link";
import { landingFooterCopy } from "@/config/landing";

export function SiteFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container">
        <div className="landing-footer__grid">
          <div className="landing-footer__brand">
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

          {landingFooterCopy.columns.map((column) => (
            <div key={column.title} className="landing-footer__col">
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
        </div>
      </div>

      <span className="landing-footer__wordmark" aria-hidden="true">
        {landingFooterCopy.brandName}
      </span>
    </footer>
  );
}
