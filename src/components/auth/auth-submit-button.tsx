/**
 * AuthSubmitButton Component
 *
 * Shared submit button for auth pages with an accessible loading state.
 */

"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AuthSubmitButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  loadingText: string;
  children: ReactNode;
}

export function AuthSubmitButton({
  isLoading = false,
  loadingText,
  disabled,
  className,
  children,
  ...props
}: AuthSubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={disabled || isLoading}
      aria-busy={isLoading}
      data-loading={isLoading ? "true" : undefined}
      className={cn(
        "login-form__submit",
        isLoading && "login-form__submit--loading",
        className,
      )}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 size={16} className="auth-submit__spinner" aria-hidden="true" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
