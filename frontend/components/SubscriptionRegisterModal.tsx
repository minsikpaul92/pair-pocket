"use client";

import { ArrowLeft, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import AccountButtonPicker from "@/components/AccountButtonPicker";
import AccountRegisterModal from "@/components/AccountRegisterModal";
import AccountSelect, { ACCOUNT_NONE } from "@/components/AccountSelect";
import CategoryButtonFlow from "@/components/CategoryButtonFlow";
import CategorySelect from "@/components/CategorySelect";
import DayPicker from "@/components/DayPicker";
import OnboardingScreenshotScan from "@/components/OnboardingScreenshotScan";
import SubCategorySelect from "@/components/SubCategorySelect";
import { hasCachedCategoryPickerMode, useCategoryPickerMode } from "@/lib/category-picker-mode";
import {
  AccountType,
  BillingCycle,
  CategoryPresets,
  Currency,
  FinancialAccount,
  NewSubscription,
  OnboardingParseResult,
  Subscription,
  SubscriptionHistory,
  TRANSFER_CATEGORY,
  TRANSFER_SUB_CARD_REPAYMENT,
  TRANSFER_SUB_INVESTMENT_FUNDING,
  addCustomCategory,
  addCustomSubCategory,
  addMonthsToDateKey,
  categoriesForType,
  createSubscription,
  resolveDefaultAccountId,
  deleteSubscription,
  fetchAccounts,
  fetchSubscriptionHistory,
  fetchUserSettings,
  formatAmount,
  formatAmountInput,
  monthsBetweenDates,
  parseAmountInput,
  subCategoriesFor,
  updateSubscription,
  SubscriptionBackValues,
  SubscriptionDraft,
  sameDayNextMonth,
} from "@/lib/api";
import { dayKey, parseDate } from "@/lib/date";
import { useAccountDefaults } from "@/lib/useAccountDefaults";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { translateError } from "@/lib/errors";
import { signal } from "@/lib/tour/signals";
import {
  formatSubscriptionDate,
  translateBillingCycle,
} from "@/lib/subscription-i18n";

interface Props {
  currency: Currency;
  accountType?: AccountType;
  hasPartner?: boolean;
  presets: CategoryPresets;
  editing?: Subscription | null;
  initialParse?: OnboardingParseResult | null;
  /** An entry that was just saved and repeats; fills the form and starts from its next period. */
  draft?: SubscriptionDraft | null;
  userEmail?: string | null;
  onClose: () => void;
  /** Provided when opened from Expense entry handoff; returns current form values to restore Expense entry. */
  onBack?: (values: SubscriptionBackValues) => void;
  onSaved: () => void;
  onPresetsChange: (presets: CategoryPresets) => void;
}

const CYCLES: BillingCycle[] = ["monthly", "yearly", "weekly", "biweekly", "installment"];
const DEFAULT_SUB_CATEGORY = "문화/취미";
const DEFAULT_SUB_SUBCATEGORY = "정기 구독";
const DEFAULT_FIXED_CATEGORY = "주거/통신";
const DEFAULT_FIXED_SUBCATEGORY = "관리비/공과금";

function dateInputFromIso(iso: string | null | undefined): string {
  if (!iso) return "";
  return dayKey(new Date(iso));
}

export default function SubscriptionRegisterModal({
  currency,
  accountType: initialAccountType = "personal",
  hasPartner = false,
  presets,
  editing = null,
  initialParse = null,
  draft = null,
  userEmail = null,
  onClose,
  onBack,
  onSaved,
  onPresetsChange,
}: Props) {
  const t = useTranslations("subscriptions");
  const tCommon = useTranslations("common");
  const tTx = useTranslations("transaction");
  const tErrors = useTranslations("errors");
  const tAccountType = useTranslations("accountType");
  const titleId = useId();
  const locale = useLocale();

  const isEditing = Boolean(editing);
  // Editing may move the item between the personal and shared ledgers.
  const [accountType, setAccountType] = useState<AccountType>(
    editing?.account_type ?? initialAccountType
  );
  const scopeChanged = isEditing && accountType !== editing?.account_type;

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [subType, setSubType] = useState<"subscription" | "installment" | "fixed">("subscription");
  const [recurrenceRule, setRecurrenceRule] = useState<"monthly" | "yearly" | "every_x_days">("monthly");
  const [intervalDays, setIntervalDays] = useState<string>("7");
  const [dayOfMonth, setDayOfMonth] = useState<number>(new Date().getDate());
  const [startDate, setStartDate] = useState(dayKey(new Date()));
  const [nextDueDate, setNextDueDate] = useState(dayKey(new Date()));
  const [installmentStartDate, setInstallmentStartDate] = useState("");
  const [showEndDate, setShowEndDate] = useState(false);
  const [endDate, setEndDate] = useState("");
  const [totalInstallments, setTotalInstallments] = useState("12");
  const [completedInstallments, setCompletedInstallments] = useState("");
  const [showPromo, setShowPromo] = useState(false);
  const [promoAmount, setPromoAmount] = useState("");
  const [promoEndDate, setPromoEndDate] = useState("");
  const [promoReminderEnabled, setPromoReminderEnabled] = useState(false);
  const [endReminderEnabled, setEndReminderEnabled] = useState(false);
  const [isFixedBill, setIsFixedBill] = useState(false);
  const [history, setHistory] = useState<SubscriptionHistory | null>(null);
  const [category, setCategory] = useState(DEFAULT_SUB_CATEGORY);
  const [subCategory, setSubCategory] = useState(DEFAULT_SUB_SUBCATEGORY);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [accountId, setAccountId] = useState(ACCOUNT_NONE);
  const [counterAccountId, setCounterAccountId] = useState(ACCOUNT_NONE);
  const [merchant, setMerchant] = useState("");
  const [showAccountRegister, setShowAccountRegister] = useState(false);
  const [accountRegisterTarget, setAccountRegisterTarget] = useState<
    "primary" | "counter"
  >("primary");
  const categoryPickerMode = useCategoryPickerMode();
  const useButtonPickers = categoryPickerMode === "buttons";
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [aiHint, setAiHint] = useState<string | null>(null);

  const isTransfer = category === TRANSFER_CATEGORY;

  const transferFromAccounts = useMemo(() => {
    return accounts.filter((a) => !a.is_liability);
  }, [accounts]);

  const transferToAccounts = useMemo(() => {
    if (subCategory === TRANSFER_SUB_CARD_REPAYMENT) {
      return accounts.filter((a) => a.is_liability);
    }
    if (subCategory === TRANSFER_SUB_INVESTMENT_FUNDING) {
      return accounts.filter((a) => a.kind === "investment");
    }
    return accounts.filter((a) => !a.is_liability);
  }, [accounts, subCategory]);

  const categoryOptions = useMemo(
    () => categoriesForType(presets, "expense"),
    [presets]
  );
  const subCategoryOptions = useMemo(
    () => (category ? subCategoriesFor(presets, "expense", category) : []),
    [presets, category]
  );

  const computedInstallmentEnd = useMemo(() => {
    if (subType !== "installment" && cycle !== "installment") return null;
    const total = Number(totalInstallments);
    if (!total || total < 1) return null;
    const base = installmentStartDate || startDate;
    return addMonthsToDateKey(base, total - 1);
  }, [subType, cycle, totalInstallments, installmentStartDate, startDate]);

  const autoCompletedInstallments = useMemo(() => {
    if (subType !== "installment" && cycle !== "installment") return 0;
    const instStart = installmentStartDate || startDate;
    if (!instStart || startDate <= instStart) return 0;
    return monthsBetweenDates(new Date(instStart), new Date(startDate));
  }, [subType, cycle, installmentStartDate, startDate]);

  const updateMonthlyNextDueDate = useCallback((day: number, startStr: string) => {
    const start = parseDate(startStr);
    const y = start.getFullYear();
    const m = start.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const targetD = Math.min(day, lastDay);
    let candidate = new Date(y, m, targetD);
    if (candidate < start) {
      const nextLastDay = new Date(y, m + 2, 0).getDate();
      candidate = new Date(y, m + 1, Math.min(day, nextLastDay));
    }
    setNextDueDate(dayKey(candidate));
  }, []);

  useEscapeKey(onClose);

  useEffect(() => {
    if (!editing) return;
    setName(editing.name);
    setAmount(formatAmountInput(String(editing.amount), editing.currency));
    setCycle(editing.cycle);
    setIsFixedBill(Boolean(editing.is_fixed_bill));

    if (editing.is_fixed_bill) {
      setSubType("fixed");
    } else if (editing.cycle === "installment") {
      setSubType("installment");
    } else {
      setSubType("subscription");
    }

    if (editing.cycle === "every_x_days") {
      setRecurrenceRule("every_x_days");
      if (editing.interval_days) setIntervalDays(String(editing.interval_days));
    } else if (editing.cycle === "yearly") {
      setRecurrenceRule("yearly");
    } else {
      setRecurrenceRule("monthly");
    }

    const startIso = dateInputFromIso(editing.start_date);
    const nextIso = dateInputFromIso(editing.next_due_date) || startIso;
    setStartDate(startIso);
    setNextDueDate(nextIso);
    if (nextIso) {
      const parsedNext = parseDate(nextIso);
      setDayOfMonth(parsedNext.getDate());
    }
    setInstallmentStartDate(dateInputFromIso(editing.installment_start_date));
    setShowEndDate(Boolean(editing.end_date) && editing.cycle !== "installment");
    setEndDate(dateInputFromIso(editing.end_date));
    setTotalInstallments(
      editing.total_installments != null
        ? String(editing.total_installments)
        : "12"
    );
    setCompletedInstallments(String(editing.completed_installments));
    const hasPromo = editing.promo_amount != null;
    setShowPromo(hasPromo);
    setPromoAmount(
      hasPromo
        ? formatAmountInput(String(editing.promo_amount), editing.currency)
        : ""
    );
    setPromoEndDate(dateInputFromIso(editing.promo_end_date));
    setPromoReminderEnabled(
      Boolean(editing.promo_end_date) && editing.promo_reminder_enabled
    );
    setEndReminderEnabled(editing.end_reminder_enabled);
    setCategory(editing.category);
    setSubCategory(editing.sub_category);
    setMerchant(editing.merchant || editing.name);
    setAccountId(editing.account_id);
    setCounterAccountId(editing.counter_account_id || ACCOUNT_NONE);
  }, [editing]);

  useEffect(() => {
    if (!editing) {
      setHistory(null);
      return;
    }
    fetchSubscriptionHistory(editing.id)
      .then(setHistory)
      .catch(() => setHistory(null));
  }, [editing]);

  const { defaults: accountDefaults } = useAccountDefaults(accountType);
  // Defaults load asynchronously; keep an account the user already chose.
  const accountContextKey = `${currency}|${accountType}`;
  const manualAccountPickRef = useRef<string | null>(null);
  const pickAccount = useCallback(
    (id: string) => {
      manualAccountPickRef.current = accountContextKey;
      setAccountId(id);
    },
    [accountContextKey]
  );

  function switchScope(next: AccountType) {
    if (next === accountType) return;
    setAccountType(next);
    // Payment accounts belong to one ledger, so the old pick no longer applies.
    manualAccountPickRef.current = null;
    setAccountId(ACCOUNT_NONE);
    setCounterAccountId(ACCOUNT_NONE);
    setAccounts([]);
  }

  useEffect(() => {
    fetchAccounts({ currency, accountType })
      .then(setAccounts)
      .catch(() => setAccounts([]));
  }, [currency, accountType]);

  // Subscriptions: subscription slot → default card → default bank account.
  useEffect(() => {
    if ((editing && !scopeChanged) || manualAccountPickRef.current === accountContextKey) return;
    setAccountId(
      resolveDefaultAccountId(accountDefaults, currency, "subscription", accounts) ||
        ACCOUNT_NONE
    );
  }, [accountDefaults, accounts, currency, editing, scopeChanged, accountContextKey]);

  useEffect(() => {
    if (editing && hasCachedCategoryPickerMode()) return;
    fetchUserSettings()
      .then((s) => {
        if (!editing) {
          setHasGeminiKey(Boolean(s.has_effective_gemini_key ?? s.has_gemini_key));
        }
      })
      .catch(() => {
        if (!editing) setHasGeminiKey(false);
      });
  }, [editing]);

  useEffect(() => {
    if (!draft || editing) return;
    const targetType = draft.subType ?? "subscription";
    const isAlreadyLogged = draft.alreadyLogged !== false;

    setName(draft.name);
    setMerchant(draft.name);
    setAmount(
      draft.amount > 0 ? formatAmountInput(String(draft.amount), draft.currency) : ""
    );

    setSubType(targetType);
    if (targetType === "fixed") {
      setIsFixedBill(true);
      setCycle("monthly");
      setRecurrenceRule("monthly");
      setShowEndDate(false);
    } else if (targetType === "installment") {
      setIsFixedBill(false);
      setCycle("installment");
      setInstallmentStartDate(draft.date);
      setShowEndDate(false);
    } else {
      setIsFixedBill(false);
      setCycle("monthly");
      setRecurrenceRule("monthly");
    }

    if (draft.category) {
      setCategory(draft.category);
      if (draft.subCategory) {
        setSubCategory(draft.subCategory);
      } else {
        const validSubs = subCategoriesFor(presets, "expense", draft.category);
        setSubCategory(validSubs[0] ?? "");
      }
    } else if (targetType === "fixed") {
      setCategory(DEFAULT_FIXED_CATEGORY);
      setSubCategory(DEFAULT_FIXED_SUBCATEGORY);
    } else {
      setCategory(DEFAULT_SUB_CATEGORY);
      setSubCategory(DEFAULT_SUB_SUBCATEGORY);
    }

    setStartDate(draft.date);
    setNextDueDate(isAlreadyLogged ? sameDayNextMonth(draft.date) : draft.date);
    setDayOfMonth(parseDate(draft.date).getDate());
    if (draft.accountId) {
      manualAccountPickRef.current = accountContextKey;
      setAccountId(draft.accountId);
    }
    setAiHint(isAlreadyLogged ? t("draftHint") : t("draftSwitchHint"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, editing]);

  useEffect(() => {
    if (initialParse && !editing) {
      applyAiParse(initialParse);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialParse, editing]);

  function applyAiParse(result: OnboardingParseResult) {
    const list = result.data.subscriptions || [];
    const first = list[0];
    if (!first) {
      setAiHint(t("aiEmpty"));
      return;
    }
    if (first.name) {
      setName(first.name);
      setMerchant(first.name);
    }

    const kindRaw = String(first.kind || "").toLowerCase();
    const cycleRaw = String(first.cycle || "").toLowerCase();
    const isInst = kindRaw === "installment" || cycleRaw === "installment";
    const isFixed = !isInst && kindRaw === "fixed";

    let nextRecurrence: "monthly" | "yearly" | "every_x_days" = "monthly";
    if (isInst) {
      setSubType("installment");
      setIsFixedBill(false);
      setCycle("installment");
      setShowEndDate(false);
      const totalNum = Number(first.total_installments);
      if (Number.isFinite(totalNum) && totalNum > 0) {
        setTotalInstallments(String(Math.floor(totalNum)));
      }
    } else {
      setSubType(isFixed ? "fixed" : "subscription");
      setIsFixedBill(isFixed);
      if (cycleRaw === "yearly" || cycleRaw === "annual") {
        nextRecurrence = "yearly";
      } else if (cycleRaw === "weekly") {
        nextRecurrence = "every_x_days";
        setIntervalDays("7");
      } else if (cycleRaw === "biweekly") {
        nextRecurrence = "every_x_days";
        setIntervalDays("14");
      } else {
        nextRecurrence = "monthly";
      }
      setRecurrenceRule(nextRecurrence);
      setCycle(nextRecurrence);
    }

    const isoDateRe = /^\d{4}-\d{2}-\d{2}/;
    const parsedStart =
      typeof first.start_date === "string" && isoDateRe.test(first.start_date)
        ? first.start_date.slice(0, 10)
        : null;
    const effectiveStart = parsedStart || startDate;
    if (parsedStart) {
      setStartDate(parsedStart);
      if (isInst) setInstallmentStartDate(parsedStart);
    }

    const parsedEnd =
      typeof first.end_date === "string" && isoDateRe.test(first.end_date)
        ? first.end_date.slice(0, 10)
        : null;
    if (!isInst && parsedEnd) {
      setShowEndDate(true);
      setEndDate(parsedEnd);
    }

    const billingDayNum = Number(first.billing_day);
    const hasBillingDay =
      first.billing_day != null &&
      Number.isFinite(billingDayNum) &&
      billingDayNum >= 1 &&
      billingDayNum <= 31;
    if (!isInst && nextRecurrence === "monthly") {
      const targetDay = hasBillingDay
        ? Math.floor(billingDayNum)
        : parseDate(effectiveStart).getDate();
      setDayOfMonth(targetDay);
      updateMonthlyNextDueDate(targetDay, effectiveStart);
    } else if (!isInst && nextRecurrence === "yearly" && parsedStart) {
      const dObj = parseDate(parsedStart);
      const nextYear = new Date(
        dObj.getFullYear() + 1,
        dObj.getMonth(),
        dObj.getDate()
      );
      setNextDueDate(dayKey(nextYear));
    } else if (parsedStart) {
      setNextDueDate(parsedStart);
    }

    const hasPromo = first.promo_amount != null && Number(first.promo_amount) > 0;
    const regularAmt = first.regular_amount ?? first.amount;
    if (regularAmt != null) {
      setAmount(formatAmountInput(String(regularAmt), currency));
    }
    if (hasPromo) {
      setShowPromo(true);
      setPromoAmount(formatAmountInput(String(first.promo_amount), currency));
      const parsedPromoEnd =
        typeof first.promo_end_date === "string" &&
        isoDateRe.test(first.promo_end_date)
          ? first.promo_end_date.slice(0, 10)
          : "";
      setPromoEndDate(parsedPromoEnd);
    } else {
      setShowPromo(false);
      setPromoAmount("");
      setPromoEndDate("");
      setPromoReminderEnabled(false);
    }

    if (first.category && categoryOptions.includes(first.category)) {
      setCategory(first.category);
      const validSubs = subCategoriesFor(presets, "expense", first.category);
      if (first.sub_category && validSubs.includes(first.sub_category)) {
        setSubCategory(first.sub_category);
      } else if (validSubs.length > 0) {
        setSubCategory(validSubs[0]);
      }
    }

    setAiHint(
      list.length > 1 ? t("aiFilledMany", { count: list.length }) : t("aiFilled")
    );
  }

  async function handleAddCategory(catName: string) {
    const updated = await addCustomCategory("expense", catName);
    onPresetsChange(updated);
  }

  async function handleAddSubCategory(subName: string) {
    const updated = await addCustomSubCategory("expense", category, subName);
    onPresetsChange(updated);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numericAmount = parseAmountInput(amount);
    if (!name.trim()) {
      setError(tErrors("nameRequired"));
      return;
    }
    if (numericAmount < 0 || !Number.isFinite(numericAmount)) {
      setError(tErrors("invalidAmount"));
      return;
    }
    if (!accountId) {
      setError(tErrors("accountRequired"));
      return;
    }
    if (!category || !subCategory) {
      setError(tErrors("categoriesRequired"));
      return;
    }
    const installments =
      cycle === "installment" ? Number(totalInstallments) : null;
    if (cycle === "installment" && (!installments || installments < 1)) {
      setError(tErrors("totalInstallmentsRequired"));
      return;
    }
    if (cycle === "installment" && !installmentStartDate) {
      setError(tErrors("installmentStartRequired"));
      return;
    }
    if (cycle !== "installment" && showEndDate) {
      if (!endDate) {
        setError(tErrors("endDateRequired"));
        return;
      }
      if (endDate < startDate) {
        setError(tErrors("endDateAfterStart"));
        return;
      }
    }

    let resolvedPromoAmount: number | null = null;
    let resolvedPromoEnd: string | null = null;
    if (showPromo) {
      const promoNumeric = parseAmountInput(promoAmount);
      if (promoNumeric < 0 || !Number.isFinite(promoNumeric)) {
        setError(tErrors("promoAmountInvalid"));
        return;
      }
      if (!promoEndDate) {
        // Optional — leave open-ended so promo stays on until user sets an end.
        resolvedPromoEnd = null;
      } else if (promoEndDate < startDate) {
        setError(tErrors("promoEndAfterStart"));
        return;
      } else {
        resolvedPromoEnd = `${promoEndDate}T00:00:00`;
      }
      if (numericAmount > 0 && promoNumeric >= numericAmount) {
        setError(tErrors("promoAmountLessThanRegular"));
        return;
      }
      resolvedPromoAmount = promoNumeric;
    }

    const trimmedName = name.trim();
    const resolvedCompleted =
      cycle === "installment"
        ? completedInstallments.trim() !== ""
          ? Number(completedInstallments)
          : autoCompletedInstallments
        : 0;

    if (
      cycle === "installment" &&
      installments != null &&
      resolvedCompleted >= installments
    ) {
      setError(tErrors("completedLessThanTotal"));
      return;
    }

    const finalCycle: BillingCycle =
      subType === "installment" ? "installment" : recurrenceRule;
    const finalIntervalDays =
      subType !== "installment" && recurrenceRule === "every_x_days"
        ? Math.max(parseInt(intervalDays, 10) || 7, 1)
        : null;

    const payload: NewSubscription = {
      name: trimmedName,
      amount: numericAmount,
      currency,
      account_type: accountType,
      cycle: finalCycle,
      interval_days: finalIntervalDays,
      start_date: `${startDate}T00:00:00`,
      next_due_date: `${nextDueDate}T00:00:00`,
      end_date:
        subType === "installment"
          ? computedInstallmentEnd
            ? `${computedInstallmentEnd}T00:00:00`
            : null
          : showEndDate && endDate
            ? `${endDate}T00:00:00`
            : null,
      installment_start_date:
        subType === "installment" && installmentStartDate
          ? `${installmentStartDate}T00:00:00`
          : null,
      total_installments: installments,
      completed_installments:
        subType === "installment" ? resolvedCompleted : undefined,
      account_id: accountId,
      counter_account_id: isTransfer ? counterAccountId || null : null,
      category,
      sub_category: subCategory,
      merchant: merchant.trim() || trimmedName,
      promo_amount: resolvedPromoAmount,
      promo_end_date: resolvedPromoEnd,
      promo_reminder_enabled:
        showPromo && resolvedPromoEnd ? promoReminderEnabled : false,
      end_reminder_enabled:
        subType !== "installment" && showEndDate ? endReminderEnabled : false,
      is_fixed_bill: subType === "fixed",
    };

    setSubmitting(true);
    try {
      if (editing) {
        await updateSubscription(editing.id, payload);
      } else {
        await createSubscription(payload);
      }
      signal("subSaved");
      onSaved();
    } catch (err) {
      setError(translateError(err, tErrors, editing ? "updateSubscription" : "saveSubscription"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editing) return;
    if (!window.confirm(t("deleteConfirm", { name: editing.name }))) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteSubscription(editing.id);
      onSaved();
    } catch (err) {
      setError(translateError(err, tErrors, "deleteSubscription"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-100 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full sm:max-w-md bg-white dark:bg-gray-900 rounded-t-sheet sm:rounded-sheet shadow-xl p-5 max-h-[92dvh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              {isEditing ? t("editTitle") : t("registerTitle")}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("registerSubtitle", { currency })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tCommon("close")}
            className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isEditing && history && (
          <div className="mt-4 rounded-xl bg-gray-50 dark:bg-gray-800/60 p-4 space-y-2 text-sm">
            <p className="font-semibold text-gray-800 dark:text-gray-100">
              {isFixedBill
                ? t("historyFixedBill")
                : cycle === "installment"
                  ? t("historyInstallment")
                  : t("history")}
            </p>
            <p className="text-gray-600 dark:text-gray-300">
              {formatSubscriptionDate(history.start_date, locale)}
              {" ~ "}
              {history.end_date
                ? formatSubscriptionDate(history.end_date, locale)
                : t("present")}
              {" · "}
              {t("monthsActive", { count: history.months_active })}
            </p>
            {history.payment_count > 0 && (
              <p className="text-gray-600 dark:text-gray-300">
                {t("totalPaid", {
                  amount: formatAmount(history.total_paid, history.currency),
                })}
              </p>
            )}
            {history.total_saved > 0 && (
              <>
                <p className="text-emerald-600 dark:text-emerald-400">
                  {t("promoSavedMonthly", {
                    amount: formatAmount(
                      history.avg_saved_per_month,
                      history.currency
                    ),
                  })}
                </p>
                <p className="text-emerald-600 dark:text-emerald-400">
                  {t("promoSavedTotal", {
                    amount: formatAmount(history.total_saved, history.currency),
                  })}
                </p>
              </>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!isEditing && (
            <div className="space-y-2">
              <OnboardingScreenshotScan
                step="subscriptions"
                hasApiKey={hasGeminiKey}
                disabled={submitting}
                enablePaste={!showAccountRegister}
                onParsed={applyAiParse}
              />
              {aiHint && (
                <p className="text-xs text-blue-600 dark:text-blue-400">{aiHint}</p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {t("name")}
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("namePlaceholder")}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {t("typeLabel")}
            </label>
            <div
              data-tour="subs-kind"
              className="flex gap-2 rounded-xl bg-gray-100 dark:bg-gray-800 p-1"
            >
              {[
                { key: "subscription", label: t("sourceSubscription") },
                { key: "installment", label: t("sourceInstallment") },
                { key: "fixed", label: t("sourceFixedBill") },
              ].map((item) => {
                const selected = subType === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setSubType(item.key as any);
                      if (item.key === "fixed") {
                        setIsFixedBill(true);
                        setCycle("monthly");
                        setShowEndDate(false);
                        if (!category || category === DEFAULT_SUB_CATEGORY) {
                          setCategory(DEFAULT_FIXED_CATEGORY);
                          setSubCategory(DEFAULT_FIXED_SUBCATEGORY);
                        }
                      } else {
                        setIsFixedBill(false);
                        if (item.key === "installment") {
                          setCycle("installment");
                          setShowEndDate(false);
                        } else {
                          setCycle(recurrenceRule);
                        }
                        if (
                          (category === DEFAULT_FIXED_CATEGORY || !category) &&
                          (subCategory === DEFAULT_FIXED_SUBCATEGORY || !subCategory)
                        ) {
                          setCategory(DEFAULT_SUB_CATEGORY);
                          setSubCategory(DEFAULT_SUB_SUBCATEGORY);
                        }
                      }
                    }}
                    className={`flex-1 rounded-lg px-2 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? "bg-white dark:bg-gray-700 shadow-xs text-blue-600 dark:text-blue-400 font-bold"
                        : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div data-tour="subs-fields" className="space-y-4">
          {subType !== "installment" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("cycleLabel")}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { rule: "monthly", label: t("cycle.monthly") },
                  { rule: "yearly", label: t("cycle.yearly") },
                  { rule: "every_x_days", label: t("cycle.every_x_days") },
                ].map((r) => {
                  const active = recurrenceRule === r.rule;
                  return (
                    <button
                      key={r.rule}
                      type="button"
                      onClick={() => {
                        const nextRule = r.rule as any;
                        setRecurrenceRule(nextRule);
                        setCycle(nextRule);
                        if (nextRule === "yearly") {
                          const dObj = parseDate(startDate);
                          const nextYear = new Date(
                            dObj.getFullYear() + 1,
                            dObj.getMonth(),
                            dObj.getDate()
                          );
                          setNextDueDate(dayKey(nextYear));
                        }
                      }}
                      className={`rounded-xl py-2 px-3 text-xs sm:text-sm font-semibold whitespace-nowrap transition border ${
                        active
                          ? "bg-blue-50 dark:bg-blue-500/20 border-blue-500 text-blue-600 dark:text-blue-400 shadow-2xs"
                          : "bg-gray-50 dark:bg-gray-800 border-transparent text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {subType === "installment" ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("installmentStartDate")}
                </label>
                <DayPicker
                  value={parseDate(installmentStartDate || startDate)}
                  onChange={(d) => setInstallmentStartDate(dayKey(d))}
                  locale={locale}
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {t("installmentStartHint")}
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("totalInstallments")}
                </label>
                <input
                  inputMode="numeric"
                  value={totalInstallments}
                  onChange={(e) =>
                    setTotalInstallments(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="12"
                  className="input-field"
                />
                {computedInstallmentEnd && (
                  <p className="mt-1 text-xs text-blue-500 font-medium">
                    {t("installmentEndPreview")}{" "}
                    {(() => {
                      const [y, m, d] = computedInstallmentEnd
                        .split("-")
                        .map(Number);
                      return formatSubscriptionDate(
                        new Date(y, m - 1, d).toISOString(),
                        locale
                      );
                    })()}
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("completedInstallments")}
                </label>
                <input
                  inputMode="numeric"
                  value={completedInstallments}
                  onChange={(e) =>
                    setCompletedInstallments(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder={String(autoCompletedInstallments)}
                  className="input-field"
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {t("completedAutoHint", { count: autoCompletedInstallments })}
                </p>
              </div>
            </>
          ) : (
            <>
              {recurrenceRule === "monthly" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("dayOfMonthLabel")}
                  </label>
                  <div className="flex items-center gap-2 rounded-xl bg-gray-50 dark:bg-gray-800/80 px-3 py-1.5 border border-gray-200 dark:border-gray-700">
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      {t("dayOfMonthBefore")}
                    </span>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={dayOfMonth}
                      onChange={(e) => {
                        const val = Math.min(
                          Math.max(parseInt(e.target.value, 10) || 1, 1),
                          31
                        );
                        setDayOfMonth(val);
                        updateMonthlyNextDueDate(val, startDate);
                      }}
                      className="input-field min-h-9 w-20 text-center font-bold text-blue-600 dark:text-blue-400 text-base py-1"
                    />
                    {/* The day input sits inside the sentence, so the words
                        before and after it are separate messages. */}
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      {t("dayOfMonthAfter")} {dayOfMonth === 31 && t("dayOfMonthLast")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("dayOfMonthHint")}
                  </p>
                </div>
              )}

              {recurrenceRule === "every_x_days" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("intervalLabel")}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={intervalDays}
                      onChange={(e) => setIntervalDays(e.target.value)}
                      placeholder="7"
                      className="input-field max-w-[120px]"
                    />
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                      {t("intervalAfter")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("intervalHint")}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      { days: "7", label: t("cycle.weekly") },
                      { days: "14", label: t("cycle.biweekly") },
                      { days: "30", label: t("every30Days") },
                    ].map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setIntervalDays(preset.days)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                          intervalDays === preset.days
                            ? "bg-blue-600 text-white font-bold"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          </div>

          {useButtonPickers ? (
            <CategoryButtonFlow
              categories={categoryOptions}
              subCategories={subCategoryOptions}
              category={category}
              subCategory={subCategory}
              onCategoryChange={(next) => {
                setCategory(next);
                setSubCategory("");
              }}
              onSubCategoryChange={setSubCategory}
              onAddCategory={handleAddCategory}
              onAddSubCategory={handleAddSubCategory}
            />
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {tTx("category")}
                </label>
                <CategorySelect
                  categories={categoryOptions}
                  value={category}
                  onChange={(next) => {
                    setCategory(next);
                    setSubCategory("");
                  }}
                  onAdd={handleAddCategory}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {tTx("subCategory")}
                </label>
                <SubCategorySelect
                  options={subCategoryOptions}
                  value={subCategory}
                  onChange={setSubCategory}
                  onAdd={handleAddSubCategory}
                  disabled={!category}
                  placeholder={
                    category ? tTx("selectSubCategory") : tTx("selectSubCategoryFirst")
                  }
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {tTx("merchant")}
            </label>
            <input
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder={name.trim() || tTx("selectMerchant")}
              className="input-field"
            />
          </div>

          {isEditing && (hasPartner || accountType === "shared") && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("ledgerScope")}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["personal", "shared"] as const).map((value) => {
                  const disabled = value === "shared" && !hasPartner && accountType !== "shared";
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={disabled}
                      onClick={() => switchScope(value)}
                      className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-40 ${
                        accountType === value
                          ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                          : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"
                      }`}
                    >
                      {tAccountType(value)}
                    </button>
                  );
                })}
              </div>
              {scopeChanged && (
                <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                  {t(accountType === "shared" ? "scopeToSharedHint" : "scopeToPersonalHint")}
                </p>
              )}
            </div>
          )}

          {isTransfer ? (
            useButtonPickers ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {tTx("fromAccount")}
                  </label>
                  <AccountButtonPicker
                    accounts={transferFromAccounts}
                    value={accountId}
                    onChange={(nextId) => {
                      pickAccount(nextId);
                      if (nextId && nextId === counterAccountId) {
                        setCounterAccountId(ACCOUNT_NONE);
                      }
                    }}
                    onRegister={() => {
                      setAccountRegisterTarget("primary");
                      setShowAccountRegister(true);
                    }}
                    allowNone={false}
                    ariaLabel={tTx("fromAccount")}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {tTx("toAccount")}
                  </label>
                  <AccountButtonPicker
                    accounts={transferToAccounts}
                    value={counterAccountId}
                    onChange={setCounterAccountId}
                    onRegister={() => {
                      setAccountRegisterTarget("counter");
                      setShowAccountRegister(true);
                    }}
                    allowNone={false}
                    filterAccounts={(a) => a.id !== accountId}
                    ariaLabel={tTx("toAccount")}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {tTx("fromAccount")}
                  </label>
                  <AccountSelect
                    accounts={transferFromAccounts}
                    value={accountId}
                    onChange={(nextId) => {
                      pickAccount(nextId);
                      if (nextId && nextId === counterAccountId) {
                        setCounterAccountId(ACCOUNT_NONE);
                      }
                    }}
                    onRegister={() => {
                      setAccountRegisterTarget("primary");
                      setShowAccountRegister(true);
                    }}
                    allowNone={false}
                    placeholder={tTx("selectFromAccount")}
                    variant="field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                    {tTx("toAccount")}
                  </label>
                  <AccountSelect
                    accounts={transferToAccounts}
                    value={counterAccountId}
                    onChange={setCounterAccountId}
                    onRegister={() => {
                      setAccountRegisterTarget("counter");
                      setShowAccountRegister(true);
                    }}
                    allowNone={false}
                    placeholder={tTx("selectToAccount")}
                    variant="field"
                    filterAccounts={(a) => a.id !== accountId}
                  />
                </div>
              </div>
            )
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("paymentAccount")}
              </label>
              {useButtonPickers ? (
                <AccountButtonPicker
                  accounts={accounts}
                  value={accountId}
                  onChange={pickAccount}
                  onRegister={() => {
                    setAccountRegisterTarget("primary");
                    setShowAccountRegister(true);
                  }}
                  allowNone={false}
                  ariaLabel={t("paymentAccount")}
                />
              ) : (
                <AccountSelect
                  accounts={accounts}
                  value={accountId}
                  onChange={pickAccount}
                  onRegister={() => {
                    setAccountRegisterTarget("primary");
                    setShowAccountRegister(true);
                  }}
                  allowNone={false}
                  placeholder={t("selectPaymentAccount")}
                  variant="field"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("startDate")}
              </label>
              <DayPicker
                value={parseDate(startDate)}
                onChange={(d) => {
                  const val = dayKey(d);
                  setStartDate(val);
                  if (recurrenceRule === "monthly") {
                    updateMonthlyNextDueDate(dayOfMonth, val);
                  } else if (recurrenceRule === "yearly") {
                    const nextYear = new Date(
                      d.getFullYear() + 1,
                      d.getMonth(),
                      d.getDate()
                    );
                    setNextDueDate(dayKey(nextYear));
                  } else if (!isEditing && val > nextDueDate) {
                    setNextDueDate(val);
                  }
                }}
                locale={locale}
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-1">
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("nextPaymentDate")}
                </label>
                {subType !== "installment" && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowEndDate((v) => {
                        if (v) {
                          setEndDate("");
                          setEndReminderEnabled(false);
                        }
                        return !v;
                      });
                    }}
                    className="text-xs font-medium text-blue-500 hover:underline"
                  >
                    {showEndDate ? t("removeEndDate") : `+ ${t("addEndDate")}`}
                  </button>
                )}
              </div>
              <DayPicker
                value={parseDate(nextDueDate)}
                onChange={(d) => {
                  const val = dayKey(d);
                  setNextDueDate(val);
                  setDayOfMonth(d.getDate());
                }}
                locale={locale}
              />
            </div>
          </div>

          {nextDueDate && (
            <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 p-2.5 px-3.5 text-xs flex items-center justify-between">
              <span className="font-medium text-blue-800 dark:text-blue-200">
                {t("nextDuePreview")}
              </span>
              <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {formatSubscriptionDate(`${nextDueDate}T00:00:00`, locale)}
              </span>
            </div>
          )}

          {subType !== "installment" && showEndDate && (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("endDate")}
                </label>
                <DayPicker
                  value={parseDate(endDate || startDate)}
                  onChange={(d) => setEndDate(dayKey(d))}
                  locale={locale}
                />
              </div>
              <label
                data-tour="subs-notify"
                className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                    {t("endReminder")}
                  </p>
                  {userEmail && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {t("emailTo", { email: userEmail })}
                    </p>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={endReminderEnabled}
                  onChange={(e) => setEndReminderEnabled(e.target.checked)}
                  className="h-4 w-4 rounded-sm border-gray-300 text-blue-500 focus:ring-blue-500"
                />
              </label>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {showPromo ? t("regularAmountPromo") : t("regularAmount")}
            </label>
            <div className="relative">
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) =>
                  setAmount(formatAmountInput(e.target.value, currency))
                }
                placeholder="0"
                className="input-field pr-14 text-lg font-semibold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-500 dark:text-gray-400">
                {currency}
              </span>
            </div>
          </div>

          <div data-tour="subs-promo" className="space-y-4">
          <div>
            <button
              type="button"
              onClick={() => {
                setShowPromo((v) => {
                  if (v) {
                    setPromoAmount("");
                    setPromoEndDate("");
                    setPromoReminderEnabled(false);
                  }
                  return !v;
                });
              }}
              className={`w-full rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                showPromo
                  ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
              }`}
            >
              {showPromo ? t("promoActive") : t("promoAdd")}
            </button>
          </div>

          {showPromo && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("promoAmount")}
                </label>
                <div className="relative">
                  <input
                    inputMode="decimal"
                    value={promoAmount}
                    onChange={(e) =>
                      setPromoAmount(
                        formatAmountInput(e.target.value, currency)
                      )
                    }
                    placeholder="0"
                    className="input-field pr-14"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-500 dark:text-gray-400">
                    {currency}
                  </span>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t("promoEndDate")}
                </label>
                <DayPicker
                  value={promoEndDate ? parseDate(promoEndDate) : null}
                  min={parseDate(startDate)}
                  onChange={(d) => setPromoEndDate(dayKey(d))}
                  onClear={() => {
                    setPromoEndDate("");
                    setPromoReminderEnabled(false);
                  }}
                  locale={locale}
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {t("promoEndHint")}
                </p>
              </div>
              <label
                data-tour="subs-notify"
                className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${
                  promoEndDate
                    ? "bg-emerald-50/80 dark:bg-emerald-500/10 cursor-pointer"
                    : "bg-gray-50 dark:bg-gray-800/60 cursor-not-allowed opacity-60"
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      promoEndDate
                        ? "text-emerald-800 dark:text-emerald-200"
                        : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {t("promoReminder")}
                  </p>
                  {userEmail && promoEndDate && (
                    <p className="text-xs text-emerald-700/70 dark:text-emerald-300/70 truncate">
                      {t("emailTo", { email: userEmail })}
                    </p>
                  )}
                  {!promoEndDate && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {t("promoReminderNeedsEnd")}
                    </p>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={promoReminderEnabled && Boolean(promoEndDate)}
                  disabled={!promoEndDate}
                  onChange={(e) => setPromoReminderEnabled(e.target.checked)}
                  className="h-4 w-4 rounded-sm border-gray-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-40"
                />
              </label>
            </>
          )}
          </div>

          {error && <p className="text-sm text-red-500" role="alert">{error}</p>}

          <div className="flex gap-2">
            {isEditing && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting || deleting}
                className="flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? tCommon("deleting") : tCommon("delete")}
              </button>
            )}
            {!isEditing && onBack && (
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  onBack({
                    name: name.trim() || merchant.trim(),
                    amount,
                    category,
                    subCategory,
                    accountId,
                    date: nextDueDate || startDate,
                  })
                }
                className="pressable btn-raised flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-4 py-2.5 min-h-12 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/80 transition-colors disabled:opacity-50"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
                <span>{t("back")}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || deleting}
              data-tour="subs-save"
              className="flex-1 btn-primary disabled:opacity-50"
            >
              {submitting
                ? tCommon("saving")
                : isEditing
                  ? tCommon("save")
                  : t("add")}
            </button>
          </div>
        </form>
      </div>

      {showAccountRegister && (
        <AccountRegisterModal
          currency={currency}
          accountType={accountType}
          preferredType="expense"
          onClose={() => setShowAccountRegister(false)}
          onCreated={(created) => {
            setAccounts((prev) => [...prev, created]);
            if (accountRegisterTarget === "counter") {
              setCounterAccountId(created.id);
            } else {
              pickAccount(created.id);
            }
            setShowAccountRegister(false);
          }}
        />
      )}
    </div>
  );
}
