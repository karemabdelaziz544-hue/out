"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun, X } from "lucide-react";
import { landingHeaderCopy } from "@/config/landing";
import { useOptionalTheme } from "@/components/theme/theme-provider";

const MOBILE_MENU_ID = "landing-mobile-menu";

export interface SiteHeaderProps {
  isAuthenticated?: boolean;
}

export function SiteHeader({ isAuthenticated = false }: SiteHeaderProps) {
  const pathname = usePathname() ?? "";
  const accountLink = isAuthenticated
    ? { label: "لوحة التحكم", href: "/dashboard" }
    : landingHeaderCopy.loginLink;
  const theme = useOptionalTheme();
  const isDark = theme
    ? theme.isHydrated || theme.preference !== "system"
      ? theme.resolvedTheme === "dark"
      : false
    : false;
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  // Track scroll position for subtle scrolled shadow state
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 8);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // Body scroll lock, Escape, outside click, resize close, and focus restoration
  useEffect(() => {
    if (!isMenuOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move keyboard focus to the first link inside the opened panel
    const firstLink = panelRef.current?.querySelector<HTMLAnchorElement>("a");
    firstLink?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        !panelRef.current?.contains(target) &&
        !headerRef.current?.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1080) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    window.addEventListener("resize", handleResize);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [isMenuOpen]);

  const closeMenu = () => setIsMenuOpen(false);

  return (
    <>
      <header
        ref={headerRef}
        className={
          isScrolled ? "landing-header landing-header--scrolled" : "landing-header"
        }
      >
        {/* Start side (right in RTL): circular OUT mark */}
        <Link
          href="/"
          prefetch={true}
          className="landing-brand"
          aria-label={landingHeaderCopy.homeAriaLabel}
        >
          <span className="landing-brand__name" dir="ltr">
            {landingHeaderCopy.brandName}
          </span>
        </Link>

        {/* Center: Desktop navigation */}
        <nav
          className="landing-nav"
          aria-label={landingHeaderCopy.navAriaLabel}
        >
          {landingHeaderCopy.navLinks.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "landing-nav__link landing-nav__link--active"
                    : "landing-nav__link"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* End side (left in RTL): Login/Dashboard link (lg+), Primary CTA, mobile menu toggle */}
        <div className="landing-header__actions">
          <Link
            href={accountLink.href}
            prefetch={true}
            className="landing-header__login"
          >
            {accountLink.label}
          </Link>

          <Link
            href={landingHeaderCopy.primaryCta.href}
            prefetch={true}
            className="landing-cta landing-cta--primary landing-cta--header"
          >
            {landingHeaderCopy.primaryCta.label}
          </Link>

          <button
            type="button"
            className="landing-theme-toggle"
            aria-label={
              isDark
                ? landingHeaderCopy.themeToggleToLightLabel
                : landingHeaderCopy.themeToggleLabel
            }
            aria-pressed={isDark}
            onClick={() => theme?.toggleTheme()}
          >
            {isDark ? (
              <Sun size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <button
            ref={menuButtonRef}
            type="button"
            className="landing-menu-btn"
            aria-expanded={isMenuOpen}
            aria-controls={MOBILE_MENU_ID}
            aria-label={
              isMenuOpen
                ? landingHeaderCopy.closeMenuLabel
                : landingHeaderCopy.openMenuLabel
            }
            onClick={() => setIsMenuOpen((prev) => !prev)}
          >
            {isMenuOpen ? (
              <X size={20} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Menu size={20} strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {isMenuOpen && (
        <>
          <div
            className="landing-mobile-menu__backdrop"
            aria-hidden="true"
            onClick={closeMenu}
          />
          <div
            id={MOBILE_MENU_ID}
            ref={panelRef}
            className="landing-mobile-menu__panel"
            role="navigation"
            aria-label={landingHeaderCopy.mobileNavAriaLabel}
          >
            {landingHeaderCopy.navLinks.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "landing-mobile-menu__link landing-mobile-menu__link--active"
                      : "landing-mobile-menu__link"
                  }
                  onClick={closeMenu}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href={accountLink.href}
              prefetch={true}
              className="landing-mobile-menu__link"
              onClick={closeMenu}
            >
              {accountLink.label}
            </Link>
          </div>
        </>
      )}
    </>
  );
}
