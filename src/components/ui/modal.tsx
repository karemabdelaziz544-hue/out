"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { DynamicIcon } from "./icon";
import { ModalBodySkeleton } from "./skeleton";

// ─── Ref-counted Body Scroll Lock with Scrollbar-Width Compensation ───────────

let activeModalLocks = 0;
let savedBodyOverflow = "";
let savedBodyPaddingInlineEnd = "";

function lockBodyScroll() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  if (activeModalLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedBodyPaddingInlineEnd = document.body.style.paddingInlineEnd;

    const scrollbarWidth = Math.max(
      0,
      window.innerWidth - document.documentElement.clientWidth,
    );

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      const currentPad = parseFloat(getComputedStyle(document.body).paddingInlineEnd || "0") || 0;
      document.body.style.paddingInlineEnd = `${currentPad + scrollbarWidth}px`;
    }
  }
  activeModalLocks += 1;
}

function unlockBodyScroll() {
  if (typeof document === "undefined") return;
  activeModalLocks = Math.max(0, activeModalLocks - 1);
  if (activeModalLocks === 0) {
    document.body.style.overflow = savedBodyOverflow;
    document.body.style.paddingInlineEnd = savedBodyPaddingInlineEnd;
  }
}

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export type ModalSize = "sm" | "md" | "lg" | "xl";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  headerVariant?: "dark" | "light";
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  feedback?: { type: "success" | "error"; text: string } | null;
  size?: ModalSize;
  isLoading?: boolean;
  preventClose?: boolean;
  ariaLabel?: string;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  headerVariant = "dark",
  headerExtra,
  footer,
  feedback = null,
  size = "lg",
  isLoading = false,
  preventClose = false,
  ariaLabel,
  className,
  bodyClassName,
  children,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const preventCloseRef = useRef(preventClose);

  useEffect(() => {
    onCloseRef.current = onClose;
    preventCloseRef.current = preventClose;
  }, [onClose, preventClose]);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;

    lockBodyScroll();

    const rafId = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!preventCloseRef.current) {
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === "Tab") {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !panel.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !panel.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown);
      unlockBodyScroll();
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        try {
          previouslyFocused.focus();
        } catch {
          // Element may no longer be in the DOM
        }
      }
    };
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !preventClose) {
      onClose();
    }
  };

  const modalContent = (
    <div
      className="modal-overlay"
      onClick={handleBackdropClick}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? ariaLabel : undefined}
        tabIndex={-1}
        className={cn("modal-panel", "modal-sheet", `modal-panel--${size}`, className)}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || badge || headerExtra) && (
          <div
            className={cn(
              "modal-header",
              headerVariant === "light" && "modal-header--light",
            )}
          >
            <div className="modal-header__main">
              {badge ? <span className="modal-header__badge">{badge}</span> : null}
              <div className="modal-header__text">
                {title ? (
                  <h2 id={titleId} className="modal-title">
                    {title}
                  </h2>
                ) : null}
                {subtitle ? <div className="modal-header__meta">{subtitle}</div> : null}
              </div>
            </div>

            <div className="ship-row ship-row--sm ship-shrink-0">
              {headerExtra}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(
                  "btn--icon",
                  headerVariant === "dark" && "btn--inverse",
                )}
                onClick={onClose}
                disabled={preventClose}
                aria-label="إغلاق النافذة"
                title="إغلاق"
              >
                <DynamicIcon name="X" size={16} />
              </Button>
            </div>
          </div>
        )}

        {feedback ? (
          <div
            role="status"
            className={cn(
              "modal-feedback",
              feedback.type === "success"
                ? "modal-feedback--success"
                : "modal-feedback--error",
            )}
          >
            <DynamicIcon
              name={feedback.type === "success" ? "Check" : "AlertTriangle"}
              size={15}
            />
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <div className={cn("modal-body", bodyClassName)} aria-busy={isLoading}>
          {isLoading ? <ModalBodySkeleton /> : children}
        </div>

        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
