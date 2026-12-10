"use client";

import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Check, Loader2, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import SwipeableRow from "@/components/SwipeableRow";
import Dropdown from "@/components/ui/dropdown";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AccountType,
  CategoryPresets,
  Currency,
  EXPENSE_CATEGORY_INVESTMENT,
  INCOME_CATEGORY_SETTLEMENT,
  LedgerScope,
  SubscriptionOccurrence,
  Transaction,
  TransactionType,
  categoriesForType,
  deleteTransaction,
  accountPickerLabel,
  effectiveExpenseAmount,
  fetchAccounts,
  fetchTransactions,
  FinancialAccount,
  formatAmount,
  hasExpenseOffset,
  expenseOffsetStamp,
  isRefundIncome,
  isMoveTransaction,
  isNonCashflowTransaction,
  isSubscriptionDueOrPast,
  subCategoriesFor,
} from "@/lib/api";
import { translateCategory, translateSubCategory } from "@/lib/category-i18n";
import { currencyFlag } from "@/lib/locale-countries";
import { merchantLabel, realMerchant } from "@/lib/merchant";
import { dayKey, monthKey, parseDate } from "@/lib/date";
import { translateError } from "@/lib/errors";
import { translateSubscriptionSource } from "@/lib/subscription-i18n";
import { onListTabSignal } from "@/lib/tour/signals";

/** Merchant wins over note; a blank or placeholder merchant counts as missing. */
function rowTitle(tx: Transaction, fallback: (tx: Transaction) => string): string {
  return realMerchant(tx.merchant) || tx.note?.trim() || fallback(tx);
}

/** The note shown beside the category, unless it is already the row title. */
function rowNote(tx: Transaction, title: string): string {
  const note = tx.note?.trim();
  return note && note !== title ? note : "";
}

interface Props {
  scope: LedgerScope;
  accountType?: AccountType;
  month?: Date;
  period?: ListPeriod;
  onPeriodChange?: (next: ListPeriod) => void;
  presets: CategoryPresets | null;
  transactions: Transaction[];
  pendingOccurrences?: SubscriptionOccurrence[];
  onEditTransaction?: (tx: Transaction) => void;
  onAddTransaction?: () => void;
  onDeleted?: () => void;
  onPendingClick?: (occ: SubscriptionOccurrence) => void;
  initialCategoryFilter?: string;
  initialSubCategoryFilter?: string;
  initialTypeFilter?: TypeFilter;
  fromExpenseChart?: boolean;
  onBackToDashboard?: () => void;
  refreshKey?: number;
}

export type UnifiedListItem =
  | {
      id: string;
      kind: "transaction";
      date: string;
      currency: Currency;
      category: string;
      sub_category?: string | null;
      merchant: string;
      type: TransactionType;
      amount: number;
      effectiveAmount: number;
      tx: Transaction;
    }
  | {
      id: string;
      kind: "pending";
      date: string;
      currency: Currency;
      category: string;
      sub_category?: string | null;
      merchant: string;
      type: TransactionType;
      amount: number;
      effectiveAmount: number;
      isDueOrPast: boolean;
      occ: SubscriptionOccurrence;
    };

export type ListPeriod = "month" | "3m" | "6m" | "all";
const PERIOD_OPTIONS: ListPeriod[] = ["month", "3m", "6m", "all"];
const REMOTE_PAGE_SIZE = 100;

function periodDateRange(
  period: ListPeriod,
  anchorMonth: Date
): { start: string; end: string } | null {
  if (period !== "3m" && period !== "6m") return null;
  const span = period === "3m" ? 3 : 6;
  const start = new Date(
    anchorMonth.getFullYear(),
    anchorMonth.getMonth() - (span - 1),
    1
  );
  const end = new Date(
    anchorMonth.getFullYear(),
    anchorMonth.getMonth() + 1,
    0
  );
  return { start: dayKey(start), end: dayKey(end) };
}

function dateFromMonthKey(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

type TypeFilter = "all" | TransactionType | "move";
const TYPE_TABS: TypeFilter[] = ["all", "expense", "income", "move"];
type SortKey =
  | "date"
  | "currency"
  | "category"
  | "sub_category"
  | "merchant"
  | "type"
  | "amount";
type SortDir = "asc" | "desc";

function formatDay(iso: string, includeYear = false): string {
  const d = parseDate(iso);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  if (!includeYear) return `${mm}.${dd}`;
  const yy = String(d.getFullYear()).slice(-2);
  return `${yy}.${mm}.${dd}`;
}

/** The Settle/Move tab holds what is neither spending nor income; All holds everything. */
function matchesTab(item: UnifiedListItem, tab: TypeFilter): boolean {
  if (tab === "all") return true;
  const isMove = item.kind === "transaction" && isMoveTransaction(item.tx);
  if (tab === "move") return isMove;
  return !isMove && item.type === tab;
}

function displayAmount(tx: Transaction): number {
  return tx.type === "expense" ? effectiveExpenseAmount(tx) : tx.amount;
}

export default function ListView({
  scope,
  accountType = "personal",
  month,
  period: controlledPeriod,
  onPeriodChange,
  presets,
  transactions,
  pendingOccurrences = [],
  onEditTransaction,
  onAddTransaction,
  onDeleted,
  onPendingClick,
  initialCategoryFilter,
  initialSubCategoryFilter,
  initialTypeFilter,
  fromExpenseChart = false,
  onBackToDashboard,
  refreshKey = 0,
}: Props) {
  const locale = useLocale();
  const tList = useTranslations("list");
  const tCommon = useTranslations("common");
  const tTx = useTranslations("transaction");
  const tErrors = useTranslations("errors");
  const tCategories = useTranslations("categories");
  const tSubCategories = useTranslations("subCategories");
  const tSub = useTranslations("subscriptions");

  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    initialTypeFilter ?? "all"
  );
  const [categoryFilter, setCategoryFilter] = useState<string>(
    initialCategoryFilter || "all"
  );
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>(
    initialSubCategoryFilter || "all"
  );

  const [prevInitialTypeFilter, setPrevInitialTypeFilter] =
    useState(initialTypeFilter);
  if (initialTypeFilter !== prevInitialTypeFilter) {
    setPrevInitialTypeFilter(initialTypeFilter);
    if (initialTypeFilter) {
      setTypeFilter(initialTypeFilter);
      setCategoryFilter("all");
      setSubCategoryFilter("all");
    }
  }

  useEffect(() => {
    return onListTabSignal((tab) => {
      setTypeFilter(tab);
      setCategoryFilter("all");
      setSubCategoryFilter("all");
    });
  }, []);

  useEffect(() => {
    if (initialCategoryFilter) {
      setCategoryFilter(initialCategoryFilter);
    }
    if (initialSubCategoryFilter) {
      setSubCategoryFilter(initialSubCategoryFilter);
    }
  }, [initialCategoryFilter, initialSubCategoryFilter]);
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);

  useEffect(() => {
    let cancelled = false;
    setAccountFilter("all");
    fetchAccounts({ accountType, activeOnly: false })
      .then((list) => {
        if (!cancelled) setAccounts(list);
      })
      .catch(() => {
        if (!cancelled) setAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [accountType]);

  const [internalPeriod, setInternalPeriod] = useState<ListPeriod>("month");
  const period = controlledPeriod ?? internalPeriod;
  const setPeriod = (next: ListPeriod) => {
    setInternalPeriod(next);
    onPeriodChange?.(next);
  };
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const anchorMonthKey = monthKey(month ?? new Date());
  const [merchantQuery, setMerchantQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [localTxs, setLocalTxs] = useState<Transaction[] | null>(null);
  const [remoteTxs, setRemoteTxs] = useState<Transaction[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteLoadingMore, setRemoteLoadingMore] = useState(false);
  const [remoteHasMore, setRemoteHasMore] = useState(false);

  const isRemotePeriod = period !== "month";
  const showYear = isRemotePeriod || fromExpenseChart;
  const showCurrencyCol = scope === "ALL";
  const visibleTxs = isRemotePeriod ? remoteTxs : (localTxs ?? transactions);

  useEffect(() => {
    setLocalTxs(null);
  }, [transactions]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(merchantQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [merchantQuery]);

  useEffect(() => {
    if (period === "month") {
      setRemoteLoading(false);
      setRemoteLoadingMore(false);
      setRemoteHasMore(false);
      return;
    }
    let cancelled = false;
    setRemoteLoading(true);
    setRemoteHasMore(false);
    const range = periodDateRange(period, dateFromMonthKey(anchorMonthKey));
    fetchTransactions({
      accountType,
      currency: scope === "ALL" ? undefined : scope,
      ...(range ?? {}),
      q: debouncedQuery || undefined,
      limit: REMOTE_PAGE_SIZE,
      offset: 0,
    })
      .then((rows) => {
        if (cancelled) return;
        setRemoteTxs(rows);
        setRemoteHasMore(rows.length === REMOTE_PAGE_SIZE);
      })
      .catch(() => {
        if (cancelled) return;
        setRemoteTxs([]);
        setRemoteHasMore(false);
      })
      .finally(() => {
        if (!cancelled) setRemoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, scope, accountType, debouncedQuery, refreshKey, anchorMonthKey]);

  async function handleLoadMore() {
    if (!isRemotePeriod || remoteLoadingMore || !remoteHasMore) return;
    setRemoteLoadingMore(true);
    try {
      const range = periodDateRange(period, dateFromMonthKey(anchorMonthKey));
      const more = await fetchTransactions({
        accountType,
        currency: scope === "ALL" ? undefined : scope,
        ...(range ?? {}),
        q: debouncedQuery || undefined,
        limit: REMOTE_PAGE_SIZE,
        offset: remoteTxs.length,
      });
      setRemoteTxs((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const next = [...prev];
        for (const row of more) {
          if (!seen.has(row.id)) next.push(row);
        }
        return next;
      });
      setRemoteHasMore(more.length === REMOTE_PAGE_SIZE);
    } catch (err) {
      window.alert(translateError(err, tErrors, "fetchTransactions"));
    } finally {
      setRemoteLoadingMore(false);
    }
  }

  async function handleDelete(tx: Transaction) {
    if (!window.confirm(tTx("deleteConfirm"))) return;
    try {
      await deleteTransaction(tx.id);
      if (isRemotePeriod) {
        setRemoteTxs((prev) => prev.filter((t) => t.id !== tx.id));
      } else {
        setLocalTxs((prev) =>
          (prev ?? transactions).filter((t) => t.id !== tx.id)
        );
      }
      onDeleted?.();
    } catch (err) {
      window.alert(translateError(err, tErrors, "deleteTransaction"));
    }
  }

  const combinedItems = useMemo<UnifiedListItem[]>(() => {
    const items: UnifiedListItem[] = [];
    for (const tx of visibleTxs) {
      items.push({
        id: tx.id,
        kind: "transaction",
        date: tx.date,
        currency: tx.currency,
        category: tx.category,
        sub_category: tx.sub_category,
        merchant: tx.merchant,
        type: tx.type,
        amount: tx.amount,
        effectiveAmount: displayAmount(tx),
        tx,
      });
    }
    if (!isRemotePeriod) {
      for (const occ of pendingOccurrences) {
        const merchantName =
          occ.subscription_name || occ.merchant || tSub("defaultName");
        const categoryName = occ.category || "Subscriptions";
        items.push({
          id: `pending-${occ.id}`,
          kind: "pending",
          date: occ.due_date,
          currency: occ.currency,
          category: categoryName,
          sub_category: occ.sub_category,
          merchant: merchantName,
          type: "expense",
          amount: occ.amount,
          effectiveAmount: occ.amount,
          isDueOrPast: isSubscriptionDueOrPast(occ.due_date),
          occ,
        });
      }
    }
    return items;
  }, [visibleTxs, isRemotePeriod, pendingOccurrences, tSub]);

  /** Items that belong to the open tab; the category lists follow it. */
  const tabItems = useMemo(
    () => combinedItems.filter((item) => matchesTab(item, typeFilter)),
    [combinedItems, typeFilter]
  );

  const allCategories = useMemo(() => {
    if (!presets) return [];
    const set = new Set<string>();
    for (const item of tabItems) set.add(item.category);
    const expense = categoriesForType(presets, "expense");
    const income = categoriesForType(presets, "income");
    // Some categories (e.g. transfers) exist for both types; keep each once.
    return Array.from(new Set([...expense, ...income])).filter((c) => set.has(c));
  }, [presets, tabItems]);

  const subCategoryOptions = useMemo(() => {
    if (categoryFilter === "all") {
      const set = new Set<string>(
        tabItems
          .map((t) => t.sub_category)
          .filter((s): s is string => Boolean(s))
      );
      return [...set].sort((a, b) =>
        translateSubCategory(a, tSubCategories).localeCompare(
          translateSubCategory(b, tSubCategories),
          locale
        )
      );
    }
    const set = new Set<string>(
      tabItems
        .filter((t) => t.category === categoryFilter)
        .map((t) => t.sub_category)
        .filter((s): s is string => Boolean(s))
    );
    if (presets) {
      const expenseSubs = subCategoriesFor(presets, "expense", categoryFilter);
      const incomeSubs = subCategoriesFor(presets, "income", categoryFilter);
      for (const s of [...expenseSubs, ...incomeSubs]) {
        if (set.has(s) || categoryFilter !== "all") set.add(s);
      }
    }
    return [...set].sort((a, b) =>
      translateSubCategory(a, tSubCategories).localeCompare(
        translateSubCategory(b, tSubCategories),
        locale
      )
    );
  }, [tabItems, categoryFilter, presets, locale, tSubCategories]);

  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowSearchDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const searchSuggestions = useMemo(() => {
    const q = merchantQuery.trim().toLowerCase();
    if (!q) return [];
    const set = new Set<string>();
    for (const item of combinedItems) {
      if (item.merchant && item.merchant.toLowerCase().includes(q)) {
        set.add(item.merchant);
      }
      if (
        item.kind === "transaction" &&
        item.tx.note &&
        item.tx.note.toLowerCase().includes(q)
      ) {
        set.add(item.tx.note.trim());
      }
      if (set.size >= 8) break;
    }
    return Array.from(set);
  }, [merchantQuery, combinedItems]);

  const filtered = useMemo(() => {
    const q = merchantQuery.trim().toLowerCase();
    return combinedItems.filter((item) => {
      if (!matchesTab(item, typeFilter)) return false;
      if (accountFilter !== "all") {
        // Subscriptions not yet charged have no account, so they only show under All.
        if (item.kind !== "transaction") return false;
        if (
          item.tx.account_id !== accountFilter &&
          item.tx.counter_account_id !== accountFilter
        )
          return false;
      }
      if (categoryFilter !== "all" && item.category !== categoryFilter)
        return false;
      if (
        subCategoryFilter !== "all" &&
        item.sub_category !== subCategoryFilter
      )
        return false;
      if (q && !(isRemotePeriod && q === debouncedQuery.toLowerCase())) {
        const merchantMatch = item.merchant.toLowerCase().includes(q);
        const noteMatch =
          item.kind === "transaction" &&
          Boolean(item.tx.note?.toLowerCase().includes(q));
        const instMatch =
          item.kind === "transaction" &&
          Boolean(item.tx.institution?.toLowerCase().includes(q));
        const itemMatch =
          item.kind === "transaction" &&
          Boolean(item.tx.items?.some((it) => it.name.toLowerCase().includes(q)));
        const rawCatMatch = item.category.toLowerCase().includes(q);
        const rawSubMatch = (item.sub_category || "").toLowerCase().includes(q);
        const catMatch = translateCategory(item.category, tCategories)
          .toLowerCase()
          .includes(q);
        const subMatch = translateSubCategory(
          item.sub_category || "",
          tSubCategories
        )
          .toLowerCase()
          .includes(q);
        if (
          !merchantMatch &&
          !noteMatch &&
          !instMatch &&
          !itemMatch &&
          !rawCatMatch &&
          !rawSubMatch &&
          !catMatch &&
          !subMatch
        )
          return false;
      }
      return true;
    });
  }, [
    combinedItems,
    typeFilter,
    accountFilter,
    categoryFilter,
    subCategoryFilter,
    merchantQuery,
    isRemotePeriod,
    debouncedQuery,
    tCategories,
    tSubCategories,
  ]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "date":
          cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
          break;
        case "currency":
          cmp = a.currency.localeCompare(b.currency);
          break;
        case "amount":
          cmp = a.effectiveAmount - b.effectiveAmount;
          break;
        case "category":
          cmp = translateCategory(a.category, tCategories).localeCompare(
            translateCategory(b.category, tCategories),
            locale
          );
          break;
        case "sub_category":
          cmp = translateSubCategory(
            a.sub_category || "",
            tSubCategories
          ).localeCompare(
            translateSubCategory(b.sub_category || "", tSubCategories),
            locale
          );
          break;
        case "merchant":
          cmp = a.merchant.localeCompare(b.merchant, locale);
          break;
        case "type":
          cmp = tCommon(a.type).localeCompare(tCommon(b.type), locale);
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [
    filtered,
    sortKey,
    sortDir,
    locale,
    tCategories,
    tSubCategories,
    tCommon,
  ]);

  const totals = useMemo(() => {
    const byCurrency: Record<
      Currency,
      {
        income: number;
        expense: number;
        moveOut: number;
        moveIn: number;
        count: number;
      }
    > = {
      CAD: { income: 0, expense: 0, moveOut: 0, moveIn: 0, count: 0 },
      KRW: { income: 0, expense: 0, moveOut: 0, moveIn: 0, count: 0 },
      USD: { income: 0, expense: 0, moveOut: 0, moveIn: 0, count: 0 },
    };
    for (const item of sorted) {
      const bucket = byCurrency[item.currency];
      bucket.count += 1;
      if (item.kind === "transaction") {
        if (isMoveTransaction(item.tx)) {
          if (item.tx.type === "income") bucket.moveIn += item.tx.amount;
          else bucket.moveOut += item.tx.amount;
        }
        if (isNonCashflowTransaction(item.tx)) continue;
        if (item.tx.type === "income") bucket.income += item.tx.amount;
        else bucket.expense += effectiveExpenseAmount(item.tx);
      } else {
        bucket.expense += item.amount;
      }
    }
    return byCurrency;
  }, [sorted]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "asc");
    }
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col)
      return <ArrowUpDown className="inline h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? (
      <ArrowUp className="inline h-3 w-3 text-blue-500" />
    ) : (
      <ArrowDown className="inline h-3 w-3 text-blue-500" />
    );
  }

  const thClass =
    "px-3 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap cursor-pointer select-none hover:text-gray-700 dark:hover:text-gray-200 transition-colors";

  const colSpan = showCurrencyCol ? 7 : 6;
  const activeCurrencies: Currency[] =
    scope === "ALL"
      ? (["CAD", "KRW"] as Currency[]).filter((c) => totals[c].count > 0)
      : [scope as Currency];

  return (
    <div>
      {fromExpenseChart && onBackToDashboard && (
        <div className="mb-3">
          <button
            type="button"
            onClick={() => {
              onBackToDashboard();
              setTimeout(() => {
                const el = document.getElementById("expense-ratio-section");
                if (el) {
                  el.scrollIntoView({ behavior: "smooth", block: "center" });
                }
              }, 100);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 px-3.5 py-2 text-xs font-bold text-gray-700 dark:text-gray-200 transition-colors shadow-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tList("backToDashboard")}</span>
          </button>
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="seg-track grid grid-cols-4 sm:flex sm:shrink-0">
          {TYPE_TABS.map((t) => (
            <button
              key={t}
              type="button"
              data-tour={t === "move" ? "list-tab-move" : undefined}
              onClick={() => {
                setTypeFilter(t);
                setCategoryFilter("all");
                setSubCategoryFilter("all");
              }}
              className={`pressable min-w-0 truncate px-1 py-2.5 text-xs min-[360px]:py-2 min-[360px]:text-sm sm:px-3 sm:py-1.5 font-medium whitespace-nowrap ${
                typeFilter === t ? "seg-thumb" : "seg-item"
              }`}
            >
              {t === "move" ? tList("tabMove") : tCommon(t)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 [&>*]:min-w-0 sm:contents">
        <Dropdown
          value={accountFilter}
          onChange={setAccountFilter}
          ariaLabel={tList("account")}
          size="sm"
          className="px-2 sm:px-3 sm:w-auto sm:min-w-[8rem] sm:max-w-[14rem]"
          options={[
            { value: "all", label: tList("allAccounts") },
            ...accounts.map((a) => ({ value: a.id, label: accountPickerLabel(a) })),
          ]}
        />

        <Dropdown
          value={categoryFilter}
          onChange={(v) => {
            setCategoryFilter(v);
            setSubCategoryFilter("all");
          }}
          ariaLabel={tList("category")}
          size="sm"
          className="px-2 sm:px-3 sm:w-auto sm:min-w-[8rem]"
          options={[
            { value: "all", label: tList("allCategories") },
            ...allCategories.map((c) => ({
              value: c,
              label: translateCategory(c, tCategories),
            })),
          ]}
        />

        <Dropdown
          value={subCategoryFilter}
          onChange={setSubCategoryFilter}
          ariaLabel={tList("subCategory")}
          size="sm"
          className="px-2 sm:px-3 sm:w-auto sm:min-w-[8rem]"
          disabled={categoryFilter === "all" && subCategoryOptions.length === 0}
          options={[
            { value: "all", label: tList("allSubCategories") },
            ...subCategoryOptions.map((s) => ({
              value: s,
              label: translateSubCategory(s, tSubCategories),
            })),
          ]}
        />

        </div>

        <div className="flex items-center gap-2 sm:contents">
        <div
          data-tour="list-search"
          className="flex flex-1 min-w-0 items-center gap-2 sm:min-w-[14rem]"
        >
        <div ref={searchContainerRef} className="relative flex-1 min-w-0 sm:min-w-[10rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500 dark:text-gray-400" />
          <input
            value={merchantQuery}
            onChange={(e) => {
              setMerchantQuery(e.target.value);
              setShowSearchDropdown(true);
            }}
            onFocus={() => setShowSearchDropdown(true)}
            placeholder={tList("searchMerchantOrNote")}
            className="input-field h-9 min-h-9 rounded-control-sm border-gray-300 dark:border-gray-600 pl-9 py-1 text-base sm:text-sm"
          />
          {showSearchDropdown && searchSuggestions.length > 0 && (
            <div className="absolute z-50 mt-1 w-full max-h-48 overflow-auto rounded-xl bg-white dark:bg-gray-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 py-1">
              <ul>
                {searchSuggestions.map((sug) => (
                  <li key={sug}>
                    <button
                      type="button"
                      onClick={() => {
                        setMerchantQuery(sug);
                        setShowSearchDropdown(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 text-gray-800 dark:text-gray-200 truncate flex items-center justify-between"
                    >
                      <span className="truncate">{sug}</span>
                      <span className="text-xs text-blue-500 font-semibold shrink-0 ml-2">{tList("autocomplete")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <Popover open={periodMenuOpen} onOpenChange={setPeriodMenuOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={tList("period")}
              aria-haspopup="listbox"
              aria-expanded={periodMenuOpen}
              className={`pressable btn-raised inline-flex h-9 items-center gap-1.5 rounded-control-sm border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isRemotePeriod
                  ? "border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100/80 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/70"
                  : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:border-white/[0.2]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {tList(
                  period === "month"
                    ? "periodMonth"
                    : period === "3m"
                      ? "period3m"
                      : period === "6m"
                        ? "period6m"
                        : "periodAll"
                )}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={6}
            className="z-[130] w-40 p-1.5"
          >
            <div role="listbox" aria-label={tList("period")} className="flex flex-col gap-0.5">
              {PERIOD_OPTIONS.map((p) => {
                const labelKey =
                  p === "month"
                    ? "periodMonth"
                    : p === "3m"
                      ? "period3m"
                      : p === "6m"
                        ? "period6m"
                        : "periodAll";
                const active = period === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setPeriod(p);
                      setPeriodMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? "bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300"
                        : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700/60"
                    }`}
                  >
                    <span className="whitespace-nowrap">{tList(labelKey)}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
        </div>

        {onAddTransaction && (
          <button
            type="button"
            data-tour="list-add"
            onClick={onAddTransaction}
            className="inline-flex h-9 items-center gap-1.5 rounded-control-sm bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-semibold px-3.5 transition-colors shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{tList("add")}</span>
          </button>
        )}
        </div>
      </div>

      {period === "month" && merchantQuery.trim().length > 0 && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-gray-100/80 dark:bg-gray-800/70 px-3 py-2 text-xs">
          <span className="min-w-0 truncate text-gray-600 dark:text-gray-300">
            {tList("searchInMonthHint")}
          </span>
          <button
            type="button"
            onClick={() => {
              setDebouncedQuery(merchantQuery.trim());
              setPeriod("all");
            }}
            className="pressable btn-raised shrink-0 whitespace-nowrap rounded-lg bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-gray-600 transition-colors"
          >
            {tList("searchAllTime")}
          </button>
        </div>
      )}

      <div className="mt-4 card-inset overflow-hidden flex flex-col max-h-[32rem]">
        <ul className="divide-y divide-gray-100 dark:divide-gray-700 flex-1 overflow-y-auto min-h-0">
          {isRemotePeriod && remoteLoading ? (
            <li className="px-4 py-12 text-center text-gray-500 dark:text-gray-400 text-sm">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-500" />
            </li>
          ) : sorted.length === 0 ? (
            <li className="px-4 py-12 text-center text-gray-500 dark:text-gray-400 text-sm">
              {tList("noTransactions")}
            </li>
          ) : (
            sorted.map((item) => {
              if (item.kind === "pending") {
                const occ = item.occ;
                const isOverdue = item.isDueOrPast;
                return (
                  <li key={item.id} className="bg-amber-50/50 dark:bg-amber-950/20">
                    <button
                      type="button"
                      onClick={() => onPendingClick?.(occ)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-amber-100/50 dark:hover:bg-amber-950/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate text-gray-900 dark:text-white">
                          {showCurrencyCol && currencyFlag(item.currency)
                            ? `${currencyFlag(item.currency)} `
                            : ""}
                          {item.merchant}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {formatDay(item.date, showYear)} · {translateCategory(item.category, tCategories)}
                          {item.sub_category
                            ? ` › ${translateSubCategory(item.sub_category, tSubCategories)}`
                            : ""}
                        </p>
                      </div>
                      <p
                        className={`shrink-0 text-sm font-semibold tabular-nums ${
                          isOverdue
                            ? "text-red-500"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {formatAmount(item.amount, item.currency)}
                      </p>
                    </button>
                  </li>
                );
              }

              const tx = item.tx;
              const offset = hasExpenseOffset(tx);
              const stamp = expenseOffsetStamp(tx);
              const refundRow = isRefundIncome(tx);
              const transfer = isNonCashflowTransaction(tx);
              const title = rowTitle(tx, (t) =>
                merchantLabel(t, tCategories, tSubCategories, tCommon("unspecified"))
              );
              const note = rowNote(tx, title);
              const effective = item.effectiveAmount;
              return (
                <li key={tx.id}>
                  <SwipeableRow
                    onDelete={() => handleDelete(tx)}
                    deleteLabel={tCommon("delete")}
                  >
                    <button
                      type="button"
                      onClick={() => onEditTransaction?.(tx)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="min-w-0 text-sm font-bold truncate text-gray-900 dark:text-white">
                            {showCurrencyCol && currencyFlag(tx.currency)
                              ? `${currencyFlag(tx.currency)} `
                              : ""}
                            {title}
                          </p>
                          {stamp && (
                            <span
                              className={
                                stamp === "refunded_full" || stamp === "refunded_partial"
                                  ? "shrink-0 whitespace-nowrap rounded-md border border-teal-500/35 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-teal-700 dark:border-teal-400/35 dark:bg-teal-950/50 dark:text-teal-300"
                                  : stamp === "mixed_full" || stamp === "mixed_partial"
                                    ? "shrink-0 whitespace-nowrap rounded-md border border-amber-500/35 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-700 dark:border-amber-400/35 dark:bg-amber-950/50 dark:text-amber-300"
                                    : "shrink-0 -rotate-6 whitespace-nowrap rounded border-2 border-red-500/70 px-1 py-px text-[10px] font-extrabold leading-none text-red-500/80"
                              }
                            >
                              {tList(
                                stamp === "refunded_full"
                                  ? "stampRefunded"
                                  : stamp === "refunded_partial"
                                    ? "stampRefundPartial"
                                    : stamp === "mixed_full"
                                      ? "stampMixedFull"
                                      : stamp === "mixed_partial"
                                        ? "stampMixedPartial"
                                        : stamp === "settled_full"
                                          ? "stampSettled"
                                          : "stampPartial"
                              )}
                            </span>
                          )}
                          {refundRow && (
                            <span className="shrink-0 whitespace-nowrap rounded-md border border-teal-500/35 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-teal-700 dark:border-teal-400/35 dark:bg-teal-950/50 dark:text-teal-300">
                              {tList("refundBadge")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {formatDay(tx.date, showYear)} · {translateCategory(tx.category, tCategories)}
                          {tx.sub_category
                            ? ` › ${translateSubCategory(tx.sub_category, tSubCategories)}`
                            : ""}
                          {note ? ` - ${note}` : ""}
                        </p>
                        {tx.origin && (
                          <p
                            className={`text-xs truncate ${
                              refundRow
                                ? "text-teal-600 dark:text-teal-400"
                                : "text-blue-500"
                            }`}
                          >
                            {tList(refundRow ? "refundsOrigin" : "settlesOrigin", {
                              merchant: merchantLabel(
                                tx.origin,
                                tCategories,
                                tSubCategories,
                                tCommon("unspecified")
                              ),
                              date: formatDay(tx.origin.date, showYear),
                              amount: formatAmount(
                                tx.origin.amount,
                                tx.origin.currency
                              ),
                            })}
                          </p>
                        )}
                      </div>
                      {offset ? (
                        <div className="shrink-0 flex flex-col items-end tabular-nums whitespace-nowrap">
                          <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 line-through">
                            {formatAmount(tx.amount, tx.currency)}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 dark:text-white">
                            {formatAmount(effective, tx.currency)}
                          </span>
                        </div>
                      ) : (
                        <p
                          className={`shrink-0 text-sm font-semibold tabular-nums whitespace-nowrap ${
                            refundRow
                              ? "text-teal-600 dark:text-teal-400"
                              : transfer
                                ? "text-gray-500 dark:text-gray-400"
                                : tx.type === "income"
                                  ? "text-blue-500"
                                  : "text-gray-900 dark:text-white"
                          }`}
                        >
                          {formatAmount(effective, tx.currency)}
                        </p>
                      )}
                    </button>
                  </SwipeableRow>
                </li>
              );
            })
          )}
          {isRemotePeriod && !remoteLoading && remoteHasMore && (
            <li className="px-4 py-3 text-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={remoteLoadingMore}
                className="pressable btn-raised inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 px-4 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {remoteLoadingMore && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>
                  {remoteLoadingMore
                    ? tList("loadingMore")
                    : tList("loadMore")}
                </span>
              </button>
            </li>
          )}
        </ul>

        {/* Pinned Bottom Total Bar (Natural Minimalist Blend) */}
        <div className="shrink-0 border-t border-gray-100 dark:border-gray-700/60 bg-gray-50/80 dark:bg-gray-800/80 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3 z-10">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              {tList("total")}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400 font-normal">
              {tList("count", { count: sorted.length })}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {activeCurrencies.map((c) => {
              const tot = totals[c];
              const displayVal =
                typeFilter === "income"
                  ? tot.income
                  : typeFilter === "expense"
                    ? tot.expense
                    : tot.expense > 0
                      ? tot.expense
                      : tot.income;
              return (
                <div key={c} className="flex items-center gap-1.5">
                  {activeCurrencies.length > 1 && (
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {currencyFlag(c)}
                    </span>
                  )}
                  {typeFilter === "move" ? (
                    <span className="text-sm font-bold tabular-nums whitespace-nowrap text-gray-900 dark:text-white">
                      −{formatAmount(tot.moveOut, c)}{" "}
                      <span className="text-blue-500">
                        +{formatAmount(tot.moveIn, c)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-sm font-bold tabular-nums whitespace-nowrap text-gray-900 dark:text-white">
                      {formatAmount(displayVal, c)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
