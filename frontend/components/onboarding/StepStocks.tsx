"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  PiggyBank,
  Plus,
  SkipForward,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useTranslations } from "next-intl";

import AccountButtonPicker from "@/components/AccountButtonPicker";
import AccountRegisterModal from "@/components/AccountRegisterModal";
import CountryToggle from "@/components/CountryToggle";
import HoldingTickerSearch from "@/components/HoldingTickerSearch";
import OnboardingField from "@/components/OnboardingField";
import OnboardingScreenshotScan from "@/components/OnboardingScreenshotScan";
import {
  formatAmountInput,
  formatSharesInput,
  type Currency,
  type FinancialAccount,
  type OnboardingParseResult,
} from "@/lib/api";
import { currencySymbol, type BankCountry } from "@/lib/banks";
import { currencyForCountry } from "@/lib/locale-countries";

import InlineButtonGroup, { scrollCardIntoView } from "./InlineButtonGroup";
import OnboardingFooter from "./OnboardingFooter";
import StockScanTutorial from "./StockScanTutorial";
import {
  ONBOARDING_CARD_CLASS,
  ONBOARDING_DASHED_BTN_CLASS,
  ONBOARDING_INPUT_CLASS,
  ONBOARDING_ITEM_CARD_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
  defaultBrokerId,
  matchesBrokerCountry,
  newKey,
  type DraftHolding,
} from "./types";

interface Props {
  saving: boolean;
  enabledCountries: BankCountry[];
  brokerCountry: BankCountry;
  onBrokerCountryChange: (country: BankCountry) => void;
  investmentAccounts: FinancialAccount[];
  onRefreshInvestmentAccounts: () => Promise<void>;
  holdings: DraftHolding[];
  onHoldingsChange: React.Dispatch<React.SetStateAction<DraftHolding[]>>;
  onParsedScreenshot: (result: OnboardingParseResult) => void;
  onBack: () => void;
  onContinue: (skip: boolean) => void;
}

export default function StepStocks({
  saving,
  enabledCountries,
  brokerCountry,
  onBrokerCountryChange,
  investmentAccounts,
  onRefreshInvestmentAccounts,
  holdings,
  onHoldingsChange,
  onParsedScreenshot,
  onBack,
  onContinue,
}: Props) {
  const t = useTranslations("onboarding");
  const [showIntro, setShowIntro] = useState(
    holdings.every((h) => !h.ticker && !h.shares && !h.avg_price)
  );
  const [showBrokerRegister, setShowBrokerRegister] = useState(false);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  function focusAndFlashCard(key: string) {
    setHighlightedKey(key);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setHighlightedKey(null), 1200);
    requestAnimationFrame(() => {
      const card = cardRefs.current[key];
      scrollCardIntoView(card);
      const tickerInput = card?.querySelector("input");
      tickerInput?.focus({ preventScroll: true });
    });
  }

  const visibleInvestmentAccounts = investmentAccounts.filter((a) =>
    matchesBrokerCountry(a, brokerCountry)
  );
  const visibleHoldings = holdings.filter((h) => {
    if (!h.account_id) return true;
    const acc = investmentAccounts.find((a) => a.id === h.account_id);
    if (!acc) return true;
    return matchesBrokerCountry(acc, brokerCountry);
  });
  const defaultVisibleBrokerId =
    defaultBrokerId(visibleInvestmentAccounts) ||
    visibleInvestmentAccounts[0]?.id ||
    "";
  const defaultVisibleBrokerCurrency = (
    visibleInvestmentAccounts.find((a) => a.id === defaultVisibleBrokerId)
      ?.currency || currencyForCountry(brokerCountry)
  ) as Currency;

  function onboardingHelp(
    key: "brokerHelpCanada" | "brokerHelpKorea"
  ): string {
    return t.has(key) ? t(key) : t("brokerHelp");
  }

  const stockCurrencyOptions: { value: Currency; label: string }[] = Array.from(
    new Set<Currency>([
      ...enabledCountries.map((c) => currencyForCountry(c)),
      "USD",
    ])
  ).map((c) => ({ value: c, label: c }));

  if (showIntro) {
    return (
      <StockScanTutorial
        title={t("scanTutorial.stocksTitle")}
        body={t("scanTutorial.stocksBody")}
        note={t("scanTutorial.note")}
        noteInfo={t("scanTutorial.noteInfo")}
        noteInfoLabel={t("scanTutorial.noteInfoLabel")}
        step1Badge={t("scanTutorial.stockAccountReady")}
        steps={[
          t("scanTutorial.stepBroker"),
          t("scanTutorial.stepCaptureUpload"),
          t("scanTutorial.stepFilled"),
        ]}
        labels={{
          account: t("brokerAccountPick"),
          selectAccountPlaceholder: t("brokerAccountPick"),
          ticker: t("ticker"),
          currency: t("currency"),
          shares: t("shares"),
          avgPrice: t("avgPrice"),
        }}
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
          <TrendingUp
            className="h-5 w-5 shrink-0 text-blue-500"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("brokerTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {brokerCountry === "KR"
            ? onboardingHelp("brokerHelpKorea")
            : onboardingHelp("brokerHelpCanada")}
        </p>
      </div>

      <CountryToggle
        value={brokerCountry}
        onChange={onBrokerCountryChange}
        countries={enabledCountries}
      />

      <OnboardingScreenshotScan
        step="brokerage"
        disabled={saving}
        onParsed={onParsedScreenshot}
      />

      {visibleInvestmentAccounts.length === 0 ? (
        <div className={`${ONBOARDING_ITEM_CARD_CLASS} space-y-3`}>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t("noBrokerAccounts")}
          </p>
          <button
            type="button"
            onClick={() => setShowBrokerRegister(true)}
            className={ONBOARDING_DASHED_BTN_CLASS}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("addBrokerInline")}
          </button>
        </div>
      ) : (
        <div className={`${ONBOARDING_ITEM_CARD_CLASS} space-y-2.5`}>
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
            {t("brokerAccountSelect")}
          </p>
          <ul className="space-y-1.5">
            {visibleInvestmentAccounts.map((acc) => (
              <li
                key={acc.id}
                className="flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200"
              >
                <PiggyBank
                  className="h-4 w-4 text-blue-500 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 truncate">
                  {acc.institution ? `[${acc.institution}] ` : ""}
                  {acc.nickname || acc.name} ({acc.currency})
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setShowBrokerRegister(true)}
            className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t("addBrokerInline")}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          const key = newKey();
          onHoldingsChange((prev) => [
            {
              key,
              ticker: "",
              name: "",
              shares: "",
              avg_price: "",
              currency: defaultVisibleBrokerCurrency,
              account_id: defaultVisibleBrokerId,
            },
            ...prev,
          ]);
          focusAndFlashCard(key);
        }}
        className={`pressable ${ONBOARDING_DASHED_BTN_CLASS}`}
      >
        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("addHolding")}
      </button>

      {visibleHoldings.map((h) => (
          <div
            key={h.key}
            ref={(el) => {
              cardRefs.current[h.key] = el;
            }}
            className={`${ONBOARDING_ITEM_CARD_CLASS} space-y-3 ${
              highlightedKey === h.key ? "onboarding-card-flash" : ""
            }`}
          >
            <OnboardingField
              label={t("brokerAccountPick")}
              action={
                <button
                  type="button"
                  onClick={() =>
                    onHoldingsChange((prev) =>
                      prev.filter((x) => x.key !== h.key)
                    )
                  }
                  className="-my-1.5 -mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                  aria-label={t("remove")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              }
              asDiv
            >
              <AccountButtonPicker
                accounts={visibleInvestmentAccounts}
                value={h.account_id}
                ariaLabel={t("brokerAccountPick")}
                onRegister={() => setShowBrokerRegister(true)}
                emptyText={t("noBrokerAccounts")}
                onChange={(account_id) => {
                  const acc = investmentAccounts.find(
                    (a) => a.id === account_id
                  );
                  onHoldingsChange((prev) =>
                    prev.map((x) => {
                      if (x.key !== h.key) return x;
                      if (!acc) return { ...x, account_id };
                      return {
                        ...x,
                        account_id,
                        currency: (acc.currency as Currency) || x.currency,
                      };
                    })
                  );
                }}
              />
            </OnboardingField>
            <OnboardingField label={t("ticker")} asDiv>
              <HoldingTickerSearch
                ticker={h.ticker}
                name={h.name}
                currency={h.currency}
                inputClassName={`${ONBOARDING_INPUT_CLASS} pl-9`}
                onSelect={({ ticker, name, currency }) =>
                  onHoldingsChange((prev) =>
                    prev.map((x) =>
                      x.key === h.key
                        ? {
                            ...x,
                            ticker,
                            name,
                            currency,
                            avg_price: x.avg_price
                              ? formatAmountInput(x.avg_price, currency)
                              : x.avg_price,
                          }
                        : x
                    )
                  )
                }
              />
            </OnboardingField>
            <OnboardingField label={t("currency")} asDiv>
              <InlineButtonGroup
                value={h.currency}
                ariaLabel={t("currency")}
                options={stockCurrencyOptions}
                columns={stockCurrencyOptions.length >= 3 ? 3 : 2}
                onChange={(value) =>
                  onHoldingsChange((prev) =>
                    prev.map((x) =>
                      x.key === h.key
                        ? {
                            ...x,
                            currency: value as Currency,
                            avg_price: x.avg_price
                              ? formatAmountInput(
                                  x.avg_price,
                                  value as Currency
                                )
                              : x.avg_price,
                          }
                        : x
                    )
                  )
                }
              />
            </OnboardingField>
            <div className="grid grid-cols-2 gap-2.5">
              <OnboardingField label={t("shares")}>
                <input
                  value={h.shares}
                  onChange={(e) =>
                    onHoldingsChange((prev) =>
                      prev.map((x) =>
                        x.key === h.key
                          ? {
                              ...x,
                              shares: formatSharesInput(e.target.value),
                            }
                          : x
                      )
                    )
                  }
                  inputMode="decimal"
                  className={`${ONBOARDING_INPUT_CLASS} tabular-nums`}
                />
              </OnboardingField>
              <OnboardingField label={t("avgPrice")}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">
                    {currencySymbol(h.currency)}
                  </span>
                  <input
                    value={h.avg_price}
                    onChange={(e) =>
                      onHoldingsChange((prev) =>
                        prev.map((x) =>
                          x.key === h.key
                            ? {
                                ...x,
                                avg_price: formatAmountInput(
                                  e.target.value,
                                  h.currency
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
            </div>
          </div>
      ))}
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

      {showBrokerRegister && (
        <AccountRegisterModal
          currency={brokerCountry === "KR" ? "USD" : "CAD"}
          accountType="personal"
          preferredType="income"
          country={brokerCountry}
          initialKind="investment"
          onClose={() => setShowBrokerRegister(false)}
          onCreated={async (acc) => {
            setShowBrokerRegister(false);
            await onRefreshInvestmentAccounts();
            if (acc.kind === "investment") {
              onHoldingsChange((prev) =>
                prev.map((h) =>
                  h.account_id
                    ? h
                    : {
                        ...h,
                        account_id: acc.id,
                        currency: acc.currency as Currency,
                      }
                )
              );
            }
          }}
        />
      )}
    </section>
  );
}
