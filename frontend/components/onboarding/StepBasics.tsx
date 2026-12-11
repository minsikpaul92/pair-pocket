"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, Globe } from "lucide-react";
import { useTranslations } from "next-intl";

import DayPicker from "@/components/DayPicker";
import LanguagePicker from "@/components/LanguagePicker";
import OnboardingField from "@/components/OnboardingField";
import Segmented from "@/components/ui/segmented";
import { LOCALE_OPTIONS, type AppLocale } from "@/i18n/locales";
import type { UserSettings } from "@/lib/api";
import type { BankCountry } from "@/lib/banks";
import { dayKey } from "@/lib/date";
import { COUNTRIES } from "@/lib/locale-countries";

import OnboardingFooter from "./OnboardingFooter";
import {
  BASICS_SUBSTEP_STORAGE_KEY,
  ONBOARDING_CARD_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  parseDayKey,
  readJsonSession,
  writeJsonSession,
} from "./types";

/** Rows shown before "More" is tapped (languages and countries). */
const COLLAPSED_ROWS = 5;

/** Countries shown before "More" is tapped: Canada, Korea, US, Japan. */
const COLLAPSED_COUNTRY_ROWS = 4;

/** Countries shown but not ready yet. Tapping one only shows a notice. */
const COMING_SOON_COUNTRIES = [
  "US",
  "JP",
  "GB",
  "CN",
  "HK",
  "TW",
  "VN",
  "FR",
  "ES",
  "PH",
  "IN",
] as const;

const SUBSTEPS = ["language", "country", "startDate"] as const;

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
  onSubmit: (e: React.FormEvent) => void;
}

function Switch({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-end rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <span
        className={`relative block h-7 w-12 rounded-full transition-colors ${
          on ? "bg-blue-500" : "bg-gray-200 dark:bg-gray-700"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
            on ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

export default function StepBasics({
  locale,
  saving,
  selectedLocales,
  onSelectedLocalesChange,
  selectedCountries,
  selectedDefaultCountry,
  onToggleCountry,
  onDefaultCountryChange,
  startDate,
  onStartDateChange,
  sharedStartDate,
  onSubmit,
}: Props) {
  const t = useTranslations("onboarding");
  const tSettings = useTranslations("settingsPage");

  // Which of the three questions is open. Picking a language switches the UI
  // language and remounts this page, so the position is kept in the session.
  const [sub, setSub] = useState(
    () => readJsonSession<number>(BASICS_SUBSTEP_STORAGE_KEY) ?? 0
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    []
  );

  function goSub(next: number) {
    writeJsonSession(BASICS_SUBSTEP_STORAGE_KEY, next);
    setSub(next);
    setNotice(null);
  }

  function showNotice(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  }

  const language = LOCALE_OPTIONS.find((o) => o.code === selectedLocales[0]);

  const summary = (
    key: (typeof SUBSTEPS)[number],
    title: string,
    value: string
  ) => (
    <button
      key={key}
      type="button"
      onClick={() => goSub(SUBSTEPS.indexOf(key))}
      className={`${ONBOARDING_CARD_CLASS} flex min-h-14 w-full items-center justify-between gap-3 text-left`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Check className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-xs text-gray-500 dark:text-gray-400">
            {title}
          </span>
          <span className="block truncate text-sm font-semibold text-gray-900 dark:text-white">
            {value}
          </span>
        </span>
      </span>
      <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
        {t("stepChange")}
      </span>
    </button>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 pb-4">
        {sub > 0 &&
          summary("language", t("languageTitle"), language?.label ?? locale)}
        {sub > 1 &&
          summary(
            "country",
            t("countriesTitle"),
            selectedCountries
              .map((code) => tSettings(`countryList.${code}.name`))
              .join(", ")
          )}

        {sub === 0 && (
          <section className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              {t("languageTitle")}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t("languageHelp")}
            </p>
            {notice && (
              <p
                role="status"
                className="sticky top-2 z-10 rounded-control bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
              >
                {notice}
              </p>
            )}
            <LanguagePicker
              collapseAfter={COLLAPSED_ROWS}
              selectedLocales={selectedLocales}
              onSelectedLocalesChange={(next) => {
                // Saved before the locale switch remounts the page.
                writeJsonSession(BASICS_SUBSTEP_STORAGE_KEY, 1);
                onSelectedLocalesChange(next);
                setSub(1);
              }}
              onComingSoon={(code) =>
                showNotice(
                  t("comingSoonLanguage", {
                    name:
                      LOCALE_OPTIONS.find((o) => o.code === code)?.label ?? code,
                  })
                )
              }
            />
          </section>
        )}

      {sub === 1 && (
        <section className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
          <div className="flex items-center gap-2">
            <Globe
              className="h-5 w-5 shrink-0 text-blue-500"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              {t("countriesTitle")}
            </h2>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t("countriesHelp")}
          </p>
          {notice && (
            <p
              role="status"
              className="sticky top-2 z-10 rounded-control bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
            >
              {notice}
            </p>
          )}
          <div className="divide-y divide-gray-100 dark:divide-white/8">
            {COUNTRIES.map(({ code }) => (
              <div
                key={code}
                className="flex min-h-12 items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="whitespace-nowrap text-sm font-medium text-gray-800 dark:text-gray-100">
                    {tSettings(`countryList.${code}.name`)}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {tSettings(`countryList.${code}.hint`)}
                  </p>
                </div>
                <Switch
                  on={selectedCountries.includes(code)}
                  label={tSettings(`countryList.${code}.name`)}
                  onClick={() => onToggleCountry(code)}
                />
              </div>
            ))}
            {(showAllCountries
              ? COMING_SOON_COUNTRIES
              : COMING_SOON_COUNTRIES.slice(
                  0,
                  Math.max(0, COLLAPSED_COUNTRY_ROWS - COUNTRIES.length)
                )
            ).map((code) => (
              <div
                key={code}
                className="flex min-h-12 items-center justify-between gap-3 py-2.5 opacity-60"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="whitespace-nowrap text-sm font-medium text-gray-800 dark:text-gray-100">
                    {t(`comingCountry.${code}`)}
                  </p>
                  <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    {t("comingSoonBadge")}
                  </span>
                </div>
                <Switch
                  on={false}
                  label={t(`comingCountry.${code}`)}
                  onClick={() =>
                    showNotice(
                      t("comingSoonCountry", { name: t(`comingCountry.${code}`) })
                    )
                  }
                />
              </div>
            ))}
          </div>
          {!showAllCountries && (
            <button
              type="button"
              onClick={() => setShowAllCountries(true)}
              className="flex w-full items-center justify-center gap-1 py-1 text-sm font-medium text-gray-600 dark:text-gray-300"
            >
              {t("more")}
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {selectedCountries.length >= 2 && (
            <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-white/8">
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
      )}

      {sub === 2 && (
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
            <div className="space-y-1 rounded-control border border-blue-200/60 bg-blue-50 px-4 py-3 dark:border-blue-400/20 dark:bg-blue-500/10">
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
      )}
      </div>

      <OnboardingFooter>
        {sub === 0 && (
          <button
            type="button"
            disabled={selectedLocales.length === 0}
            onClick={() => goSub(1)}
            className={`flex-1 ${ONBOARDING_PRIMARY_BTN_CLASS}`}
          >
            {t("next")}
          </button>
        )}
        {sub === 1 && (
          <button
            type="button"
            disabled={selectedCountries.length === 0}
            onClick={() => goSub(2)}
            className={`flex-1 ${ONBOARDING_PRIMARY_BTN_CLASS}`}
          >
            {t("next")}
          </button>
        )}
        {sub === 2 && (
          <button
            type="submit"
            disabled={
              saving ||
              selectedLocales.length === 0 ||
              selectedCountries.length === 0
            }
            className={`flex-1 ${ONBOARDING_PRIMARY_BTN_CLASS}`}
          >
            {saving ? t("saving") : t("next")}
          </button>
        )}
      </OnboardingFooter>
    </form>
  );
}
