/**
 * Complete Arabic Countries Reference (ISO 3166-1 alpha-2)
 *
 * Uses built-in `Intl.DisplayNames` to derive standard Arabic and English
 * country names deterministically across Node and browser runtimes, with
 * normalized Arabic search helpers for RTL dropdown filtering.
 */

import { normalizeArabicForTariffSearch } from "../lib/tariff/normalize";

export interface CountryOption {
  code: string;
  nameAr: string;
  nameEn: string;
  searchText: string;
}

const EXCLUDED_REGION_CODES = new Set([
  // Supranational / pseudo / deprecated ISO-2 aliases
  "AC",
  "AN",
  "BU",
  "CP",
  "CS",
  "DD",
  "DG",
  "EA",
  "EU",
  "EZ",
  "FX",
  "IC",
  "NT",
  "QO",
  "SU",
  "TA",
  "TP",
  "UN",
  "XA",
  "XB",
  "YD",
  "YU",
  "ZR",
  "ZZ",
]);

function buildCountriesCatalog(): CountryOption[] {
  const enNames = new Intl.DisplayNames(["en"], { type: "region" });
  const arNames = new Intl.DisplayNames(["ar"], { type: "region" });
  const items: CountryOption[] = [];

  for (let first = 65; first <= 90; first++) {
    for (let second = 65; second <= 90; second++) {
      const code = String.fromCharCode(first, second);
      if (EXCLUDED_REGION_CODES.has(code)) continue;
      const nameEn = enNames.of(code);
      const nameAr = arNames.of(code);
      if (!nameEn || !nameAr || nameEn === code || nameAr === code) continue;
      if (/Unknown Region|Pseudo/i.test(nameEn)) continue;

      const normAr = normalizeArabicForTariffSearch(nameAr);
      // Strip Arabic definite article "ال" as an extra searchable token (e.g. "صين" finds "الصين")
      const withoutAl = normAr.replace(/\bال/g, "");
      const searchText = `${code.toLowerCase()} ${nameEn.toLowerCase()} ${normAr} ${withoutAl}`;

      items.push({
        code,
        nameAr,
        nameEn,
        searchText,
      });
    }
  }

  return items.sort((a, b) => a.nameAr.localeCompare(b.nameAr, "ar"));
}

export const COUNTRIES_AR: readonly CountryOption[] = buildCountriesCatalog();

const COUNTRY_BY_CODE = new Map(COUNTRIES_AR.map((c) => [c.code, c]));

export function findCountryByCode(code: string | null | undefined): CountryOption | null {
  if (!code) return null;
  return COUNTRY_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function findCountryByNameOrCode(raw: string | null | undefined): CountryOption | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const byCode = findCountryByCode(trimmed);
  if (byCode) return byCode;

  const normQuery = normalizeArabicForTariffSearch(trimmed).toLowerCase();
  return (
    COUNTRIES_AR.find(
      (c) =>
        normalizeArabicForTariffSearch(c.nameAr).toLowerCase() === normQuery ||
        c.nameEn.toLowerCase() === normQuery,
    ) ?? null
  );
}

export function filterCountriesByQuery(query: string): CountryOption[] {
  const clean = normalizeArabicForTariffSearch(query || "").toLowerCase();
  if (!clean) return [...COUNTRIES_AR];

  const cleanNoAl = clean.replace(/^ال/, "");
  const exactOrPrefix: CountryOption[] = [];
  const partial: CountryOption[] = [];

  for (const country of COUNTRIES_AR) {
    const normAr = normalizeArabicForTariffSearch(country.nameAr);
    const normNoAl = normAr.replace(/^ال/, "");
    const codeLower = country.code.toLowerCase();

    if (
      codeLower === clean ||
      normAr.startsWith(clean) ||
      normNoAl.startsWith(cleanNoAl)
    ) {
      exactOrPrefix.push(country);
    } else if (
      country.searchText.includes(clean) ||
      (cleanNoAl.length >= 2 && country.searchText.includes(cleanNoAl))
    ) {
      partial.push(country);
    }
  }

  return [...exactOrPrefix, ...partial];
}
