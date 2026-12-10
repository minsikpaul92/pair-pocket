"use client";

import { CalendarX2, Camera, Loader2, Plus, Repeat, SkipForward, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useEffect, useEffectEvent, useRef, useState } from "react";

import SubscriptionRegisterModal from "@/components/SubscriptionRegisterModal";
import FloatingActionStack from "@/components/FloatingActionStack";
import {
  ONBOARDING_SCAN_MAX_IMAGES,
  resizeImageFile,
} from "@/components/OnboardingScreenshotScan";
import {
  AccountType,
  CategoryPresets,
  Currency,
  LedgerScope,
  MonthlySubscriptionSummary,
  OnboardingParseResult,
  Subscription,
  SubscriptionOccurrence,
  accountLabel,
  fetchAccounts,
  fetchAllPendingOccurrences,
  fetchAllSubscriptionMonthlySummary,
  fetchPendingOccurrences,
  fetchSubscriptionMonthlySummary,
  fetchSubscriptions,
  formatAmount,
  isPromoActive,
  parseOnboardingScreenshots,
  scheduleSubscriptionCancel,
  skipSubscriptionOccurrence,
  subscriptionDisplayAmount,
  subscriptionScheduleAmountClass,
  SubscriptionDraft,
} from "@/lib/api";
import { monthKey } from "@/lib/date";
import {
  formatSubscriptionDate,
  translateBillingCycle,
  translateSubscriptionSource,
  translateSubscriptionStatus,
  translateSubscriptionTracking,
} from "@/lib/subscription-i18n";
import { translateCategory, translateSubCategory } from "@/lib/category-i18n";
import { isApiError, translateError } from "@/lib/errors";
import { onSignal } from "@/lib/tour/signals";
import type { BankCountry } from "@/lib/banks";
import {
  HOME_COUNTRY,
  countryForCurrency,
  currenciesForScope,
  currencyFlag,
  currencyForCountry,
  isCountryCurrency,
  resolveScopeCurrency,
  type CountryCurrency,
} from "@/lib/locale-countries";

interface Props {
  scope: LedgerScope;
  enabledCountries?: BankCountry[];
  defaultCurrency?: CountryCurrency;
  accountType?: AccountType;
  hasPartner?: boolean;
  month: Date;
  version: number;
  presets: CategoryPresets | null;
  userEmail?: string | null;
  focusSubscriptionId?: string | null;
  focusCancelAction?: boolean;
  onFocusHandled?: () => void;
  /** The next saved entry to turn into a subscription, if any. */
  draft?: SubscriptionDraft | null;
  /** Called when the form for `draft` is closed or saved, so the next one can open. */
  onDraftDone?: () => void;
  onChanged: () => void;
  onPresetsChange: (presets: CategoryPresets) => void;
}

function MonthlyTotalsSection({
  scope,
  enabledCountries,
  summary,
  t,
}: {
  scope: LedgerScope;
  enabledCountries?: BankCountry[];
  summary: MonthlySubscriptionSummary;
  t: ReturnType<typeof useTranslations<"subscriptions">>;
}) {
  const currencies: Currency[] = currenciesForScope(scope, enabledCountries);

  return (
    <section data-tour="subs-totals" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="card-inset p-4">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {t("monthlySubscriptionTotal")}
        </p>
        <div className="mt-2 space-y-1">
          {currencies.map((c) => (
            <p
              key={`sub-${c}`}
              className="text-lg font-bold tabular-nums text-gray-900 dark:text-white"
            >
              {scope === "ALL" && currencies.length > 1 && `${currencyFlag(c)} `}
              {formatAmount(summary.subscription_total[c] ?? 0, c)}
            </p>
          ))}
        </div>
      </div>
      <div className="card-inset p-4">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {t("monthlyInstallmentTotal")}
        </p>
        <div className="mt-2 space-y-1">
          {currencies.map((c) => (
            <p
              key={`inst-${c}`}
              className="text-lg font-bold tabular-nums text-gray-900 dark:text-white"
            >
              {scope === "ALL" && currencies.length > 1 && `${currencyFlag(c)} `}
              {formatAmount(summary.installment_total[c] ?? 0, c)}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}

function PendingSection({
  scope,
  enabledCountries,
  pending,
  subscriptions,
  onSelectOccurrence,
  onSkipOccurrence,
  t,
  tCommon,
  locale,
}: {
  scope: LedgerScope;
  enabledCountries?: BankCountry[];
  pending: SubscriptionOccurrence[];
  subscriptions: Subscription[];
  onSelectOccurrence: (occ: SubscriptionOccurrence) => void;
  onSkipOccurrence: (occ: SubscriptionOccurrence) => void;
  t: ReturnType<typeof useTranslations<"subscriptions">>;
  tCommon: ReturnType<typeof useTranslations<"common">>;
  locale: string;
}) {
  if (pending.length === 0) return null;

  const groupedCurrencies = currenciesForScope(scope, enabledCountries);
  const subById = new Map(subscriptions.map((s) => [s.id, s]));

  function renderList(items: SubscriptionOccurrence[]) {
    return items.map((occ) => {
      const sub = subById.get(occ.subscription_id);
      const cycle = occ.subscription_billing_cycle ?? sub?.cycle;
      const sourceLabel = translateSubscriptionSource(sub ?? cycle, t);
      const tone = subscriptionScheduleAmountClass(occ.due_date);
      return (
        <li key={occ.id}>
          <div className="flex items-center gap-1 px-2 py-1">
            <button
              type="button"
              onClick={() => onSelectOccurrence(occ)}
              className="flex flex-1 items-center justify-between gap-3 px-2 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors rounded-lg min-w-0"
            >
              <div className="min-w-0">
                <p className={`text-sm font-medium truncate ${tone}`}>
                  {occ.subscription_name || t("defaultName")}
                  {sourceLabel && (
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-normal">
                      {" "}
                      {sourceLabel}
                    </span>
                  )}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {formatSubscriptionDate(occ.due_date, locale)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className={`text-sm font-semibold tabular-nums whitespace-nowrap ${tone}`}>
                  {formatAmount(occ.amount, occ.currency)}
                </p>
                {sub && isPromoActive(sub, occ.due_date) && occ.amount !== sub.amount && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 line-through tabular-nums">
                    {formatAmount(sub.amount, occ.currency)}
                  </p>
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onSkipOccurrence(occ)}
              title={t("skipPayment")}
              aria-label={t("skipPayment")}
              className="shrink-0 rounded-lg p-2 text-gray-500 dark:text-gray-400 hover:text-amber-600 dark:hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>
        </li>
      );
    });
  }

  return (
    <section data-tour="subs-due" className="card-inset overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t("pendingThisMonth")}
        </p>
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-gray-700">
        {scope === "ALL" && groupedCurrencies.length > 1 ? (
          groupedCurrencies.map((c) => {
            const list = pending.filter((o) => o.currency === c);
            if (list.length === 0) return null;
            const country = countryForCurrency(c);
            return (
              <Fragment key={`pending-${c}`}>
                <li className="px-4 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-50/80 dark:bg-gray-800/50">
                  {currencyFlag(c)} {tCommon(country === "KR" ? "korea" : "canada")}
                </li>
                {renderList(list)}
              </Fragment>
            );
          })
        ) : (
          renderList(pending)
        )}
      </ul>
    </section>
  );
}

const EMPTY_SUMMARY: MonthlySubscriptionSummary = {
  month: "",
  subscription_total: {},
  installment_total: {},
};

export default function SubscriptionsView({
  scope,
  enabledCountries,
  defaultCurrency = currencyForCountry(HOME_COUNTRY),
  accountType = "personal",
  hasPartner = false,
  month,
  version,
  presets,
  userEmail = null,
  focusSubscriptionId = null,
  focusCancelAction = false,
  onFocusHandled,
  draft = null,
  onDraftDone,
  onChanged,
  onPresetsChange,
}: Props) {
  const t = useTranslations("subscriptions");
  const tCommon = useTranslations("common");
  const tCategories = useTranslations("categories");
  const tSubCategories = useTranslations("subCategories");
  const tErrors = useTranslations("errors");
  const tOnboarding = useTranslations("onboarding");
  const locale = useLocale();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [pending, setPending] = useState<SubscriptionOccurrence[]>([]);
  const [summary, setSummary] = useState<MonthlySubscriptionSummary>(
    EMPTY_SUMMARY
  );
  const [accountNames, setAccountNames] = useState<Record<string, string>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [showRegister, setShowRegister] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [registerCurrency, setRegisterCurrency] = useState<Currency>(
    resolveScopeCurrency(scope, defaultCurrency)
  );
  const [initialParse, setInitialParse] = useState<OnboardingParseResult | null>(
    null
  );
  const [scanning, setScanning] = useState(false);
  const [scanningCount, setScanningCount] = useState(0);
  const subCameraRef = useRef<HTMLInputElement>(null);

  const monthStr = monthKey(month);

  useEffect(() => {
    setLoading(true);
    const loadSubs =
      scope === "ALL"
        ? Promise.all([
            fetchSubscriptions({
              currency: "CAD",
              month: monthStr,
              accountType,
            }),
            fetchSubscriptions({
              currency: "KRW",
              month: monthStr,
              accountType,
            }),
          ]).then(([cad, krw]) => [...cad, ...krw])
        : fetchSubscriptions({
            currency: scope,
            month: monthStr,
            accountType,
          });

    const loadPending =
      scope === "ALL"
        ? fetchAllPendingOccurrences({ month: monthStr, accountType })
        : fetchPendingOccurrences({
            month: monthStr,
            currency: scope,
            accountType,
          });

    const loadSummary =
      scope === "ALL"
        ? fetchAllSubscriptionMonthlySummary(monthStr, accountType)
        : fetchSubscriptionMonthlySummary({
            month: monthStr,
            currency: scope,
            accountType,
          });

    const loadAccounts =
      scope === "ALL"
        ? Promise.all([
            fetchAccounts({ currency: "CAD", accountType }),
            fetchAccounts({ currency: "KRW", accountType }),
          ]).then(([cad, krw]) => [...cad, ...krw])
        : fetchAccounts({ currency: scope, accountType });

    Promise.all([loadSubs, loadPending, loadSummary, loadAccounts])
      .then(([subs, occs, monthlySummary, accounts]) => {
        setSubscriptions(subs);
        setPending(occs);
        setSummary(monthlySummary);
        const map: Record<string, string> = {};
        for (const a of accounts) map[a.id] = accountLabel(a);
        setAccountNames(map);
      })
      .catch(() => {
        setSubscriptions([]);
        setPending([]);
        setSummary({ ...EMPTY_SUMMARY, month: monthStr });
      })
      .finally(() => setLoading(false));
  }, [scope, accountType, monthStr, version]);

  async function toggleCancelSchedule(sub: Subscription, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await scheduleSubscriptionCancel(sub.id);
      onChanged();
    } catch {
      // ignore
    }
  }

  const [activeDraft, setActiveDraft] = useState<SubscriptionDraft | null>(null);

  useEffect(() => {
    if (!draft || !presets) return;
    setEditing(null);
    setInitialParse(null);
    setRegisterCurrency(draft.currency);
    setActiveDraft(draft);
    setShowRegister(true);
  }, [draft, presets]);

  function closeModal() {
    setShowRegister(false);
    setEditing(null);
    setInitialParse(null);
    if (activeDraft) {
      setActiveDraft(null);
      onDraftDone?.();
    }
  }

  async function scanSubscriptionFiles(rawFiles: File[]) {
    if (scanning) return;
    const images = rawFiles
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, ONBOARDING_SCAN_MAX_IMAGES);
    if (images.length === 0) return;

    setScanning(true);
    setScanningCount(images.length);
    try {
      const resized: File[] = [];
      for (const file of images) {
        resized.push(await resizeImageFile(file));
      }
      const result = await parseOnboardingScreenshots("subscriptions", resized);
      const parsedCurrency = String(
        result.data.subscriptions?.[0]?.currency || ""
      ).toUpperCase();
      const nextCurrency: Currency = isCountryCurrency(scope)
        ? scope
        : isCountryCurrency(parsedCurrency)
          ? parsedCurrency
          : defaultCurrency;
      setEditing(null);
      setActiveDraft(null);
      setRegisterCurrency(nextCurrency);
      setInitialParse(result);
      setShowRegister(true);
    } catch (err) {
      alert(
        isApiError(err)
          ? translateError(err, tErrors, "aiFailed")
          : err instanceof Error && err.message
          ? err.message
          : translateError(err, tErrors, "aiFailed")
      );
    } finally {
      setScanning(false);
      setScanningCount(0);
    }
  }

  async function handleSubCameraFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    const list = Array.from(files);
    e.target.value = "";
    await scanSubscriptionFiles(list);
  }

  // Desktop: pasting a screenshot on Fixed Expenses runs the subscription AI scan
  // directly (when the modal is closed; the modal's own scanner handles paste when open).
  const pasteStateRef = useRef({
    blocked: false,
    scan: scanSubscriptionFiles,
  });
  pasteStateRef.current = {
    blocked: showRegister || scanning || loading || !presets,
    scan: scanSubscriptionFiles,
  };

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (e.defaultPrevented || pasteStateRef.current.blocked) return;
      const items = Array.from(e.clipboardData?.items ?? []);
      const images = items
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f !== null);
      if (images.length === 0) return;
      e.preventDefault();
      void pasteStateRef.current.scan(images);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  function openCreate() {
    setEditing(null);
    setInitialParse(null);
    setRegisterCurrency(resolveScopeCurrency(scope, defaultCurrency));
    setShowRegister(true);
  }

  const onTourOpenSubModal = useEffectEvent(() => openCreate());
  const onTourCloseModals = useEffectEvent(() => closeModal());

  useEffect(() => {
    const offOpen = onSignal("openSubModal", () => onTourOpenSubModal());
    const offClose = onSignal("closeModals", () => onTourCloseModals());
    return () => {
      offOpen();
      offClose();
    };
  }, []);

  function openEdit(sub: Subscription) {
    setEditing(sub);
    setInitialParse(null);
    setRegisterCurrency(sub.currency);
    setShowRegister(true);
  }

  function openFromOccurrence(occ: SubscriptionOccurrence) {
    const sub = subscriptions.find((s) => s.id === occ.subscription_id);
    if (sub) openEdit(sub);
  }

  async function handleSkipOccurrence(occ: SubscriptionOccurrence) {
    const name = occ.subscription_name || t("defaultName");
    const dateLabel = formatSubscriptionDate(occ.due_date, locale);
    if (
      !window.confirm(
        t("skipConfirm", { name, date: dateLabel })
      )
    ) {
      return;
    }
    try {
      await skipSubscriptionOccurrence(occ.id);
      onChanged();
    } catch (err) {
      alert(translateError(err, tErrors, "skipSubscriptionOccurrence"));
    }
  }

  useEffect(() => {
    if (!focusSubscriptionId || subscriptions.length === 0) return;
    const sub = subscriptions.find((s) => s.id === focusSubscriptionId);
    if (!sub) return;

    if (focusCancelAction && sub.status === "active") {
      scheduleSubscriptionCancel(sub.id)
        .then(() => onChanged())
        .catch(() => openEdit(sub))
        .finally(() => onFocusHandled?.());
      return;
    }

    openEdit(sub);
    onFocusHandled?.();
  }, [focusSubscriptionId, focusCancelAction, subscriptions, onFocusHandled, onChanged]);

  function renderSubscription(sub: Subscription, showFlag: boolean) {
    const displayAmount = subscriptionDisplayAmount(sub, month);
    const promoOn = isPromoActive(sub, month);
    const sourceLabel = translateSubscriptionSource(sub, t);

    return (
      <li key={sub.id} className="relative">
        <button
          type="button"
          onClick={() => openEdit(sub)}
          className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors"
        >
          <div className="mt-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 p-2">
            <Repeat className="h-4 w-4 text-blue-500" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <p className="text-sm font-semibold truncate">
                {showFlag && currencyFlag(sub.currency)
                  ? `${currencyFlag(sub.currency)} `
                  : ""}
                {sub.name}
              </p>
              {sourceLabel && (
                <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400 font-normal">
                  {sourceLabel}
                </span>
              )}
              <span className="shrink-0 rounded-md bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                {translateSubscriptionStatus(sub.status, t)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-blue-500 font-medium">
              {translateSubscriptionTracking(sub, t, locale, month)}
            </p>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 truncate">
              {translateBillingCycle(sub.cycle, t)}
              {" · "}
              {translateCategory(sub.category, tCategories)} ›{" "}
              {translateSubCategory(sub.sub_category, tSubCategories)}
              {sub.counter_account_id && accountNames[sub.counter_account_id]
                ? ` · ${accountNames[sub.account_id] || ""} → ${accountNames[sub.counter_account_id]}`
                : accountNames[sub.account_id]
                  ? ` · ${accountNames[sub.account_id]}`
                  : ""}
            </p>
            {sub.next_due_date && sub.status === "active" && (
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {t("nextPayment")}{" "}
                {formatSubscriptionDate(sub.next_due_date, locale)}
              </p>
            )}
            {sub.status === "cancel_scheduled" &&
              sub.end_date && (
                <p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
                  {formatSubscriptionDate(sub.end_date, locale)}{" "}
                  {t("hiddenAfter")}
                </p>
              )}
            {promoOn && (
              <p className="mt-0.5 text-xs text-emerald-600 dark:text-emerald-400">
                {sub.promo_end_date
                  ? `${t("promoUntil")} ~ ${formatSubscriptionDate(sub.promo_end_date, locale)}`
                  : t("promoActive")}
              </p>
            )}
          </div>
          <div className="text-right shrink-0 pr-16">
            <p className="text-sm font-bold tabular-nums whitespace-nowrap">
              {formatAmount(displayAmount, sub.currency)}
            </p>
            {promoOn && displayAmount !== sub.amount && (
              <p className="text-xs text-gray-500 dark:text-gray-400 line-through tabular-nums">
                {formatAmount(sub.amount, sub.currency)}
              </p>
            )}
          </div>
        </button>
        {(sub.status === "active" || sub.status === "cancel_scheduled") && (
          <button
            type="button"
            onClick={(e) => toggleCancelSchedule(sub, e)}
            className="absolute right-3 top-1/2 -translate-y-1/2 shrink-0 flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            {sub.status === "cancel_scheduled" ? (
              <>
                <Undo2 className="h-3 w-3" /> {t("undoCancel")}
              </>
            ) : (
              <>
                <CalendarX2 className="h-3 w-3" /> {t("cancel")}
              </>
            )}
          </button>
        )}
      </li>
    );
  }

  if (loading) {
    return (
      <div className="h-40 w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
    );
  }

  const activeCurrencies = currenciesForScope(scope, enabledCountries);

  function partitionSubs(list: Subscription[]) {
    const fixed = list.filter((s) => s.is_fixed_bill);
    const installments = list.filter(
      (s) => !s.is_fixed_bill && s.cycle === "installment"
    );
    const recurring = list.filter(
      (s) => !s.is_fixed_bill && s.cycle !== "installment"
    );
    return { recurring, installments, fixed };
  }

  function renderGroupedList(list: Subscription[], showFlag: boolean) {
    const { recurring, installments, fixed } = partitionSubs(list);
    const blocks: { label: string; items: Subscription[] }[] = [
      { label: t("sectionSubscriptions"), items: recurring },
      { label: t("sectionInstallments"), items: installments },
      { label: t("sectionFixedBills"), items: fixed },
    ];
    return blocks.flatMap(({ label, items }) => {
      if (items.length === 0) return [];
      return [
        <li
          key={`sec-${label}-${showFlag ? "flag" : "plain"}`}
          className="px-4 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-50/80 dark:bg-gray-800/50"
        >
          {label}
        </li>,
        ...items.map((sub) => renderSubscription(sub, showFlag)),
      ];
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div data-tour="subs-header" className="min-w-0 flex-1">
          <h2 className="text-lg font-bold tracking-tight">{t("title")}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 wrap-break-word">
            {t("subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          data-tour="subs-add"
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          {t("add")}
        </button>
      </div>

      <MonthlyTotalsSection
        scope={scope}
        enabledCountries={enabledCountries}
        summary={summary}
        t={t}
      />

      <PendingSection
        scope={scope}
        enabledCountries={enabledCountries}
        pending={pending}
        subscriptions={subscriptions}
        onSelectOccurrence={openFromOccurrence}
        onSkipOccurrence={handleSkipOccurrence}
        t={t}
        tCommon={tCommon}
        locale={locale}
      />

      <section
        data-tour={pending.length === 0 ? "subs-due" : undefined}
        className="card-inset overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
            {t("registered")}
          </p>
        </div>
        {subscriptions.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
            {t("empty")}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {scope === "ALL" && activeCurrencies.length > 1 ? (
              activeCurrencies.map((c) => {
                const list = subscriptions.filter((s) => s.currency === c);
                if (list.length === 0) return null;
                const country = countryForCurrency(c);
                return (
                  <Fragment key={`subs-${c}`}>
                    <li className="px-4 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-50/80 dark:bg-gray-800/50">
                      {currencyFlag(c)} {tCommon(country === "KR" ? "korea" : "canada")}
                    </li>
                    {renderGroupedList(list, false)}
                  </Fragment>
                );
              })
            ) : (
              renderGroupedList(subscriptions, false)
            )}
          </ul>
        )}
      </section>

      {showRegister && presets && (
        <SubscriptionRegisterModal
          currency={registerCurrency}
          accountType={accountType}
          hasPartner={hasPartner}
          presets={presets}
          editing={editing}
          initialParse={initialParse}
          draft={activeDraft}
          userEmail={userEmail}
          onClose={closeModal}
          onSaved={() => {
            closeModal();
            onChanged();
          }}
          onPresetsChange={onPresetsChange}
        />
      )}

      <input
        ref={subCameraRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleSubCameraFiles(e)}
      />

      {scanning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-2xl flex flex-col items-center space-y-4 max-w-xs text-center border border-gray-100 dark:border-gray-700">
            <Loader2 className="h-10 w-10 animate-spin text-blue-500" />
            <div>
              <p className="text-sm font-bold text-gray-900 dark:text-white">
                {tOnboarding("aiTitle")}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {scanningCount > 0
                  ? tOnboarding("aiScanning", { count: scanningCount })
                  : tOnboarding("aiWorking")}
              </p>
            </div>
          </div>
        </div>
      )}

      <FloatingActionStack
        onCamera={() => subCameraRef.current?.click()}
        onAdd={openCreate}
        cameraLabel={t("scanPhoto")}
        addLabel={t("add")}
        cameraBusy={scanning}
        CameraIcon={Camera}
        AddIcon={Plus}
        cameraBusyIcon={<Loader2 className="h-6 w-6 animate-spin" />}
      />
    </div>
  );
}
