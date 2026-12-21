import { brand } from "@/config/app";
import { ThemeToggle } from "@/components/theme/theme-toggle";

interface AuthShellProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
}

const AUTH_HIGHLIGHTS = [
  "تخليص جمركي متكامل عبر 10 مراحل تشغيلية واضحة",
  "إدارة المستندات ومطابقة أرقام ACID ونموذج 46",
  "متابعة لحظية للفواتير والتسعير والتسويات المالية",
] as const;

export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="auth-shell" dir="rtl">
      {/* Right Brand Column (Desktop >= 960px) */}
      <aside className="auth-shell__brand" aria-label="هوية منصة OUT">
        <div className="auth-shell__backdrop" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/marketing/ports/01.jpg"
            alt=""
            className="auth-shell__backdrop-img"
            loading="eager"
            decoding="async"
          />
          <div className="auth-shell__backdrop-tint" />
          <div className="auth-shell__backdrop-scrim" />
          <div className="auth-shell__ambient-glow" />
        </div>
        <div className="auth-shell__brand-top">
          <div className="auth-shell__logo-row">
            <span className="auth-shell__logo-mark" aria-hidden="true">
              {brand.name}
            </span>
            <div>
              <h1 className="auth-shell__brand-name">{brand.name}</h1>
              <p className="auth-shell__brand-sub">{brand.tagline}</p>
            </div>
          </div>

          <div className="auth-shell__hero">
            <h2 className="auth-shell__hero-title">
              بوابة إدارة الشحنات والتخليص الجمركي
            </h2>
            <p className="auth-shell__hero-desc">
              تابع شحناتك، اعتمد عروض الأسعار، وارفع مستندات الإفراج الجمركي من مكان واحد بوضوح تام.
            </p>
            <ul className="auth-shell__highlights">
              {AUTH_HIGHLIGHTS.map((item) => (
                <li key={item} className="auth-shell__highlight-item">
                  <span className="auth-shell__highlight-dot" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer className="auth-shell__brand-footer">
          © 2026 {brand.name} — {brand.tagline}
        </footer>
      </aside>

      {/* Form Column */}
      <div className="auth-shell__main">
        <header className="auth-shell__topbar">
          <div className="auth-shell__mobile-brand">
            <span className="auth-shell__mobile-mark">{brand.name}</span>
            <span className="auth-shell__mobile-tagline">{brand.tagline}</span>
          </div>
          <ThemeToggle variant="pill" />
        </header>

        <main className="auth-shell__content">
          <div className="auth-shell__panel">
            <div className="login-card">
              {title && <h2 className="login-card__title">{title}</h2>}
              {subtitle && <p className="login-card__subtitle">{subtitle}</p>}
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
