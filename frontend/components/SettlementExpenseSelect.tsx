"use client";

import { CalendarDays, Check, ChevronDown, Receipt, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

import DayPicker from "@/components/DayPicker";
import { AccountType, Currency, SettleableExpense, formatAmount } from "@/lib/api";
import { translateCategory, translateSubCategory } from "@/lib/category-i18n";
import { merchantLabel, realMerchant } from "@/lib/merchant";
import { dayKey, formatDayLabel, isoDayKey, parseDate } from "@/lib/date";

export interface SettlementExpenseSelectHandle {
  open: () => void;
}

interface Props {
  options: SettleableExpense[];
  value: string;
  onChange: (expenseId: string) => void;
  currency: Currency;
  disabled?: boolean;
  /** Ledger tabs; each option's `account_type` says which tab it is under. */
  ledgers?: AccountType[];
  defaultLedger?: AccountType;
}

function formatOptionLabel(
  exp: SettleableExpense,
  currency: Currency,
  locale: string,
  tCommon: (key: string, values?: Record<string, string | number>) => string,
  merchant: string
): string {
  const dateStr = new Intl.DateTimeFormat(locale, {
    month: "numeric",
    day: "numeric",
  }).format(new Date(exp.date));
  const remaining = formatAmount(exp.remaining_amount, currency);
  return `${dateStr} · ${merchant} · ${tCommon("remaining", { amount: remaining })}`;
}

const SettlementExpenseSelect = forwardRef<SettlementExpenseSelectHandle, Props>(
  function SettlementExpenseSelect(
    {
      options,
      value,
      onChange,
      currency,
      disabled = false,
      ledgers,
      defaultLedger,
    },
    forwardedRef
  ) {
  const locale = useLocale();
  const tCommon = useTranslations("common");
  const tSettlement = useTranslations("settlement");
  const tTx = useTranslations("transaction");
  const tCategories = useTranslations("categories");
  const tSubCategories = useTranslations("subCategories");
  const tAccountType = useTranslations("accountType");
  const label = (exp: SettleableExpense) =>
    merchantLabel(exp, tCategories, tSubCategories, tCommon("unspecified"));

  const [open, setOpen] = useState(false);
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useImperativeHandle(
    forwardedRef,
    () => ({
      open: () => {
        if (disabled) return;
        setOpen(true);
        requestAnimationFrame(() => {
          const behavior: ScrollBehavior = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
          ).matches
            ? "auto"
            : "smooth";
          ref.current?.scrollIntoView({ behavior, block: "nearest" });
        });
      },
    }),
    [disabled]
  );

  const selected = options.find((o) => o.id === value);
  const [pickedLedger, setPickedLedger] = useState<AccountType | null>(null);
  const ledger = pickedLedger ?? selected?.account_type ?? defaultLedger ?? ledgers?.[0];

  const sortedOptions = useMemo(() => {
    return [...options].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [options]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedOptions.filter((exp) => {
      if (ledgers && exp.account_type && exp.account_type !== ledger) return false;
      if (filterDate && isoDayKey(exp.date) !== filterDate) return false;
      if (!q) return true;
      return [
        realMerchant(exp.merchant),
        translateCategory(exp.category, tCategories),
        translateSubCategory(exp.sub_category, tSubCategories),
        String(exp.amount),
        String(exp.remaining_amount),
      ].some((text) => text.toLowerCase().includes(q));
    });
  }, [sortedOptions, ledgers, ledger, filterDate, query, tCategories, tSubCategories]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Element;
      // The calendar opens in a popover outside this box; clicking in it is not "outside".
      if (target.closest?.("[data-radix-popper-content-wrapper]")) return;
      if (ref.current && !ref.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function handleDateChange(day: Date) {
    setFilterDate(dayKey(day));
  }

  function clearDateFilter(e: React.MouseEvent) {
    e.stopPropagation();
    setFilterDate(null);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between input-field text-left disabled:opacity-50"
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected ? (
            <>
              <Receipt className="h-5 w-5 text-gray-500 dark:text-gray-400 shrink-0" />
              <span className="truncate">
                {formatOptionLabel(selected, currency, locale, tCommon, label(selected))}
              </span>
            </>
          ) : (
            <span className="text-gray-500 dark:text-gray-400">{tTx("selectSettlementExpense")}</span>
          )}
        </span>
        <ChevronDown className="h-4 w-4 text-gray-500 dark:text-gray-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-20 mt-2 w-full rounded-xl bg-white dark:bg-gray-800 shadow-lg ring-1 ring-black/5 dark:ring-white/10 overflow-hidden">
          {/* Toolbar: ledger tabs, calendar filter, search */}
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 dark:border-gray-700 px-3 py-2">
            {ledgers && ledgers.length > 1 && (
              <div className="flex shrink-0 rounded-lg bg-gray-100 dark:bg-gray-900 p-0.5">
                {ledgers.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setPickedLedger(l)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      ledger === l
                        ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white"
                        : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {tAccountType(l)}
                  </button>
                ))}
              </div>
            )}
            <DayPicker
              value={filterDate ? parseDate(filterDate) : new Date()}
              onChange={handleDateChange}
              locale={locale}
              trigger={
                <button
                  type="button"
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    filterDate
                      ? "bg-blue-500 text-white"
                      : "bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                  }`}
                >
                  <CalendarDays className="h-4 w-4" />
                  {tCommon("date")}
                </button>
              }
            />
            {filterDate && (
              <button
                type="button"
                onClick={clearDateFilter}
                className="flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-500/10 px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400"
              >
                {formatDayLabel(new Date(`${filterDate}T00:00:00`), locale)}
                <X className="h-3 w-3" />
              </button>
            )}
            <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
              {tCommon("latestFirst")} · {tCommon("count", { count: filteredOptions.length })}
            </span>
            <div className="relative basis-full">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tSettlement("searchPlaceholder")}
                className="w-full rounded-lg bg-gray-100 dark:bg-gray-900 py-1.5 pl-8 pr-2.5 text-base sm:text-xs text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-52 overflow-auto">
            {filteredOptions.length === 0 ? (
              <p className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">
                {filterDate
                  ? tSettlement("noExpensesOnDate")
                  : query.trim()
                    ? tSettlement("noExpensesMatch")
                    : tSettlement("noExpenses")}
              </p>
            ) : (
              <ul className="py-1">
                {filteredOptions.map((exp) => (
                  <li key={exp.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(exp.id);
                        setOpen(false);
                      }}
                      className="w-full flex items-start gap-2 px-4 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    >
                      <Receipt className="h-5 w-5 text-gray-500 dark:text-gray-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">
                          {label(exp)}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {formatDayLabel(new Date(exp.date), locale)} ·{" "}
                          {translateCategory(exp.category, tCategories)} ›{" "}
                          {translateSubCategory(exp.sub_category, tSubCategories)} ·{" "}
                          {tCommon("original")}{" "}
                          {formatAmount(exp.amount, currency)}
                          {exp.settled_amount > 0 &&
                            ` · ${tCommon("settled")} ${formatAmount(exp.settled_amount, currency)}`}
                        </p>
                        <p className="text-xs font-semibold text-red-500">
                          {tCommon("remainingAmount")}{" "}
                          {formatAmount(exp.remaining_amount, currency)}
                        </p>
                      </div>
                      {value === exp.id && (
                        <Check className="h-4 w-4 text-blue-500 shrink-0" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export default SettlementExpenseSelect;
