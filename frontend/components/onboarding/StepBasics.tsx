"use client";

import { CalendarDays, CheckCircle2, ChevronDown, Globe, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";

import DayPicker from "@/components/DayPicker";
import GeminiKeyGuide from "@/components/GeminiKeyGuide";
import LanguagePicker from "@/components/LanguagePicker";
import OnboardingField from "@/components/OnboardingField";
import Segmented from "@/components/ui/segmented";
import type { AppLocale } from "@/i18n/locales";
import type { UserSettings } from "@/lib/api";
import type { BankCountry } from "@/lib/banks";
import { dayKey } from "@/lib/date";
import { COUNTRIES, HOME_COUNTRY } from "@/lib/locale-countries";

import {
  ONBOARDING_CARD_CLASS,
  ONBOARDING_INPUT_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  parseDayKey,
} from "./types";

interface Props {
  locale: AppLocale;
  saving: boolean;
  settings: UserSettings | null;
  selectedLocales: AppLocale[];
  onSelectedLocalesChange: (next: AppLocale[]) => void;
  selectedCountries: BankCountry[];
  selectedDefaultCountry: BankCountry;
  onToggleCountry: (code: BankCountry) => void;
  onDefaultCountryChange: (code: BankCountry) => void;
  startDate: string;
  onStartDateChange: (next: string) => void;
  sharedStartDate: string | null;
  apiKey: string;
  onApiKeyChange: (next: string) => void;
  onSaveApiKey: (key: string) => Promise<void>;
  onSubmit: (e: React.FormEvent) => void;
}

export default function StepBasics({
  locale,
  saving,
  settings,
  selectedLocales,
  onSelectedLocalesChange,
  selectedCountries,
  selectedDefaultCountry,
  onToggleCountry,
  onDefaultCountryChange,
  startDate,
  onStartDateChange,
  sharedStartDate,
  apiKey,
  onApiKeyChange,
  onSaveApiKey,
  onSubmit,
}: Props) {
  const t = useTranslations("onboarding");
  const tSettings = useTranslations("settingsPage");

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          {t("languageTitle")}
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t("languageHelp")}
        </p>
        <LanguagePicker
          selectedLocales={selectedLocales}
          onSelectedLocalesChange={onSelectedLocalesChange}
        />
      </section>

      <section className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 shrink-0 text-blue-500" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("countriesTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t("countriesHelp")}
        </p>
        <div className="divide-y divide-gray-100 dark:divide-white/[0.08]">
          {COUNTRIES.map(({ code }) => {
            const isHome = code === HOME_COUNTRY;
            const on = isHome || selectedCountries.includes(code);
            return (
              <div
                key={code}
                className="flex min-h-12 items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100 whitespace-nowrap">
                    {tSettings(`countryList.${code}.name`)}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {isHome
                      ? t("countryRequiredHint")
                      : tSettings(`countryList.${code}.hint`)}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={tSettings(`countryList.${code}.name`)}
                  onClick={() => onToggleCountry(code)}
                  disabled={isHome}
                  className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full disabled:opacity-60"
                >
                  <span
                    className={`relative block h-7 w-12 rounded-full transition-colors ${
                      on ? "bg-blue-500" : "bg-gray-200 dark:bg-gray-700"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                        on ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        {selectedCountries.length >= 2 && (
          <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                  {t("defaultCountryTitle")}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("defaultCountryHelp")}
                </p>
              </div>
              <div className="shrink-0">
                <Segmented
                  size="sm"
                  value={selectedDefaultCountry}
                  ariaLabel={t("defaultCountryTitle")}
                  onChange={onDefaultCountryChange}
                  options={selectedCountries.map((code) => ({
                    value: code,
                    label: tSettings(`countryList.${code}.name`),
                  }))}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      <section className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
        <div className="flex items-center gap-2">
          <CalendarDays
            className="h-5 w-5 shrink-0 text-blue-500"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("startDateTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {sharedStartDate ? t("startDateLockedHelp") : t("startDateHelp")}
        </p>
        {!sharedStartDate && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("startDateLater")}
          </p>
        )}
        {sharedStartDate && (
          <div className="rounded-control border border-blue-200/60 dark:border-blue-400/20 bg-blue-50 dark:bg-blue-500/10 px-4 py-3 space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
              {t("sharedStartDateTitle")}
            </p>
            <p className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
              {sharedStartDate}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t("sharedStartDateReadOnly")}
            </p>
          </div>
        )}
        <OnboardingField label={t("startDateTitle")}>
          <DayPicker
            value={parseDayKey(startDate) ?? new Date()}
            onChange={(next) => onStartDateChange(dayKey(next))}
            locale={locale}
          />
        </OnboardingField>
      </section>

      <details className={`group ${ONBOARDING_CARD_CLASS}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-center gap-2">
            <KeyRound
              className="h-5 w-5 shrink-0 text-blue-500"
              aria-hidden="true"
            />
            <span className="text-base font-semibold text-gray-900 dark:text-white">
              {t("apiKeyOptionalTitle")}
            </span>
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="mt-3 space-y-3">
          <GeminiKeyGuide
            stepsOpen
            apiKey={apiKey}
            onApiKeyChange={onApiKeyChange}
            onSaveKey={onSaveApiKey}
          />
          {settings?.has_gemini_key ? (
            <p className="text-sm text-green-600 dark:text-green-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("apiKeySaved")}
            </p>
          ) : null}
          <OnboardingField label={t("apiKeyTitle")}>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => onApiKeyChange(e.target.value)}
              placeholder={t("apiKeyPlaceholder")}
              className={ONBOARDING_INPUT_CLASS}
            />
          </OnboardingField>
        </div>
      </details>

      <button
        type="submit"
        disabled={saving || selectedLocales.length === 0}
        className={`w-full ${ONBOARDING_PRIMARY_BTN_CLASS}`}
      >
        {saving ? t("saving") : t("continue")}
      </button>
    </form>
  );
}
