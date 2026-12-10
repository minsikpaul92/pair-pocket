"use client";

import { useTranslations } from "next-intl";

import type { BankCountry } from "@/lib/banks";

interface Props {
  value: BankCountry;
  onChange: (country: BankCountry) => void;
  countries: BankCountry[];
  className?: string;
}

/** Canada/Korea segmented control — hidden when only one country is enabled. */
export default function CountryToggle({
  value,
  onChange,
  countries,
  className = "",
}: Props) {
  const t = useTranslations("onboarding");

  if (countries.length <= 1) return null;

  return (
    <div
      className={`seg-track flex gap-1 ${className}`}
      role="group"
    >
      {countries.map((c) => {
        const active = value === c;
        return (
          <button
            key={c}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(c)}
            className={`pressable flex-1 min-h-10 px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
              active ? "seg-thumb" : "seg-item"
            }`}
          >
            {c === "CA" ? t("countryCanada") : t("countryKorea")}
          </button>
        );
      })}
    </div>
  );
}
