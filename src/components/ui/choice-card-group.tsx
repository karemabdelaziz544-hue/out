"use client";

import React, { useRef } from "react";
import { Button } from "./button";
import { DynamicIcon, type IconName } from "./icon";
import { cn } from "@/lib/utils";

export interface ChoiceCardOption<T extends string = string> {
  value: T;
  title: string;
  description: string;
  icon: IconName;
}

export interface ChoiceCardGroupProps<T extends string = string> {
  id: string;
  name: string;
  label: string;
  required?: boolean;
  options: ReadonlyArray<ChoiceCardOption<T>>;
  value: T | "";
  onChange: (value: T) => void;
  disabled?: boolean;
  error?: string | null;
  columns?: 2 | 3;
}

/**
 * Accessible selectable card radio group built on the shared Button primitive.
 * Clicking anywhere on a card sets the choice, displays a distinct accent
 * selected state with check indicator, and preserves native FormData submission
 * via a hidden input.
 */
export function ChoiceCardGroup<T extends string>({
  id,
  name,
  label,
  required = false,
  options,
  value,
  onChange,
  disabled = false,
  error = null,
  columns = 2,
}: ChoiceCardGroupProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const gridClass = columns === 3 ? "ship-grid ship-grid--3" : "ship-grid ship-grid--2";

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;

    let nextIndex: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      nextIndex = (index + 1) % options.length;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      nextIndex = (index - 1 + options.length) % options.length;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetOption = options[nextIndex];
      onChange(targetOption.value);
      const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      buttons?.[nextIndex]?.focus();
    }
  };

  const hasSelection = options.some((opt) => opt.value === value);

  return (
    <div>
      <label
        id={labelId}
        style={{
          display: "block",
          fontSize: "var(--font-size-sm)",
          fontWeight: "var(--font-weight-medium)",
          marginBottom: "0.5rem",
        }}
      >
        {label}{" "}
        {required && <span style={{ color: "var(--color-warning)" }}>*</span>}
      </label>

      <input type="hidden" name={name} value={value} />

      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-required={required ? "true" : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={cn(gridClass, "ship-choice-group")}
      >
        {options.map((opt, index) => {
          const isSelected = value === opt.value;
          const tabIndex = isSelected || (!hasSelection && index === 0) ? 0 : -1;

          return (
            <Button
              key={opt.value}
              type="button"
              variant="ghost"
              size="lg"
              fullWidth
              role="radio"
              aria-checked={isSelected}
              data-selected={isSelected ? "true" : "false"}
              data-choice-value={opt.value}
              tabIndex={tabIndex}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className={cn(
                "ship-choice-card",
                isSelected && "ship-choice-card--selected",
                !isSelected && Boolean(error) && "ship-choice-card--error",
              )}
            >
              <span className="ship-choice-card__main">
                <span className="ship-choice-card__icon" aria-hidden="true">
                  <DynamicIcon name={opt.icon} size={20} />
                </span>
                <span className="ship-choice-card__content">
                  <span className="ship-choice-card__title">{opt.title}</span>
                  <span className="ship-choice-card__description">
                    {opt.description}
                  </span>
                </span>
              </span>
              <span className="ship-choice-card__indicator" aria-hidden="true">
                {isSelected ? <DynamicIcon name="Check" size={14} strokeWidth={3} /> : null}
              </span>
            </Button>
          );
        })}
      </div>

      {error && (
        <p
          id={errorId}
          role="alert"
          style={{
            marginTop: "0.375rem",
            marginBottom: 0,
            fontSize: "var(--font-size-xs)",
            color: "var(--color-danger)",
            fontWeight: 600,
          }}
        >
          {error}
        </p>
      )}
    </div>
  );
}
