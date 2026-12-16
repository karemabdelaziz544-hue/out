"use client";

import { DynamicIcon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useTheme } from "./theme-provider";

interface ThemeToggleProps {
  variant?: "icon" | "pill";
  className?: string;
}

export function ThemeToggle({
  variant = "icon",
  className,
}: ThemeToggleProps) {
  const { resolvedTheme, isHydrated, toggleTheme } = useTheme();

  const isDark = isHydrated ? resolvedTheme === "dark" : false;
  const label = !isHydrated
    ? "تبديل مظهر العرض"
    : isDark
      ? "التبديل إلى الوضع الفاتح"
      : "التبديل إلى الوضع الداكن";

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-pressed={isHydrated ? isDark : undefined}
        aria-label={label}
        title={label}
        className={cn("theme-toggle-pill", className)}
      >
        <DynamicIcon
          name={isDark ? "Sun" : "Moon"}
          size={16}
          aria-hidden="true"
        />
        <span>
          {!isHydrated ? "المظهر" : isDark ? "الوضع الفاتح" : "الوضع الداكن"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isHydrated ? isDark : undefined}
      aria-label={label}
      title={label}
      className={cn("header-icon-btn", className)}
    >
      <DynamicIcon
        name={isDark ? "Sun" : "Moon"}
        size={19}
        aria-hidden="true"
      />
    </button>
  );
}
