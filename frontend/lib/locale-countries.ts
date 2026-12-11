import type { BankCountry } from "@/lib/banks";
import type { Currency, LedgerScope, UserSettings } from "@/lib/api";
import { preferredLocalesList } from "@/lib/api";

/** Ledger currency of each country. */
export type CountryCurrency = "CAD" | "KRW";

export interface CountryInfo {
  code: BankCountry;
  currency: CountryCurrency;
  flag: string;
  /** UI language that turned this country on before countries were stored. */
  legacyLocale?: string;
}

/**
 * Countries PairPocket supports, in display order. To add a country, add it
 * here (and to BankCountry, the backend AccountCountry enum and
 * settingsPage.countryList in the message files). Settings, the header
 * country toggle and onboarding read from this list.
 */
export const COUNTRIES: CountryInfo[] = [
  { code: "CA", currency: "CAD", flag: "🇨🇦" },
  { code: "KR", currency: "KRW", flag: "🇰🇷", legacyLocale: "ko" },
];

/** Fallback country when none is stored. At least one country stays on. */
export const HOME_COUNTRY: BankCountry = "CA";

const COUNTRY_ORDER: BankCountry[] = COUNTRIES.map((c) => c.code);
const COUNTRY_CURRENCIES: CountryCurrency[] = COUNTRIES.map((c) => c.currency);

/**
 * Countries implied by preferred UI languages (fallback only for older
 * settings saved before countries were stored).
 */
export function countriesForLocales(locales: string[]): BankCountry[] {
  return COUNTRIES.filter(
    (c) =>
      c.code === HOME_COUNTRY ||
      (c.legacyLocale !== undefined && locales.includes(c.legacyLocale))
  ).map((c) => c.code);
}

/**
 * Countries shown for a user: the Settings choice, or for older settings
 * without one, the countries their languages imply. The home country always
 * comes first.
 */
export function enabledCountriesFromSettings(
  settings: Pick<
    UserSettings,
    "enabled_countries" | "preferred_locales" | "preferred_locale"
  > | null | undefined
): BankCountry[] {
  const chosen = settings?.enabled_countries;
  if (chosen?.length) {
    const kept = COUNTRY_ORDER.filter((c) => chosen.includes(c));
    return kept.length ? kept : [HOME_COUNTRY];
  }
  return countriesForLocales(preferredLocalesList(settings));
}

export function currencyForCountry(country: BankCountry): CountryCurrency {
  return COUNTRIES.find((c) => c.code === country)?.currency ?? "CAD";
}

export function countryForCurrency(currency: string): BankCountry | null {
  return COUNTRIES.find((c) => c.currency === currency)?.code ?? null;
}

export function isCountryCurrency(value: string): value is CountryCurrency {
  return COUNTRY_CURRENCIES.includes(value as CountryCurrency);
}

export function currencyFlag(currency: string): string {
  const match = COUNTRIES.find((c) => c.currency === currency);
  if (match) return match.flag;
  if (currency === "USD") return "🇺🇸";
  return "";
}

export function countryFlag(country: BankCountry): string {
  return COUNTRIES.find((c) => c.code === country)?.flag ?? "";
}

export function currenciesForCountries(
  countries: BankCountry[]
): CountryCurrency[] {
  const list = COUNTRIES.filter((c) => countries.includes(c.code)).map(
    (c) => c.currency
  );
  return list.length > 0 ? list : [currencyForCountry(HOME_COUNTRY)];
}

/** Header ledger scopes for the enabled countries ("All" once there are two). */
export function ledgerScopesForCountries(
  countries: BankCountry[]
): LedgerScope[] {
  const scopes: LedgerScope[] = currenciesForCountries(countries);
  return scopes.length >= 2 ? ["ALL", ...scopes] : scopes;
}

/** Ledger currencies covered by a scope, constrained to enabled countries when given. */
export function currenciesForScope(
  scope: LedgerScope,
  countries?: BankCountry[]
): CountryCurrency[] {
  if (isCountryCurrency(scope)) return [scope];
  return countries?.length
    ? currenciesForCountries(countries)
    : [...COUNTRY_CURRENCIES];
}

/**
 * Default country from user settings (falls back to the first enabled country
 * or Canada). Accepts either UserSettings or a plain country list.
 */
export function defaultCountry(
  source:
    | Pick<
        UserSettings,
        "enabled_countries" | "default_country" | "preferred_locales" | "preferred_locale"
      >
    | BankCountry[]
    | null
    | undefined,
  preferred?: BankCountry | null
): BankCountry {
  if (Array.isArray(source)) {
    if (preferred && source.includes(preferred)) return preferred;
    return source[0] ?? HOME_COUNTRY;
  }
  const enabled = enabledCountriesFromSettings(source);
  const chosen = preferred ?? source?.default_country;
  if (chosen && enabled.includes(chosen)) return chosen;
  return enabled[0] ?? HOME_COUNTRY;
}

export function primaryCurrencyForCountries(
  countries: BankCountry[],
  preferred?: BankCountry | null
): CountryCurrency {
  return currencyForCountry(defaultCountry(countries, preferred));
}

export function defaultCurrency(
  settings: Pick<
    UserSettings,
    "enabled_countries" | "default_country" | "preferred_locales" | "preferred_locale"
  > | null | undefined
): CountryCurrency {
  return currencyForCountry(defaultCountry(settings));
}

/**
 * Resolve a concrete country currency from a LedgerScope. Uses the scope itself
 * when it is a country currency, otherwise falls back to the given default.
 */
export function resolveScopeCurrency(
  scope: LedgerScope,
  fallback?: CountryCurrency
): CountryCurrency {
  if (isCountryCurrency(scope)) return scope;
  return fallback ?? currencyForCountry(HOME_COUNTRY);
}

/** Resolve any Currency/LedgerScope into a concrete CountryCurrency when needed. */
export function normalizeCountryCurrency(
  currency: Currency | LedgerScope | string | null | undefined,
  fallback?: CountryCurrency
): CountryCurrency {
  if (currency && isCountryCurrency(currency)) return currency;
  return fallback ?? currencyForCountry(HOME_COUNTRY);
}

export function countryToLedgerScope(country: BankCountry): CountryCurrency {
  return currencyForCountry(country);
}
