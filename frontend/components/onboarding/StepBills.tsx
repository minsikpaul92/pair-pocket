"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  CreditCard,
  ExternalLink,
  Plus,
  SkipForward,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";

import AccountButtonPicker from "@/components/AccountButtonPicker";
import AccountRegisterModal from "@/components/AccountRegisterModal";
import CategoryButtonFlow from "@/components/CategoryButtonFlow";
import CountryToggle from "@/components/CountryToggle";
import DayPicker from "@/components/DayPicker";
import OnboardingField from "@/components/OnboardingField";
import OnboardingScreenshotScan from "@/components/OnboardingScreenshotScan";
import type { AppLocale } from "@/i18n/locales";
import {
  addCustomCategory,
  addCustomSubCategory,
  formatAmountInput,
  subCategoriesFor,
  type CanadaSubscriptionChip,
  type CategoryPresets,
  type Currency,
  type FinancialAccount,
  type OnboardingParseResult,
} from "@/lib/api";
import { currencySymbol, type BankCountry } from "@/lib/banks";
import { dayKey } from "@/lib/date";
import { currencyForCountry } from "@/lib/locale-countries";
import { cn } from "@/lib/utils";

import InlineButtonGroup, { scrollCardIntoView } from "./InlineButtonGroup";
import OnboardingFooter from "./OnboardingFooter";
import {
  DEFAULT_FIXED_CATEGORY,
  DEFAULT_FIXED_RENT_SUB_CATEGORY,
  DEFAULT_SUB_CATEGORY,
  DEFAULT_SUB_SUB_CATEGORY,
  FIXED_BILL_OPTIONS,
  ONBOARDING_CARD_CLASS,
  ONBOARDING_DASHED_BTN_CLASS,
  ONBOARDING_INPUT_CLASS,
  ONBOARDING_ITEM_CARD_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
  emptyDraftSub,
  installmentCurrentRound,
  newKey,
  parseDayKey,
  preferredPaymentAccountId,
  syncInstallmentFields,
  type DraftSub,
  type FixedBillOption,
} from "./types";

interface Props {
  locale: AppLocale;
  saving: boolean;
  startDate: string;
  enabledCountries: BankCountry[];
  subsCountry: BankCountry;
  onSubsCountryChange: (country: BankCountry) => void;
  subs: DraftSub[];
  onSubsChange: React.Dispatch<React.SetStateAction<DraftSub[]>>;
  paymentAccounts: FinancialAccount[];
  onRefreshPaymentAccounts: () => Promise<void>;
  presets: CategoryPresets | null;
  onPresetsChange: (presets: CategoryPresets) => void;
  expenseCategoryOptions: string[];
  chips: { top7: CanadaSubscriptionChip[]; more: CanadaSubscriptionChip[] };
  krChips: { top7: CanadaSubscriptionChip[]; more: CanadaSubscriptionChip[] };
  onParsedScreenshot: (result: OnboardingParseResult) => void;
  onBack: () => void;
  onContinue: (skip: boolean) => void;
}

export default function StepBills({
  locale,
  saving,
  startDate,
  enabledCountries,
  subsCountry,
  onSubsCountryChange,
  subs,
  onSubsChange,
  paymentAccounts,
  onRefreshPaymentAccounts,
  presets,
  onPresetsChange,
  expenseCategoryOptions,
  chips,
  krChips,
  onParsedScreenshot,
  onBack,
  onContinue,
}: Props) {
  const t = useTranslations("onboarding");
  const tTx = useTranslations("transaction");

  const [showMoreChips, setShowMoreChips] = useState(false);
  const [showPaymentAccountRegister, setShowPaymentAccountRegister] =
    useState(false);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const fixedSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const amountInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  function focusAndFlashCard(key: string, focusTarget: "name" | "amount") {
    setHighlightedKey(key);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setHighlightedKey(null), 1200);
    requestAnimationFrame(() => {
      scrollCardIntoView(cardRefs.current[key]);
      if (focusTarget === "name") {
        nameInputRefs.current[key]?.focus({ preventScroll: true });
      } else {
        amountInputRefs.current[key]?.focus({ preventScroll: true });
      }
    });
  }

  function scrollFixedSectionIntoView(key: string, flash = false) {
    if (flash) {
      setHighlightedKey(key);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => setHighlightedKey(null), 1200);
    }
    const behavior: ScrollBehavior =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        fixedSectionRefs.current[key]?.scrollIntoView({
          behavior,
          block: "start",
        });
      });
    });
  }

  const subsCurrency = currencyForCountry(subsCountry);
  const visibleSubs = subs.filter((s) => s.currency === subsCurrency);
  const activeSubChips = subsCountry === "KR" ? krChips : chips;

  function onboardingHelp(
    key: "subsHelpCanada" | "subsHelpKorea"
  ): string {
    return t.has(key) ? t(key) : t("subsHelp");
  }

  function paymentAccountForCurrency(currency: Currency): string {
    return preferredPaymentAccountId(paymentAccounts, currency);
  }

  function fixedBillLabel(id: FixedBillOption["id"]): string {
    switch (id) {
      case "rent":
        return t("fixedBillRent");
      case "internet":
        return t("fixedBillInternet");
      case "mobile":
        return t("fixedBillMobile");
      case "utilities":
        return t("fixedBillUtilities");
      case "academy":
        return t("fixedBillAcademy");
    }
  }

  function handleSubChipTap(chip: CanadaSubscriptionChip) {
    const currency = currencyForCountry(subsCountry);
    const existing = subs.find(
      (s) => s.name === chip.name && s.currency === currency
    );
    if (existing) {
      window.open(chip.url, "_blank", "noopener,noreferrer");
      return;
    }
    const accountId = paymentAccountForCurrency(currency);
    const key = newKey();
    onSubsChange((prev) => {
      if (prev.some((s) => s.name === chip.name && s.currency === currency)) {
        return prev;
      }
      return [
        {
          ...emptyDraftSub(startDate, currency, accountId),
          key,
          name: chip.name,
          url: chip.url,
        },
        ...prev,
      ];
    });
    focusAndFlashCard(key, "amount");
  }

  function addFixedBillOption(opt: FixedBillOption) {
    const currency = currencyForCountry(subsCountry);
    const existing = subs.find(
      (s) =>
        s.sub_kind === "fixed" &&
        s.currency === currency &&
        s.sub_category === opt.sub_category
    );
    if (existing) {
      scrollFixedSectionIntoView(existing.key, true);
      amountInputRefs.current[existing.key]?.focus({ preventScroll: true });
      return;
    }
    const accountId = paymentAccountForCurrency(currency);
    const label = fixedBillLabel(opt.id);
    const key = newKey();
    onSubsChange((prev) => {
      if (
        prev.some(
          (s) =>
            s.sub_kind === "fixed" &&
            s.currency === currency &&
            s.sub_category === opt.sub_category
        )
      ) {
        return prev;
      }
      return [
        {
          ...emptyDraftSub(startDate, currency, accountId),
          key,
          name: label,
          sub_kind: "fixed",
          category: opt.category,
          sub_category: opt.sub_category,
          merchant: label,
        },
        ...prev,
      ];
    });
    scrollFixedSectionIntoView(key, true);
    requestAnimationFrame(() => {
      amountInputRefs.current[key]?.focus({ preventScroll: true });
    });
  }

  function addManualSub() {
    const currency = currencyForCountry(subsCountry);
    const key = newKey();
    onSubsChange((prev) => [
      {
        ...emptyDraftSub(startDate, currency, paymentAccountForCurrency(currency)),
        key,
      },
      ...prev,
    ]);
    focusAndFlashCard(key, "name");
  }

  function renderSubChip(chip: CanadaSubscriptionChip) {
    const isAdded = subs.some(
      (s) => s.name === chip.name && s.currency === subsCurrency
    );
    const tooltip = isAdded
      ? t("subsChipTooltipOpen")
      : t("subsChipTooltipAdd");
    return (
      <button
        key={chip.id}
        type="button"
        aria-pressed={isAdded}
        onClick={() => handleSubChipTap(chip)}
        title={tooltip}
        aria-label={`${chip.name} — ${tooltip}`}
        className={cn(
          "pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap transition-colors",
          isAdded
            ? "bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-400/50 text-blue-700 dark:text-blue-300 font-semibold underline-offset-2 hover:underline"
            : "border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-700"
        )}
      >
        {isAdded ? (
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <Plus className="h-3 w-3 shrink-0 text-gray-400" aria-hidden="true" />
        )}
        {chip.name}
      </button>
    );
  }

  const subKindOptions = [
    { value: "subscription", label: t("subKindSubscription") },
    { value: "installment", label: t("subKindInstallment") },
    { value: "fixed", label: t("subKindFixed") },
  ];

  const cycleOptions = [
    { value: "monthly", label: t("cycleMonthly") },
    { value: "yearly", label: t("cycleYearly") },
  ];

  return (
    <section className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 pb-4">
        <div className={`${ONBOARDING_CARD_CLASS} space-y-2`}>
        <div className="flex items-center gap-2">
          <CreditCard
            className="h-5 w-5 shrink-0 text-blue-500"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("subsTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {subsCountry === "KR"
            ? onboardingHelp("subsHelpKorea")
            : onboardingHelp("subsHelpCanada")}
        </p>
        <p className="text-xs text-blue-600 dark:text-blue-400">
          {t("subsChipHint")}
        </p>
      </div>

      <CountryToggle
        value={subsCountry}
        onChange={(c) => {
          onSubsCountryChange(c);
          setShowMoreChips(false);
        }}
        countries={enabledCountries}
      />

      <OnboardingScreenshotScan
        step="subscriptions"
        disabled={saving}
        onParsed={onParsedScreenshot}
      />

      <div className="flex flex-wrap gap-2">
        {activeSubChips.top7.map((chip) => renderSubChip(chip))}
        <button
          type="button"
          onClick={() => setShowMoreChips((v) => !v)}
          className="pressable inline-flex min-h-9 items-center rounded-full border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
        >
          {showMoreChips ? t("less") : t("more")}
        </button>
      </div>
      {showMoreChips && (
        <div className="flex flex-wrap gap-2">
          {activeSubChips.more.map((chip) => renderSubChip(chip))}
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t("fixedBillHint")}
        </p>
        <div className="flex flex-wrap gap-2">
          {FIXED_BILL_OPTIONS.map((opt) => {
            const isAdded = subs.some(
              (s) =>
                s.sub_kind === "fixed" &&
                s.currency === subsCurrency &&
                s.sub_category === opt.sub_category
            );
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isAdded}
                onClick={() => addFixedBillOption(opt)}
                className={cn(
                  "pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap transition-colors",
                  isAdded
                    ? "bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-400/50 text-blue-700 dark:text-blue-300 font-semibold"
                    : "border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-700"
                )}
              >
                {isAdded ? (
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Plus
                    className="h-3 w-3 shrink-0 text-gray-400"
                    aria-hidden="true"
                  />
                )}
                {fixedBillLabel(opt.id)}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={addManualSub}
        className={`pressable ${ONBOARDING_DASHED_BTN_CLASS}`}
      >
        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("addSub")}
      </button>

      {visibleSubs.map((s) => {
        const currencySet = new Set<Currency>(
          enabledCountries.map((c) => currencyForCountry(c))
        );
        currencySet.add(s.currency);
        const currencyOptions = Array.from(currencySet).map((c) => ({
          value: c,
          label: c,
        }));

        return (
          <div
            key={s.key}
            ref={(el) => {
              cardRefs.current[s.key] = el;
            }}
            className={`${ONBOARDING_ITEM_CARD_CLASS} space-y-3 ${
              highlightedKey === s.key ? "onboarding-card-flash" : ""
            }`}
          >
            <OnboardingField
              label={t("subName")}
              action={
                <button
                  type="button"
                  onClick={() =>
                    onSubsChange((prev) => prev.filter((x) => x.key !== s.key))
                  }
                  className="-my-1.5 -mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                  aria-label={t("remove")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              }
            >
              <input
                ref={(el) => {
                  nameInputRefs.current[s.key] = el;
                }}
                value={s.name}
                onChange={(e) =>
                  onSubsChange((prev) =>
                    prev.map((x) =>
                      x.key === s.key ? { ...x, name: e.target.value } : x
                    )
                  )
                }
                className={ONBOARDING_INPUT_CLASS}
              />
            </OnboardingField>
            <OnboardingField label={t("subKind")} asDiv>
              <InlineButtonGroup
                value={s.sub_kind}
                ariaLabel={t("subKind")}
                options={subKindOptions}
                columns={3}
                onChange={(value) => {
                  const sub_kind = value as DraftSub["sub_kind"];
                  onSubsChange((prev) =>
                    prev.map((x) => {
                      if (x.key !== s.key) return x;
                      if (sub_kind === "fixed") {
                        return {
                          ...x,
                          sub_kind,
                          category: x.category || DEFAULT_FIXED_CATEGORY,
                          sub_category:
                            x.sub_category ||
                            DEFAULT_FIXED_RENT_SUB_CATEGORY,
                          merchant: x.merchant || x.name,
                        };
                      }
                      const next: DraftSub = {
                        ...x,
                        sub_kind,
                        category: DEFAULT_SUB_CATEGORY,
                        sub_category: DEFAULT_SUB_SUB_CATEGORY,
                      };
                      if (sub_kind !== "installment") return next;
                      if (next.end_date) {
                        return syncInstallmentFields(next, "end_date");
                      }
                      if (next.total_installments) {
                        return syncInstallmentFields(
                          next,
                          "total_installments"
                        );
                      }
                      return next;
                    })
                  );
                  if (sub_kind === "fixed") {
                    scrollFixedSectionIntoView(s.key);
                  }
                }}
              />
            </OnboardingField>
            {s.sub_kind === "subscription" && (
              <OnboardingField label={t("subCycle")} asDiv>
                <InlineButtonGroup
                  value={s.cycle}
                  ariaLabel={t("subCycle")}
                  options={cycleOptions}
                  columns={2}
                  onChange={(value) =>
                    onSubsChange((prev) =>
                      prev.map((x) =>
                        x.key === s.key
                          ? { ...x, cycle: value as DraftSub["cycle"] }
                          : x
                      )
                    )
                  }
                />
              </OnboardingField>
            )}
            <OnboardingField label={t("billingDay")}>
              <input
                type="number"
                min={1}
                max={28}
                value={s.billing_day}
                onChange={(e) =>
                  onSubsChange((prev) =>
                    prev.map((x) =>
                      x.key === s.key
                        ? { ...x, billing_day: e.target.value }
                        : x
                    )
                  )
                }
                className={`${ONBOARDING_INPUT_CLASS} tabular-nums`}
              />
            </OnboardingField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <OnboardingField label={t("subStartDate")} asDiv>
              <DayPicker
                value={parseDayKey(s.start_date) ?? parseDayKey(startDate)}
                onChange={(next) =>
                  onSubsChange((prev) =>
                    prev.map((x) => {
                      if (x.key !== s.key) return x;
                      return syncInstallmentFields(
                        { ...x, start_date: dayKey(next) },
                        "start_date"
                      );
                    })
                  )
                }
                locale={locale}
              />
            </OnboardingField>
            {(s.sub_kind === "subscription" ||
              s.sub_kind === "installment") && (
              <OnboardingField
                label={
                  s.sub_kind === "installment"
                    ? t("subEndDate")
                    : t("subEndDateOptional")
                }
                asDiv
              >
                <DayPicker
                  value={parseDayKey(s.end_date)}
                  onChange={(next) =>
                    onSubsChange((prev) =>
                      prev.map((x) => {
                        if (x.key !== s.key) return x;
                        return syncInstallmentFields(
                          { ...x, end_date: dayKey(next) },
                          "end_date"
                        );
                      })
                    )
                  }
                  onClear={
                    s.sub_kind === "subscription"
                      ? () =>
                          onSubsChange((prev) =>
                            prev.map((x) =>
                              x.key === s.key ? { ...x, end_date: "" } : x
                            )
                          )
                      : undefined
                  }
                  locale={locale}
                />
              </OnboardingField>
            )}
          </div>
          {s.sub_kind === "installment" && (
            <OnboardingField label={t("totalInstallments")}>
              <input
                type="number"
                min={1}
                value={s.total_installments}
                onChange={(e) =>
                  onSubsChange((prev) =>
                    prev.map((x) => {
                      if (x.key !== s.key) return x;
                      return syncInstallmentFields(
                        { ...x, total_installments: e.target.value },
                        "total_installments"
                      );
                    })
                  )
                }
                className={`${ONBOARDING_INPUT_CLASS} tabular-nums`}
              />
              {(() => {
                const current = installmentCurrentRound(
                  s.start_date,
                  s.total_installments
                );
                if (current == null) {
                  return (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {t("installmentSyncHint")}
                    </p>
                  );
                }
                return (
                  <p className="mt-1 text-xs font-medium text-blue-500 tabular-nums">
                    {t("installmentProgress", {
                      current,
                      total: s.total_installments,
                    })}
                  </p>
                );
              })()}
            </OnboardingField>
          )}
          {s.sub_kind === "fixed" && (
            <div
              ref={(el) => {
                fixedSectionRefs.current[s.key] = el;
              }}
              className="scroll-mt-4 space-y-3"
            >
              <CategoryButtonFlow
                categories={expenseCategoryOptions}
                subCategories={
                  presets && s.category
                    ? subCategoriesFor(presets, "expense", s.category)
                    : []
                }
                category={s.category}
                subCategory={s.sub_category}
                onCategoryChange={(next) =>
                  onSubsChange((prev) =>
                    prev.map((x) =>
                      x.key === s.key
                        ? { ...x, category: next, sub_category: "" }
                        : x
                    )
                  )
                }
                onSubCategoryChange={(next) =>
                  onSubsChange((prev) =>
                    prev.map((x) =>
                      x.key === s.key ? { ...x, sub_category: next } : x
                    )
                  )
                }
                onAddCategory={async (name) => {
                  const updated = await addCustomCategory("expense", name);
                  onPresetsChange(updated);
                }}
                onAddSubCategory={async (name) => {
                  if (!s.category) return;
                  const updated = await addCustomSubCategory(
                    "expense",
                    s.category,
                    name
                  );
                  onPresetsChange(updated);
                }}
              />
              <OnboardingField label={tTx("merchant")}>
                <input
                  value={s.merchant}
                  onChange={(e) =>
                    onSubsChange((prev) =>
                      prev.map((x) =>
                        x.key === s.key ? { ...x, merchant: e.target.value } : x
                      )
                    )
                  }
                  className={ONBOARDING_INPUT_CLASS}
                  placeholder={s.name || tTx("selectMerchant")}
                />
              </OnboardingField>
            </div>
          )}
          <OnboardingField
            label={
              s.sub_kind === "installment"
                ? t("installmentAmount")
                : t("regularAmount")
            }
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">
                {currencySymbol(s.currency)}
              </span>
              <input
                ref={(el) => {
                  amountInputRefs.current[s.key] = el;
                }}
                value={s.regular_amount || s.amount}
                onChange={(e) =>
                  onSubsChange((prev) =>
                    prev.map((x) =>
                      x.key === s.key
                        ? {
                            ...x,
                            regular_amount: formatAmountInput(
                              e.target.value,
                              s.currency
                            ),
                            amount: formatAmountInput(
                              e.target.value,
                              s.currency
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
          </OnboardingField>
          <OnboardingField label={t("paymentAccount")} asDiv>
            <AccountButtonPicker
              accounts={paymentAccounts}
              value={s.account_id}
              ariaLabel={t("paymentAccount")}
              filterAccounts={(a) =>
                a.kind !== "investment" && a.currency === s.currency
              }
              onRegister={() => setShowPaymentAccountRegister(true)}
              emptyText={t("selectPaymentAccount")}
              onChange={(accountId) => {
                onSubsChange((prev) =>
                  prev.map((x) => {
                    if (x.key !== s.key) return x;
                    const acc = paymentAccounts.find((a) => a.id === accountId);
                    if (!acc) return { ...x, account_id: accountId };
                    return {
                      ...x,
                      account_id: accountId,
                      currency: acc.currency as Currency,
                    };
                  })
                );
              }}
            />
          </OnboardingField>
          {currencyOptions.length > 1 && (
            <OnboardingField label={t("currency")} asDiv>
              <InlineButtonGroup
                value={s.currency}
                ariaLabel={t("currency")}
                options={currencyOptions}
                columns={2}
                onChange={(value) => {
                  const currency = value as Currency;
                  onSubsChange((prev) =>
                    prev.map((x) => {
                      if (x.key !== s.key) return x;
                      const account_id =
                        paymentAccountForCurrency(currency) || x.account_id;
                      return { ...x, currency, account_id };
                    })
                  );
                }}
              />
            </OnboardingField>
          )}
          {s.sub_kind === "subscription" && (
            <>
              <label className="inline-flex min-h-11 items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={s.promo_enabled}
                  onChange={(e) =>
                    onSubsChange((prev) =>
                      prev.map((x) =>
                        x.key === s.key
                          ? { ...x, promo_enabled: e.target.checked }
                          : x
                      )
                    )
                  }
                  className="h-4 w-4 rounded-sm accent-blue-500"
                />
                {t("promoEnabled")}
              </label>
              {s.promo_enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <OnboardingField label={t("promoAmount")}>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">
                        {currencySymbol(s.currency)}
                      </span>
                      <input
                        value={s.promo_amount}
                        onChange={(e) =>
                          onSubsChange((prev) =>
                            prev.map((x) =>
                              x.key === s.key
                                ? {
                                    ...x,
                                    promo_amount: formatAmountInput(
                                      e.target.value,
                                      s.currency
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
                  </OnboardingField>
                  <OnboardingField label={t("promoEndDate")}>
                    <DayPicker
                      value={parseDayKey(s.promo_end_date)}
                      onChange={(next) =>
                        onSubsChange((prev) =>
                          prev.map((x) =>
                            x.key === s.key
                              ? { ...x, promo_end_date: dayKey(next) }
                              : x
                          )
                        )
                      }
                      onClear={() =>
                        onSubsChange((prev) =>
                          prev.map((x) =>
                            x.key === s.key ? { ...x, promo_end_date: "" } : x
                          )
                        )
                      }
                      locale={locale}
                    />
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {t("promoEndOptionalHint")}
                    </p>
                  </OnboardingField>
                </div>
              )}
            </>
          )}
        </div>
        );
      })}
      </div>

      <OnboardingFooter>
        <button
          type="button"
          disabled={saving}
          onClick={onBack}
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

      {showPaymentAccountRegister && (
        <AccountRegisterModal
          currency={subsCurrency}
          accountType="personal"
          preferredType="expense"
          country={subsCountry}
          onClose={() => setShowPaymentAccountRegister(false)}
          onCreated={async (acc) => {
            setShowPaymentAccountRegister(false);
            await onRefreshPaymentAccounts();
            if (acc.kind !== "investment") {
              onSubsChange((prev) =>
                prev.map((s) =>
                  s.account_id
                    ? s
                    : s.currency === acc.currency
                      ? { ...s, account_id: acc.id }
                      : s
                )
              );
            }
          }}
        />
      )}
    </section>
  );
}
