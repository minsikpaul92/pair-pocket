"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import StepAccounts from "@/components/onboarding/StepAccounts";
import StepBasics from "@/components/onboarding/StepBasics";
import StepBills from "@/components/onboarding/StepBills";
import StepPartner from "@/components/onboarding/StepPartner";
import StepStocks from "@/components/onboarding/StepStocks";
import {
  ACCOUNTS_STORAGE_KEY,
  COUNTRIES_STORAGE_KEY,
  DEFAULT_COUNTRY_STORAGE_KEY,
  DEFAULT_FIXED_CATEGORY,
  DEFAULT_FIXED_UTILITIES_SUB_CATEGORY,
  DEFAULT_SUB_CATEGORY,
  DEFAULT_SUB_SUB_CATEGORY,
  FIXED_BILL_OPTIONS,
  HOLDINGS_STORAGE_KEY,
  SUBS_STORAGE_KEY,
  accountToDraft,
  billingStartDate,
  clearAllOnboardingStorage,
  defaultBrokerId,
  draftDefaultRoles,
  emptyDraftSub,
  holdingToDraft,
  installmentCurrentRound,
  installmentEndFromTotal,
  installmentTotalFromDates,
  matchesBrokerCountry,
  newKey,
  normalizeIsoDate,
  preferredPaymentAccountId,
  readJsonSession,
  readStoredLocales,
  readStoredStep,
  subscriptionToDraft,
  toIsoDateTime,
  todayISO,
  writeJsonSession,
  writeStoredLocales,
  writeStoredStep,
  type DraftAccount,
  type DraftHolding,
  type DraftSub,
  type Step,
} from "@/components/onboarding/types";
import type { AppLocale } from "@/i18n/locales";
import { usePathname, useRouter } from "@/i18n/navigation";
import {
  TRANSFER_CATEGORY,
  amountToInput,
  categoriesForType,
  completeOnboarding,
  createAccount,
  createStockHolding,
  createSubscription,
  fetchAccounts,
  fetchCanadaSubscriptions,
  fetchCategoryPresets,
  fetchKoreaSubscriptions,
  fetchStockHoldings,
  fetchSubscriptions,
  fetchUserSettings,
  maskAccountNumber,
  normalizeLastFour,
  parseAmountInput,
  saveOnboardingBasics,
  saveOnboardingStep,
  updateAccount,
  updateStockHolding,
  updateSubscription,
  type BillingCycle,
  type CanadaSubscriptionChip,
  type CategoryPresets,
  type Currency,
  type FinancialAccount,
  type FinancialAccountKind,
  type OnboardingParseResult,
  type Subscription,
  type UserSettings,
} from "@/lib/api";
import type { BankCountry } from "@/lib/banks";
import { rememberUserLocale } from "@/lib/user-locale";
import {
  COUNTRIES,
  HOME_COUNTRY,
  currencyForCountry,
  defaultCountry,
  enabledCountriesFromSettings,
} from "@/lib/locale-countries";

/** Korean browsers start in Korean; everything else starts in English. */
function detectBrowserLocale(): AppLocale {
  const first = typeof navigator === "undefined" ? "" : navigator.languages?.[0] ?? navigator.language;
  return first?.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export default function OnboardingWizard() {
  const t = useTranslations("onboarding");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [step, setStep] = useState<Step>(0);
  const [presets, setPresets] = useState<CategoryPresets | null>(null);

  const [startDate, setStartDate] = useState(todayISO());
  const [sharedStartDate, setSharedStartDate] = useState<string | null>(null);
  const [selectedLocales, setSelectedLocales] = useState<AppLocale[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<BankCountry[]>(
    []
  );
  const [selectedDefaultCountry, setSelectedDefaultCountry] =
    useState<BankCountry>(HOME_COUNTRY);

  const [accounts, setAccounts] = useState<DraftAccount[]>([]);
  const [assetCountry, setAssetCountry] = useState<BankCountry>(HOME_COUNTRY);
  const [subsCountry, setSubsCountry] = useState<BankCountry>(HOME_COUNTRY);
  const [brokerCountry, setBrokerCountry] = useState<BankCountry>(HOME_COUNTRY);

  const [customInstitutions, setCustomInstitutions] = useState<string[]>([]);
  const [subs, setSubs] = useState<DraftSub[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<FinancialAccount[]>(
    []
  );
  const [investmentAccounts, setInvestmentAccounts] = useState<
    FinancialAccount[]
  >([]);
  const [holdings, setHoldings] = useState<DraftHolding[]>([]);

  const [chips, setChips] = useState<{
    top7: CanadaSubscriptionChip[];
    more: CanadaSubscriptionChip[];
  }>({ top7: [], more: [] });
  const [krChips, setKrChips] = useState<{
    top7: CanadaSubscriptionChip[];
    more: CanadaSubscriptionChip[];
  }>({ top7: [], more: [] });
  const hydratedRef = useRef(false);

  const enabledCountries = selectedCountries;

  function toggleOnboardingCountry(code: BankCountry) {
    const nextSet = selectedCountries.includes(code)
      ? selectedCountries.filter((c) => c !== code)
      : [...selectedCountries, code];
    const next = COUNTRIES.map((c) => c.code).filter((c) =>
      nextSet.includes(c)
    );
    const nextDefault = defaultCountry(next, selectedDefaultCountry);
    setSelectedCountries(next);
    setSelectedDefaultCountry(nextDefault);
    if (!next.includes(assetCountry)) setAssetCountry(nextDefault);
    if (!next.includes(subsCountry)) setSubsCountry(nextDefault);
    if (!next.includes(brokerCountry)) setBrokerCountry(nextDefault);
    writeJsonSession(COUNTRIES_STORAGE_KEY, next);
    writeJsonSession(DEFAULT_COUNTRY_STORAGE_KEY, nextDefault);
  }

  function changeOnboardingDefaultCountry(code: BankCountry) {
    if (!selectedCountries.includes(code)) return;
    setSelectedDefaultCountry(code);
    writeJsonSession(DEFAULT_COUNTRY_STORAGE_KEY, code);
    setAssetCountry(code);
    setSubsCountry(code);
    setBrokerCountry(code);
  }

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    (async () => {
      try {
        const [s, canada, korea, categoryPresets] = await Promise.all([
          fetchUserSettings(),
          fetchCanadaSubscriptions().catch(() => ({ top7: [], more: [] })),
          fetchKoreaSubscriptions().catch(() => ({ top7: [], more: [] })),
          fetchCategoryPresets().catch(() => null),
        ]);
        setSettings(s);
        setChips(canada);
        setKrChips(korea);
        if (categoryPresets) setPresets(categoryPresets);
        setCustomInstitutions(s.institutions || []);
        if (s.ledger_start_date) setStartDate(s.ledger_start_date);
        setSharedStartDate(s.shared_ledger_start_date || null);

        const savedStep = Math.min(
          Math.max(s.onboarding_personal_step ?? 0, 0),
          4
        ) as Step;
        const basicsDone = Boolean(
          s.ledger_start_date &&
            (s.preferred_locales?.length || s.preferred_locale)
        );
        // Locale switch remounts this page. Keep in-progress session picks
        // (e.g. primary language) instead of treating every step-0 visit as a
        // full data reset.
        const sessionStep = readStoredStep();
        const storedLocalesEarly = readStoredLocales();
        const midOnboardingSession = Boolean(
          (sessionStep != null && sessionStep > 0) ||
            (storedLocalesEarly && storedLocalesEarly.length > 0)
        );
        const freshStart =
          !s.onboarding_personal_completed &&
          !basicsDone &&
          savedStep === 0 &&
          !midOnboardingSession;

        // After full data reset (no mid-session drafts), ignore stale session.
        if (freshStart) {
          clearAllOnboardingStorage();
        }

        const storedLocales = freshStart ? null : storedLocalesEarly;
        const fromSettings = (s.preferred_locales?.length
          ? s.preferred_locales
          : s.preferred_locale
            ? [s.preferred_locale]
            : []) as AppLocale[];
        let initialLocales: AppLocale[] =
          storedLocales && storedLocales.length
            ? storedLocales
            : fromSettings.length
              ? fromSettings.slice(0, 1)
              : [];
        if (!initialLocales.length) {
          // First visit: start from the browser language (Korean or English).
          const detected = detectBrowserLocale();
          initialLocales = [detected];
          writeStoredLocales(initialLocales);
          if (detected !== locale) {
            rememberUserLocale(detected);
            router.replace(pathname, { locale: detected });
            return;
          }
        }
        setSelectedLocales(initialLocales);
        if (initialLocales.length) writeStoredLocales(initialLocales);

        const storedCountries = freshStart
          ? null
          : readJsonSession<BankCountry[]>(COUNTRIES_STORAGE_KEY);
        const initialCountries: BankCountry[] =
          storedCountries && storedCountries.length
            ? COUNTRIES.map((c) => c.code).filter((c) =>
                storedCountries.includes(c)
              )
            : basicsDone && s.enabled_countries?.length
              ? enabledCountriesFromSettings(s)
              : [];
        const storedDefaultCountry = freshStart
          ? null
          : readJsonSession<BankCountry>(DEFAULT_COUNTRY_STORAGE_KEY);
        const initialDefaultCountry = defaultCountry(
          initialCountries,
          storedDefaultCountry ?? s.default_country
        );
        setSelectedCountries(initialCountries);
        setSelectedDefaultCountry(initialDefaultCountry);
        setAssetCountry(initialDefaultCountry);
        setSubsCountry(initialDefaultCountry);
        setBrokerCountry(initialDefaultCountry);

        // Restore drafts after locale remount so Back/Continue keep user input.
        if (!freshStart) {
          const storedAccounts =
            readJsonSession<DraftAccount[]>(ACCOUNTS_STORAGE_KEY) || [];
          const storedSubs =
            readJsonSession<DraftSub[]>(SUBS_STORAGE_KEY) || [];
          const storedHoldings =
            readJsonSession<DraftHolding[]>(HOLDINGS_STORAGE_KEY) || [];
          if (storedAccounts.length) setAccounts(storedAccounts);
          if (storedSubs.length) setSubs(storedSubs);
          if (storedHoldings.length) setHoldings(storedHoldings);
        }

        // Locale switch remounts this page; prefer in-session step so the
        // wizard does not jump ahead from stale server progress.
        let initial: Step = 0;
        if (!freshStart && sessionStep != null) {
          initial = sessionStep;
        } else if (basicsDone) {
          initial = savedStep >= 1 ? savedStep : 1;
        } else {
          initial = 0;
        }
        setStep(initial);
        writeStoredStep(initial);
        if (initial >= 2) {
          try {
            const list = await fetchAccounts({ accountType: "personal" });
            setPaymentAccounts(list.filter((a) => a.kind !== "investment"));
            if (initial >= 3) {
              setInvestmentAccounts(list.filter((a) => a.kind === "investment"));
            }
          } catch {
            setPaymentAccounts([]);
          }
        }

        // If drafts were lost (no session) but server already has data, hydrate.
        if (!freshStart && initial >= 1) {
          const hasStoredAccounts = Boolean(
            (readJsonSession<DraftAccount[]>(ACCOUNTS_STORAGE_KEY) || []).length
          );
          if (!hasStoredAccounts) {
            try {
              const list = await fetchAccounts({ accountType: "personal" });
              if (list.length) setAccounts(list.map(accountToDraft));
            } catch {
              /* ignore */
            }
          }
        }
        if (!freshStart && initial >= 2) {
          const hasStoredSubs = Boolean(
            (readJsonSession<DraftSub[]>(SUBS_STORAGE_KEY) || []).length
          );
          if (!hasStoredSubs) {
            try {
              const [cad, krw] = await Promise.all([
                fetchSubscriptions({
                  currency: "CAD",
                  accountType: "personal",
                }).catch(() => [] as Subscription[]),
                fetchSubscriptions({
                  currency: "KRW",
                  accountType: "personal",
                }).catch(() => [] as Subscription[]),
              ]);
              const list = [...cad, ...krw];
              if (list.length) setSubs(list.map(subscriptionToDraft));
            } catch {
              /* ignore */
            }
          }
        }
        if (!freshStart && initial >= 3) {
          const hasStoredHoldings = Boolean(
            (readJsonSession<DraftHolding[]>(HOLDINGS_STORAGE_KEY) || []).length
          );
          if (!hasStoredHoldings) {
            try {
              const list = await fetchStockHoldings("personal");
              if (list.length) setHoldings(list.map(holdingToDraft));
            } catch {
              /* ignore */
            }
          }
        }
      } catch (err) {
        console.error(err);
        setError(t("loadError"));
      } finally {
        setLoading(false);
      }
    })();
    // Intentionally run once on mount. Locale switches remount with new `t`
    // and must not re-jump the wizard from server state mid-flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep drafts across locale remounts / Back navigation.
  useEffect(() => {
    if (loading) return;
    writeJsonSession(ACCOUNTS_STORAGE_KEY, accounts);
  }, [accounts, loading]);

  useEffect(() => {
    if (loading) return;
    writeJsonSession(SUBS_STORAGE_KEY, subs);
  }, [subs, loading]);

  useEffect(() => {
    if (loading) return;
    writeJsonSession(HOLDINGS_STORAGE_KEY, holdings);
  }, [holdings, loading]);

  const stepNames = [
    t("stepBasics"),
    t("stepAccounts"),
    t("stepBills"),
    t("stepStocks"),
    t("stepPartner"),
  ];
  const progressLabel = useMemo(
    () => t("stepOf", { current: step + 1, total: 5 }),
    [step, t]
  );

  const defaultPaymentAccountId = useMemo(
    () => preferredPaymentAccountId(paymentAccounts),
    [paymentAccounts]
  );

  const expenseCategoryOptions = useMemo(() => {
    if (!presets) return [];
    return categoriesForType(presets, "expense").filter(
      (c) => c !== TRANSFER_CATEGORY
    );
  }, [presets]);

  async function refreshPaymentAccounts() {
    try {
      const list = await fetchAccounts({ accountType: "personal" });
      const payable = list.filter((a) => a.kind !== "investment");
      setPaymentAccounts(payable);
      setSubs((prev) =>
        prev.map((s) => {
          if (s.account_id && payable.some((a) => a.id === s.account_id)) {
            const acc = payable.find((a) => a.id === s.account_id);
            // Keep account; align draft currency to the selected payment account.
            if (acc && acc.currency !== s.currency) {
              return { ...s, currency: acc.currency as Currency };
            }
            return s;
          }
          const preferred = preferredPaymentAccountId(payable, s.currency);
          return preferred ? { ...s, account_id: preferred } : s;
        })
      );
    } catch {
      setPaymentAccounts([]);
    }
  }

  async function refreshInvestmentAccounts() {
    try {
      const list = await fetchAccounts({ accountType: "personal" });
      setInvestmentAccounts(list.filter((a) => a.kind === "investment"));
    } catch {
      setInvestmentAccounts([]);
    }
  }

  async function goStep(next: Step) {
    setStep(next);
    writeStoredStep(next);
    if (next === 2) {
      await refreshPaymentAccounts();
    }
    if (next === 3) {
      await refreshInvestmentAccounts();
    }
    try {
      await saveOnboardingStep(next);
    } catch {
      // Non-blocking; local step still advances.
    }
  }

  async function hydrateAccountsFromServer() {
    try {
      const list = await fetchAccounts({ accountType: "personal" });
      if (!list.length) return;
      setAccounts(list.map(accountToDraft));
    } catch {
      /* keep current drafts */
    }
  }

  async function hydrateSubsFromServer() {
    try {
      const [cad, krw] = await Promise.all([
        fetchSubscriptions({
          currency: "CAD",
          accountType: "personal",
        }).catch(() => [] as Subscription[]),
        fetchSubscriptions({
          currency: "KRW",
          accountType: "personal",
        }).catch(() => [] as Subscription[]),
      ]);
      const list = [...cad, ...krw];
      if (!list.length) return;
      setSubs(list.map(subscriptionToDraft));
    } catch {
      /* keep current drafts */
    }
  }

  async function hydrateHoldingsFromServer() {
    try {
      const list = await fetchStockHoldings("personal");
      if (!list.length) return;
      setHoldings(list.map(holdingToDraft));
    } catch {
      /* keep current drafts */
    }
  }

  /** Restore drafts if React state was wiped (e.g. locale remount). */
  async function ensureDraftsForStep(target: Step) {
    if (target === 1) {
      if (accounts.length > 0) return;
      const stored =
        readJsonSession<DraftAccount[]>(ACCOUNTS_STORAGE_KEY) || [];
      if (stored.length) {
        setAccounts(stored);
        return;
      }
      await hydrateAccountsFromServer();
      return;
    }
    if (target === 2) {
      if (subs.length > 0) return;
      const stored = readJsonSession<DraftSub[]>(SUBS_STORAGE_KEY) || [];
      if (stored.length) {
        setSubs(stored);
        return;
      }
      await hydrateSubsFromServer();
      return;
    }
    if (target === 3) {
      if (holdings.length > 0) return;
      const stored =
        readJsonSession<DraftHolding[]>(HOLDINGS_STORAGE_KEY) || [];
      if (stored.length) {
        setHoldings(stored);
        return;
      }
      await hydrateHoldingsFromServer();
    }
  }

  async function goBack() {
    if (step <= 0 || saving) return;
    setError(null);
    const prev = (step - 1) as Step;
    await ensureDraftsForStep(prev);
    await goStep(prev);
  }

  async function handleFinishBasics(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLocales.length) {
      setError(t("languageRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await saveOnboardingBasics({
        preferred_locales: selectedLocales,
        ledger_start_date: startDate,
        enabled_countries: selectedCountries,
        default_country: selectedDefaultCountry,
      });
      setSettings(updated);
      writeStoredLocales(selectedLocales);
      writeJsonSession(COUNTRIES_STORAGE_KEY, selectedCountries);
      writeJsonSession(DEFAULT_COUNTRY_STORAGE_KEY, selectedDefaultCountry);
      setAssetCountry(selectedDefaultCountry);
      setSubsCountry(selectedDefaultCountry);
      setBrokerCountry(selectedDefaultCountry);
      await ensureDraftsForStep(1);
      await goStep(1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function saveAssetsAndContinue(skip: boolean) {
    setSaving(true);
    setError(null);
    try {
      if (!skip) {
        for (const a of accounts) {
          const balance = parseAmountInput(a.opening_balance || "0");
          const openingBalance = Number.isFinite(balance) ? balance : 0;
          const institution =
            a.kind === "cash" ? null : a.institution || null;
          const lastFour =
            a.kind === "credit_card"
              ? normalizeLastFour(a.last_four)
              : null;
          const accountNumber =
            a.kind === "cash" || a.kind === "credit_card"
              ? null
              : maskAccountNumber(a.account_number);
          if (a.serverId) {
            await updateAccount(a.serverId, {
              name: a.name.trim() || a.institution || t("unnamedAccount"),
              opening_balance: openingBalance,
              institution,
              last_four: lastFour,
              account_number: accountNumber,
              default_roles: draftDefaultRoles(a),
            });
          } else {
            const roles = draftDefaultRoles(a);
            await createAccount({
              name: a.name.trim() || a.institution || t("unnamedAccount"),
              kind: a.kind,
              currency: a.currency,
              account_type: "personal",
              country: a.country,
              opening_balance: openingBalance,
              institution,
              last_four: lastFour,
              account_number: accountNumber,
              // Unchecked: the server still fills any empty default slot.
              default_roles: roles.length ? roles : undefined,
            });
          }
        }
        await hydrateAccountsFromServer();
      }
      await goStep(2);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function saveSubsAndContinue(skip: boolean) {
    setSaving(true);
    setError(null);
    try {
      if (!skip && subs.length > 0) {
        const existing = await fetchAccounts({ accountType: "personal" });
        const payable = existing.filter((a) => a.kind !== "investment");
        let fallbackId = preferredPaymentAccountId(payable);
        if (!fallbackId) {
          const cash = await createAccount({
            name: t("defaultCashAccount"),
            kind: "cash",
            currency: subs[0]?.currency || "CAD",
            account_type: "personal",
            opening_balance: 0,
            default_roles: ["bank"],
          });
          fallbackId = cash.id;
        }

        for (const s of subs) {
          if (!s.name.trim()) continue;
          const regular = parseAmountInput(s.regular_amount || s.amount || "0");
          const promo = parseAmountInput(s.promo_amount || "0");
          const cycle: BillingCycle =
            s.sub_kind === "installment"
              ? "installment"
              : s.cycle === "yearly"
                ? "yearly"
                : "monthly";
          const baseStart = s.start_date || startDate;
          const startKey = billingStartDate(baseStart, s.billing_day, startDate);
          const isFixed = s.sub_kind === "fixed";
          const category = isFixed
            ? s.category || DEFAULT_FIXED_CATEGORY
            : s.category || DEFAULT_SUB_CATEGORY;
          const subCategory = isFixed
            ? s.sub_category || DEFAULT_FIXED_UTILITIES_SUB_CATEGORY
            : s.sub_category || DEFAULT_SUB_SUB_CATEGORY;
          const merchant =
            (isFixed ? s.merchant : "")?.trim() || s.name.trim();
          const installments = Number(s.total_installments);
          const accountId =
            (s.account_id &&
              payable.some((a) => a.id === s.account_id) &&
              s.account_id) ||
            preferredPaymentAccountId(payable, s.currency) ||
            fallbackId;
          const account = payable.find((a) => a.id === accountId);
          // Account currency is source of truth; avoids CAD card + KRW draft mismatch.
          const currency = (account?.currency as Currency) || s.currency;
          const hasPromo =
            s.promo_enabled && Number.isFinite(promo) && promo >= 0;
          const promoEndKey =
            hasPromo && s.promo_end_date ? s.promo_end_date.slice(0, 10) : "";
          const endKey = s.end_date ? s.end_date.slice(0, 10) : "";
          const currentRound =
            cycle === "installment"
              ? installmentCurrentRound(startKey, s.total_installments || "12")
              : null;
          const completed =
            currentRound != null ? Math.max(0, currentRound - 1) : 0;

          const subPayload = {
            name: s.name.trim(),
            amount: Number.isFinite(regular) && regular > 0 ? regular : promo,
            currency,
            cycle,
            start_date: toIsoDateTime(startKey),
            end_date: endKey ? toIsoDateTime(endKey) : null,
            installment_start_date:
              cycle === "installment" ? toIsoDateTime(startKey) : null,
            account_id: accountId,
            category,
            sub_category: subCategory,
            account_type: "personal" as const,
            merchant,
            is_fixed_bill: isFixed,
            promo_amount: hasPromo ? promo : null,
            promo_end_date: promoEndKey ? toIsoDateTime(promoEndKey) : null,
            promo_reminder_enabled: false,
            end_reminder_enabled: false,
            total_installments:
              cycle === "installment" &&
              Number.isFinite(installments) &&
              installments > 0
                ? installments
                : cycle === "installment"
                  ? 12
                  : null,
            completed_installments:
              cycle === "installment" ? completed : undefined,
          };

          if (s.serverId) {
            await updateSubscription(s.serverId, subPayload);
          } else {
            await createSubscription(subPayload);
          }
        }
        await hydrateSubsFromServer();
      }
      await goStep(3);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function saveStocksAndContinue(skip: boolean) {
    setSaving(true);
    setError(null);
    try {
      if (!skip) {
        for (const h of holdings) {
          const shares = parseAmountInput(h.shares || "0");
          const avg = parseAmountInput(h.avg_price || "0");
          if (
            !h.account_id ||
            !h.ticker.trim() ||
            !Number.isFinite(shares) ||
            shares <= 0
          ) {
            continue;
          }
          if (h.serverId) {
            await updateStockHolding(h.serverId, {
              shares,
              avg_price: Number.isFinite(avg) ? avg : 0,
            });
          } else {
            await createStockHolding({
              account_id: h.account_id,
              ticker: h.ticker.trim().toUpperCase(),
              name: h.name.trim() || h.ticker.trim().toUpperCase(),
              shares,
              avg_price: Number.isFinite(avg) ? avg : 0,
              currency: h.currency,
            });
          }
        }
        await hydrateHoldingsFromServer();
      }
      await goStep(4);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function finishOnboarding() {
    setSaving(true);
    setError(null);
    try {
      await completeOnboarding(true);
      clearAllOnboardingStorage();
      router.replace("/");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  function applyScreenshotResult(result: OnboardingParseResult) {
    if (result.step === "assets") {
      const parsed = result.data.accounts || [];
      setAccounts((prev) => [
        ...parsed.map((a, index) => {
          const kind = (
            ["checking", "savings", "credit_card", "cash", "investment"].includes(
              String(a.kind)
            )
              ? a.kind
              : "checking"
          ) as FinancialAccountKind;
          const currency = (
            ["CAD", "KRW", "USD"].includes(String(a.currency).toUpperCase())
              ? String(a.currency).toUpperCase()
              : "CAD"
          ) as Currency;
          // Keep results on the active country tab; currency alone is not country.
          return {
            key: newKey(),
            name: a.name || "",
            kind,
            currency,
            country: assetCountry,
            opening_balance:
              a.opening_balance != null
                ? amountToInput(Number(a.opening_balance) || 0, currency)
                : "",
            institution: a.institution || "",
            last_four: normalizeLastFour(a.last_four) || "",
            account_number: maskAccountNumber(a.account_number) || "",
            is_default_expense:
              prev.length === 0 &&
              index === 0 &&
              kind !== "credit_card" &&
              kind !== "investment",
            is_default_credit:
              prev.length === 0 && index === 0 && kind === "credit_card",
            is_default_investment:
              prev.length === 0 && index === 0 && kind === "investment",
          };
        }),
        ...prev,
      ]);
      return;
    }

    if (result.step === "subscriptions") {
      const parsed = result.data.subscriptions || [];
      setSubs((prev) => [
        ...parsed.map((s) => {
          const currency = (
            ["CAD", "KRW", "USD"].includes(String(s.currency).toUpperCase())
              ? String(s.currency).toUpperCase()
              : currencyForCountry(subsCountry)
          ) as Currency;
          const kindRaw = String(s.kind || "").toLowerCase();
          const sub_kind: DraftSub["sub_kind"] =
            kindRaw === "installment" || kindRaw === "fixed"
              ? kindRaw
              : String(s.cycle || "").toLowerCase() === "installment"
                ? "installment"
                : "subscription";
          const cycle: DraftSub["cycle"] =
            String(s.cycle || "").toLowerCase() === "yearly"
              ? "yearly"
              : "monthly";
          const startIso = normalizeIsoDate(s.start_date) || startDate;
          const dayNum = Number(s.billing_day);
          const billing_day =
            Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 28
              ? String(Math.floor(dayNum))
              : startIso
                ? String(Number(startIso.slice(8, 10)) || 1)
                : "1";
          const hasPromo =
            s.promo_amount != null && Number(s.promo_amount) > 0;
          const regular =
            s.regular_amount != null
              ? Number(s.regular_amount)
              : hasPromo && s.amount != null
                ? Number(s.amount)
                : s.amount != null
                  ? Number(s.amount)
                  : 0;
          const charged = hasPromo
            ? Number(s.promo_amount)
            : s.amount != null
              ? Number(s.amount)
              : regular;
          const fixedMatch = FIXED_BILL_OPTIONS.find(
            (o) => s.sub_category && o.sub_category === s.sub_category
          );
          const category =
            s.category ||
            fixedMatch?.category ||
            (sub_kind === "fixed"
              ? DEFAULT_FIXED_CATEGORY
              : DEFAULT_SUB_CATEGORY);
          const sub_category =
            s.sub_category ||
            fixedMatch?.sub_category ||
            (sub_kind === "fixed"
              ? DEFAULT_FIXED_UTILITIES_SUB_CATEGORY
              : DEFAULT_SUB_SUB_CATEGORY);
          let end_date = normalizeIsoDate(s.end_date);
          const totalNum = Number(s.total_installments);
          let total_installments =
            Number.isFinite(totalNum) && totalNum > 0
              ? String(Math.floor(totalNum))
              : "";
          if (sub_kind === "installment") {
            if (!total_installments && startIso && end_date) {
              total_installments = installmentTotalFromDates(
                startIso,
                end_date
              );
            }
            if (!end_date && startIso && total_installments) {
              end_date = installmentEndFromTotal(startIso, total_installments);
            }
          }
          return {
            ...emptyDraftSub(
              startIso,
              currency,
              preferredPaymentAccountId(paymentAccounts, currency) ||
                defaultPaymentAccountId
            ),
            name: s.name || "",
            amount:
              Number.isFinite(charged) && charged > 0
                ? amountToInput(charged, currency)
                : "",
            regular_amount:
              Number.isFinite(regular) && regular > 0
                ? amountToInput(regular, currency)
                : "",
            billing_day,
            sub_kind,
            cycle: sub_kind === "installment" ? "monthly" : cycle,
            end_date,
            total_installments,
            promo_enabled: hasPromo,
            promo_amount:
              hasPromo && Number.isFinite(Number(s.promo_amount))
                ? amountToInput(Number(s.promo_amount), currency)
                : "",
            promo_end_date: normalizeIsoDate(s.promo_end_date),
            category,
            sub_category,
            merchant: s.name || "",
          };
        }),
        ...prev,
      ]);
      return;
    }

    const brokerage = result.data.brokerage;
    if (!brokerage) return;
    const scopedBrokers = investmentAccounts.filter((a) =>
      matchesBrokerCountry(a, brokerCountry)
    );
    const pool = scopedBrokers.length ? scopedBrokers : investmentAccounts;
    const defaultAccountId = defaultBrokerId(pool) || pool[0]?.id || "";
    let matchedId = defaultAccountId;
    if (brokerage.name && pool.length) {
      const needle = brokerage.name.toLowerCase();
      const hit = pool.find(
        (a) =>
          a.name.toLowerCase().includes(needle) ||
          (a.institution || "").toLowerCase().includes(needle) ||
          needle.includes(a.name.toLowerCase())
      );
      if (hit) matchedId = hit.id;
    }
    const holdingsParsed = brokerage.holdings || [];
    if (holdingsParsed.length) {
      setHoldings((prev) => [
        ...holdingsParsed.map((h) => {
          const currency = (
            ["CAD", "KRW", "USD"].includes(
              String(h.currency || "").toUpperCase()
            )
              ? String(h.currency).toUpperCase()
              : pool.find((a) => a.id === matchedId)?.currency ||
                currencyForCountry(brokerCountry)
          ) as Currency;
          return {
            key: newKey(),
            ticker: h.ticker || "",
            name: h.name || "",
            shares: h.shares != null ? String(h.shares) : "",
            avg_price: h.avg_price != null ? String(h.avg_price) : "",
            currency,
            account_id: matchedId,
          };
        }),
        ...prev,
      ]);
    }
  }


  if (loading) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-gray-50 dark:bg-black">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-gray-50 dark:bg-black px-4 py-8">
      <div className="mx-auto w-full max-w-lg space-y-6">
        <header className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {progressLabel} · {stepNames[step]}
            </p>
            {step > 0 && (
              <span className="shrink-0 rounded-full border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-2.5 py-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 whitespace-nowrap">
                {t("optionalBadge")}
              </span>
            )}
          </div>
          <div
            className="flex gap-1.5 pb-1"
            role="progressbar"
            aria-valuenow={step + 1}
            aria-valuemin={1}
            aria-valuemax={5}
            aria-label={stepNames[step]}
          >
            {stepNames.map((name, i) => (
              <span
                key={name}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i <= step ? "bg-blue-500" : "bg-gray-200 dark:bg-gray-700"
                }`}
              />
            ))}
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
            {t("title")}
          </h1>
          <p className="text-base text-gray-700 dark:text-gray-300">
            {t("subtitle")}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("optionalSteps")}
          </p>
        </header>

        {error && (
          <div
            className="rounded-card border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-400"
            role="alert"
          >
            {error}
          </div>
        )}

        {step === 0 && (
          <StepBasics
            locale={locale}
            saving={saving}
            settings={settings}
            selectedLocales={selectedLocales}
            onSelectedLocalesChange={(next) => {
              setSelectedLocales(next);
              writeStoredLocales(next);
            }}
            selectedCountries={selectedCountries}
            selectedDefaultCountry={selectedDefaultCountry}
            onToggleCountry={toggleOnboardingCountry}
            onDefaultCountryChange={changeOnboardingDefaultCountry}
            startDate={startDate}
            onStartDateChange={setStartDate}
            sharedStartDate={sharedStartDate}
            onSubmit={handleFinishBasics}
          />
        )}

        {step === 1 && (
          <StepAccounts
            saving={saving}
            enabledCountries={enabledCountries}
            assetCountry={assetCountry}
            onAssetCountryChange={setAssetCountry}
            accounts={accounts}
            onAccountsChange={setAccounts}
            customInstitutions={customInstitutions}
            onCustomInstitutionsChange={setCustomInstitutions}
            onParsedScreenshot={applyScreenshotResult}
            onBack={() => void goBack()}
            onContinue={(skip) => void saveAssetsAndContinue(skip)}
          />
        )}

        {step === 2 && (
          <StepBills
            locale={locale}
            saving={saving}
            startDate={startDate}
            enabledCountries={enabledCountries}
            subsCountry={subsCountry}
            onSubsCountryChange={setSubsCountry}
            subs={subs}
            onSubsChange={setSubs}
            paymentAccounts={paymentAccounts}
            onRefreshPaymentAccounts={refreshPaymentAccounts}
            presets={presets}
            onPresetsChange={setPresets}
            expenseCategoryOptions={expenseCategoryOptions}
            chips={chips}
            krChips={krChips}
            onParsedScreenshot={applyScreenshotResult}
            onBack={() => void goBack()}
            onContinue={(skip) => void saveSubsAndContinue(skip)}
          />
        )}

        {step === 3 && (
          <StepStocks
            saving={saving}
            enabledCountries={enabledCountries}
            brokerCountry={brokerCountry}
            onBrokerCountryChange={setBrokerCountry}
            investmentAccounts={investmentAccounts}
            onRefreshInvestmentAccounts={refreshInvestmentAccounts}
            holdings={holdings}
            onHoldingsChange={setHoldings}
            onParsedScreenshot={applyScreenshotResult}
            onBack={() => void goBack()}
            onContinue={(skip) => void saveStocksAndContinue(skip)}
          />
        )}

        {step === 4 && (
          <StepPartner
            locale={locale}
            saving={saving}
            sharedStartDate={sharedStartDate}
            onBack={() => void goBack()}
            onFinish={() => void finishOnboarding()}
          />
        )}
      </div>
    </main>
  );
}
