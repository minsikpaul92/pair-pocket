"use client";

import { useState } from "react";
import { Building2, ChevronLeft, Plus, SkipForward, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import BankPicker from "@/components/BankPicker";
import CountryToggle from "@/components/CountryToggle";
import OnboardingField from "@/components/OnboardingField";
import OnboardingScreenshotScan from "@/components/OnboardingScreenshotScan";
import Dropdown from "@/components/ui/dropdown";
import {
  addInstitution,
  formatAmountInput,
  maskAccountNumber,
  removeInstitution,
  type Currency,
  type FinancialAccountKind,
  type OnboardingParseResult,
} from "@/lib/api";
import { currencySymbol, type BankCountry } from "@/lib/banks";
import { currencyForCountry } from "@/lib/locale-countries";

import OnboardingFooter from "./OnboardingFooter";
import ScanTutorial from "./ScanTutorial";
import {
  ONBOARDING_CARD_CLASS,
  ONBOARDING_DASHED_BTN_CLASS,
  ONBOARDING_DROPDOWN_CLASS,
  ONBOARDING_INPUT_CLASS,
  ONBOARDING_ITEM_CARD_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
  newKey,
  type DraftAccount,
} from "./types";

interface Props {
  saving: boolean;
  enabledCountries: BankCountry[];
  assetCountry: BankCountry;
  onAssetCountryChange: (country: BankCountry) => void;
  accounts: DraftAccount[];
  onAccountsChange: React.Dispatch<React.SetStateAction<DraftAccount[]>>;
  customInstitutions: string[];
  onCustomInstitutionsChange: (next: string[]) => void;
  onParsedScreenshot: (result: OnboardingParseResult) => void;
  onBack: () => void;
  onContinue: (skip: boolean) => void;
}

export default function StepAccounts({
  saving,
  enabledCountries,
  assetCountry,
  onAssetCountryChange,
  accounts,
  onAccountsChange,
  customInstitutions,
  onCustomInstitutionsChange,
  onParsedScreenshot,
  onBack,
  onContinue,
}: Props) {
  const t = useTranslations("onboarding");
  const tAccount = useTranslations("account");
  // The how-to-capture demo comes first, unless accounts are already filled in.
  const [showIntro, setShowIntro] = useState(
    accounts.every((a) => !a.name && !a.institution && !a.opening_balance)
  );

  const visibleAccounts = accounts.filter((a) => a.country === assetCountry);

  const kindOptions = [
    { value: "checking", label: t("kindChecking") },
    { value: "savings", label: t("kindSavings") },
    { value: "credit_card", label: t("kindCard") },
    { value: "investment", label: t("kindInvestment") },
    { value: "cash", label: t("kindCash") },
  ];

  if (showIntro) {
    return (
      <ScanTutorial
        title={t("scanTutorial.accountsTitle")}
        body={t("scanTutorial.accountsBody")}
        note={t("scanTutorial.note")}
        noteInfo={t("scanTutorial.noteInfo")}
        noteInfoLabel={t("scanTutorial.noteInfoLabel")}
        steps={[
          t("scanTutorial.stepCapture"),
          t("scanTutorial.stepUpload"),
          t("scanTutorial.stepFilled"),
        ]}
        labels={{
          name: t("accountName"),
          kind: t("accountKind"),
          currency: t("currency"),
          institution: t("institution"),
          selectBankPlaceholder: tAccount("selectBank"),
          accountNumber: t("accountNumber"),
          accountNumberPlaceholder: t("accountNumberPlaceholderCA"),
          balance: t("balance"),
        }}
        kindLabel={t("kindChecking")}
        scanTitle={t("aiTitle")}
        countZero={t("aiQueueCount", { count: 0 })}
        countOne={t("aiQueueCount", { count: 1 })}
        pickLabel={t("aiPick")}
        analyzeLabel={t("aiStart")}
        backLabel={t("back")}
        startLabel={t("scanTutorial.start")}
        onBack={onBack}
        onStart={() => setShowIntro(false)}
      />
    );
  }

  return (
    <section className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 pb-4">
        <div className={`${ONBOARDING_CARD_CLASS} space-y-2`}>
        <div className="flex items-center gap-2">
          <Building2
            className="h-5 w-5 shrink-0 text-blue-500"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("assetsTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t("assetsHelp")}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t("assetsSkipHelp")}
        </p>
      </div>

      <CountryToggle
        value={assetCountry}
        onChange={onAssetCountryChange}
        countries={enabledCountries}
      />

      <OnboardingScreenshotScan
        step="assets"
        disabled={saving}
        onParsed={onParsedScreenshot}
      />

      <button
        type="button"
        onClick={() =>
          onAccountsChange((prev) => [
            {
              key: newKey(),
              name: "",
              kind: "checking",
              currency: currencyForCountry(assetCountry),
              country: assetCountry,
              opening_balance: "",
              institution: "",
              last_four: "",
              account_number: "",
              is_default_expense: false,
              is_default_credit: false,
              is_default_investment: false,
            },
            ...prev,
          ])
        }
        className={ONBOARDING_DASHED_BTN_CLASS}
      >
        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("addAccount")}
      </button>

      {visibleAccounts.map((a) => {
        const currencyOptions = [
          { value: "CAD", label: "CAD" },
          { value: "KRW", label: "KRW" },
          ...(a.kind === "investment" || a.currency === "USD"
            ? [{ value: "USD", label: "USD" }]
            : []),
        ];

        return (
          <div
            key={a.key}
            className={`${ONBOARDING_ITEM_CARD_CLASS} space-y-3`}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onAccountsChange((prev) =>
                    prev.filter((x) => x.key !== a.key)
                  )
                }
                className="-mr-2 -mt-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <OnboardingField label={t("accountName")}>
              <input
                value={a.name}
                onChange={(e) =>
                  onAccountsChange((prev) =>
                    prev.map((x) =>
                      x.key === a.key ? { ...x, name: e.target.value } : x
                    )
                  )
                }
                className={ONBOARDING_INPUT_CLASS}
              />
            </OnboardingField>
            <div className="grid grid-cols-2 gap-2.5">
              <OnboardingField label={t("accountKind")}>
                <Dropdown
                  value={a.kind}
                  ariaLabel={t("accountKind")}
                  options={kindOptions}
                  onChange={(value) =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? {
                              ...x,
                              kind: value as FinancialAccountKind,
                              institution: value === "cash" ? "" : x.institution,
                            }
                          : x
                      )
                    )
                  }
                  className="h-11"
                />
              </OnboardingField>
              <OnboardingField label={t("currency")}>
                <Dropdown
                  value={a.currency}
                  ariaLabel={t("currency")}
                  options={currencyOptions}
                  onChange={(value) => {
                    const currency = value as Currency;
                    // Currency is independent of country tab (e.g. CAD at a KR bank).
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? {
                              ...x,
                              currency,
                              opening_balance: x.opening_balance
                                ? formatAmountInput(x.opening_balance, currency)
                                : "",
                            }
                          : x
                      )
                    );
                  }}
                  className="h-11"
                />
              </OnboardingField>
            </div>
            {a.kind !== "cash" && (
              <OnboardingField label={t("institution")}>
                <BankPicker
                  value={a.institution}
                  onChange={(value) =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key ? { ...x, institution: value } : x
                      )
                    )
                  }
                  country={assetCountry}
                  customInstitutions={customInstitutions}
                  onAddCustom={async (n) => {
                    const next = await addInstitution(n);
                    onCustomInstitutionsChange(next);
                    return next;
                  }}
                  onRemoveCustom={async (n) => {
                    const next = await removeInstitution(n);
                    onCustomInstitutionsChange(next);
                    return next;
                  }}
                  triggerClassName={ONBOARDING_DROPDOWN_CLASS}
                />
              </OnboardingField>
            )}
            {a.kind === "credit_card" && (
              <OnboardingField label={t("lastFour")}>
                <input
                  value={a.last_four}
                  onChange={(e) =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? {
                              ...x,
                              last_four: e.target.value
                                .replace(/\D/g, "")
                                .slice(0, 4),
                            }
                          : x
                      )
                    )
                  }
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="1234"
                  className={`${ONBOARDING_INPUT_CLASS} tabular-nums`}
                />
              </OnboardingField>
            )}
            {a.kind !== "cash" && a.kind !== "credit_card" && (
              <OnboardingField label={t("accountNumber")}>
                <input
                  value={a.account_number}
                  onChange={(e) =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? { ...x, account_number: e.target.value }
                          : x
                      )
                    )
                  }
                  onBlur={() =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? {
                              ...x,
                              account_number:
                                maskAccountNumber(x.account_number) || "",
                            }
                          : x
                      )
                    )
                  }
                  placeholder={
                    a.country === "CA"
                      ? t("accountNumberPlaceholderCA")
                      : t("accountNumberPlaceholderKR")
                  }
                  className={`${ONBOARDING_INPUT_CLASS} tabular-nums`}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {t("accountNumberHint")}
                </p>
              </OnboardingField>
            )}
            <OnboardingField
              label={a.kind === "credit_card" ? t("cardBalance") : t("balance")}
            >
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">
                  {currencySymbol(a.currency)}
                </span>
                <input
                  value={a.opening_balance}
                  onChange={(e) =>
                    onAccountsChange((prev) =>
                      prev.map((x) =>
                        x.key === a.key
                          ? {
                              ...x,
                              opening_balance: formatAmountInput(
                                e.target.value,
                                a.currency
                              ),
                            }
                          : x
                      )
                    )
                  }
                  inputMode="decimal"
                  className={`${ONBOARDING_INPUT_CLASS} pl-8 tabular-nums`}
                />
              </div>
              {a.kind === "investment" && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {t("investmentBalanceHint")}
                </p>
              )}
            </OnboardingField>
            <div className="flex flex-wrap gap-3 text-xs text-gray-600 dark:text-gray-300">
              {a.kind !== "credit_card" && a.kind !== "investment" && (
                <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={a.is_default_expense}
                    onChange={(e) =>
                      onAccountsChange((prev) =>
                        prev.map((x) => {
                          if (
                            x.kind === "investment" ||
                            x.kind === "credit_card"
                          ) {
                            return x;
                          }
                          return {
                            ...x,
                            is_default_expense:
                              x.key === a.key
                                ? e.target.checked
                                : e.target.checked
                                  ? false
                                  : x.is_default_expense,
                          };
                        })
                      )
                    }
                    className="h-4 w-4 rounded-sm accent-blue-500"
                  />
                  {t("defaultSpend")}
                </label>
              )}
              {a.kind === "credit_card" && (
                <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={a.is_default_credit}
                    onChange={(e) =>
                      onAccountsChange((prev) =>
                        prev.map((x) => ({
                          ...x,
                          is_default_credit:
                            x.key === a.key
                              ? e.target.checked
                              : e.target.checked
                                ? false
                                : x.is_default_credit,
                        }))
                      )
                    }
                    className="h-4 w-4 rounded-sm accent-blue-500"
                  />
                  {t("defaultCard")}
                </label>
              )}
              {a.kind === "investment" && (
                <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={a.is_default_investment}
                    onChange={(e) =>
                      onAccountsChange((prev) =>
                        prev.map((x) => {
                          if (x.kind !== "investment") return x;
                          // One default broker per country tab.
                          if (x.country !== a.country) return x;
                          return {
                            ...x,
                            is_default_investment:
                              x.key === a.key
                                ? e.target.checked
                                : e.target.checked
                                  ? false
                                  : x.is_default_investment,
                          };
                        })
                      )
                    }
                    className="h-4 w-4 rounded-sm accent-blue-500"
                  />
                  {t("defaultBroker")}
                </label>
              )}
            </div>
          </div>
        );
      })}
      </div>

      <OnboardingFooter>
        <button
          type="button"
          disabled={saving}
          onClick={() => setShowIntro(true)}
          className={`shrink-0 ${ONBOARDING_SECONDARY_BTN_CLASS} px-3.5`}
          aria-label={t("back")}
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{t("back")}</span>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onContinue(true)}
          className={`flex-1 ${ONBOARDING_SECONDARY_BTN_CLASS}`}
        >
          <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("skip")}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onContinue(false)}
          className={`flex-1 ${ONBOARDING_PRIMARY_BTN_CLASS}`}
        >
          {saving ? t("saving") : t("continue")}
        </button>
      </OnboardingFooter>
    </section>
  );
}
