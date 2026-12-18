"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { DynamicIcon } from "@/components/ui/icon";
import { Button } from "@/components/ui";
import {
  filterCountriesByQuery,
  findCountryByCode,
  findCountryByNameOrCode,
  type CountryOption,
} from "@/config/countries";

interface CountryOriginSelectProps {
  valueCode: string;
  valueName: string;
  onChange: (country: { code: string; nameAr: string } | null) => void;
  disabled?: boolean;
  required?: boolean;
  error?: string | null;
  id?: string;
}

export function CountryOriginSelect({
  valueCode,
  valueName,
  onChange,
  disabled = false,
  required = true,
  error = null,
  id,
}: CountryOriginSelectProps) {
  const generatedId = useId();
  const inputId = id || `country-origin-${generatedId}`;
  const listboxId = `${inputId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);

  const resolvedSelected = useMemo(
    () => findCountryByCode(valueCode) || findCountryByNameOrCode(valueName),
    [valueCode, valueName],
  );

  const [isOpen, setIsOpen] = useState(false);
  const [searchText, setSearchText] = useState<string>(
    resolvedSelected ? `${resolvedSelected.nameAr} (${resolvedSelected.code})` : valueName || "",
  );
  const [isTyping, setIsTyping] = useState(false);

  const displayValue = isTyping
    ? searchText
    : resolvedSelected
      ? `${resolvedSelected.nameAr} (${resolvedSelected.code})`
      : valueName || "";

  const filteredCountries = useMemo(
    () => filterCountriesByQuery(isTyping ? searchText : ""),
    [isTyping, searchText],
  );

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function selectCountry(c: CountryOption) {
    setIsTyping(false);
    setSearchText(`${c.nameAr} (${c.code})`);
    setIsOpen(false);
    onChange({ code: c.code, nameAr: c.nameAr });
  }

  function handleClear() {
    setIsTyping(false);
    setSearchText("");
    setIsOpen(false);
    onChange(null);
  }

  return (
    <div ref={containerRef} className="ship-field" style={{ position: "relative" }}>
      <label className="ship-label" htmlFor={inputId}>
        بلد المنشأ {required && <span style={{ color: "var(--color-danger)" }}>*</span>}
      </label>

      <div className="ship-row" style={{ gap: "0.35rem" }}>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={error ? "ship-input ship-input--error" : "ship-input"}
          value={displayValue}
          onFocus={() => {
            if (!disabled) {
              setIsOpen(true);
              setIsTyping(true);
              setSearchText("");
            }
          }}
          onChange={(e) => {
            setIsTyping(true);
            setSearchText(e.target.value);
            setIsOpen(true);
            if (!e.target.value.trim()) {
              onChange(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsOpen(false);
              setIsTyping(false);
            } else if (e.key === "Enter" && isOpen && filteredCountries.length > 0) {
              e.preventDefault();
              selectCountry(filteredCountries[0]);
            }
          }}
          placeholder="ابحث عن الدولة بالعربية (مثل: الصين) أو الرمز..."
          disabled={disabled}
        />

        {(resolvedSelected || valueName) && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            aria-label="مسح بلد المنشأ"
          >
            <DynamicIcon name="X" size={14} />
          </Button>
        )}
      </div>

      {isOpen && !disabled && (
        <ul
          id={listboxId}
          role="listbox"
          style={{
            position: "absolute",
            top: "100%",
            insetInlineStart: 0,
            insetInlineEnd: 0,
            zIndex: 40,
            margin: "0.25rem 0 0",
            padding: 0,
            listStyle: "none",
            maxHeight: "220px",
            overflowY: "auto",
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border-strong)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          {filteredCountries.length === 0 ? (
            <li
              style={{
                padding: "0.65rem 0.75rem",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              لا توجد دولة مطابقة لبحثك.
            </li>
          ) : (
            filteredCountries.slice(0, 60).map((country) => {
              const isSelected = resolvedSelected?.code === country.code;
              return (
                <li
                  key={country.code}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectCountry(country);
                  }}
                  style={{
                    padding: "0.55rem 0.75rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                    borderBottom: "1px solid var(--color-border)",
                    backgroundColor: isSelected
                      ? "var(--color-accent-subtle)"
                      : "transparent",
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-text-primary)",
                  }}
                >
                  <span style={{ fontWeight: isSelected ? 700 : 500 }}>{country.nameAr}</span>
                  <span
                    dir="ltr"
                    className="ship-ltr"
                    style={{
                      fontFamily: "var(--font-family-mono)",
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {country.code}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}

      {error && (
        <p
          id={`${inputId}-error`}
          role="alert"
          style={{
            marginTop: "0.3rem",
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
