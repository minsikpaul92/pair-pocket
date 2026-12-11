"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { usePathname, useRouter } from "@/i18n/navigation";
import {
  LOCALE_OPTIONS,
  type AppLocale,
  isBetaLocale,
} from "@/i18n/locales";
import { updateActiveLocale, updatePreferredLocales } from "@/lib/api";
import { rememberUserLocale } from "@/lib/user-locale";

interface Props {
  className?: string;
  /** Persist preferred locale via callback after UI switch. */
  onLocaleSelected?: (locale: AppLocale) => void | Promise<void>;
  /** Larger selectable list for onboarding / settings. */
  variant?: "toggle" | "list";
  /** Onboarding mode: pick one language. Languages still in beta cannot be picked. */
  selectedLocales?: AppLocale[];
  onSelectedLocalesChange?: (locales: AppLocale[]) => void;
  /** Called when a language that is not ready yet is tapped. */
  onComingSoon?: (locale: AppLocale) => void;
  /** Show only this many languages until "More" is tapped. */
  collapseAfter?: number;
}

export default function LanguagePicker({
  className = "",
  onLocaleSelected,
  variant = "list",
  selectedLocales,
  onSelectedLocalesChange,
  onComingSoon,
  collapseAfter,
}: Props) {
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("common");
  const tOnboarding = useTranslations("onboarding");

  const multi = Boolean(onSelectedLocalesChange);
  const [expanded, setExpanded] = useState(false);
  const selected = selectedLocales ?? [];

  async function applyActiveLocale(next: AppLocale | null) {
    if (!next) return;
    rememberUserLocale(next);
    if (onLocaleSelected) {
      await onLocaleSelected(next);
    } else {
      await updatePreferredLocales([next]).catch(() => null);
    }
    if (next !== locale) {
      router.replace(pathname, { locale: next });
    }
  }

  async function switchLocale(next: AppLocale) {
    if (next === locale) return;
    rememberUserLocale(next);
    if (onLocaleSelected) {
      await onLocaleSelected(next);
    } else {
      await updatePreferredLocales([next]).catch(() => null);
    }
    router.replace(pathname, { locale: next });
  }

  // The header KO/EN toggle only changes the language. It must not rewrite the
  // list of chosen languages, which decides which country ledgers are enabled.
  async function switchActiveLocale(next: AppLocale) {
    if (next === locale) return;
    rememberUserLocale(next);
    await updateActiveLocale(next).catch(() => null);
    router.replace(pathname, { locale: next });
  }

  async function pickOne(next: AppLocale) {
    if (!onSelectedLocalesChange) return;
    if (isBetaLocale(next)) {
      onComingSoon?.(next);
      return;
    }
    onSelectedLocalesChange([next]);
    await applyActiveLocale(next);
  }

  if (variant === "toggle") {
    const compact = LOCALE_OPTIONS.filter((item) => !item.beta);
    return (
      <div
        className={`flex rounded-xl bg-gray-100 dark:bg-gray-800 p-0.5 ${className}`}
        role="group"
        aria-label={t("language")}
      >
        {compact.map((item) => (
          <button
            key={item.code}
            type="button"
            onClick={() => switchActiveLocale(item.code)}
            aria-pressed={locale === item.code}
            className={`flex-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              locale === item.code
                ? "bg-white dark:bg-gray-700 shadow-xs text-gray-900 dark:text-white"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }`}
          >
            {item.code === "ko" ? "KO" : "EN"}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`space-y-2 ${className}`}
      role="listbox"
      aria-label={t("language")}
      aria-multiselectable={multi || undefined}
    >
      {(collapseAfter && !expanded
        ? LOCALE_OPTIONS.filter(
            (item, i) => i < collapseAfter || item.code === selected[0]
          )
        : LOCALE_OPTIONS
      ).map((item) => {
        const isSelected = selected[0] === item.code;
        const comingSoon = multi && isBetaLocale(item.code);

        let rowClass =
          "bg-white dark:bg-gray-800 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-100 dark:border-gray-700";
        if (isSelected) {
          rowClass =
            "bg-blue-500 text-white border border-blue-500 hover:bg-blue-600";
        } else if (comingSoon) {
          rowClass += " opacity-60";
        }

        return (
          <button
            key={item.code}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => (multi ? pickOne(item.code) : switchLocale(item.code))}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-colors ${rowClass}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">
                {item.label}
              </span>
              <span
                className={`block truncate text-xs ${
                  isSelected ? "text-white/80" : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {item.native}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {isBetaLocale(item.code) && (
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  }`}
                >
                  {multi ? tOnboarding("comingSoonBadge") : "Beta"}
                </span>
              )}
            </span>
          </button>
        );
      })}
      {collapseAfter && !expanded && LOCALE_OPTIONS.length > collapseAfter && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex w-full items-center justify-center gap-1 py-2 text-sm font-medium text-gray-600 dark:text-gray-300"
        >
          {tOnboarding("more")}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
