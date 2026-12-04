"use client";

import { CalendarDays, Check, ChevronDown, Receipt, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  forwardRef,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import DayPicker from "@/components/DayPicker";
import { AccountType, Currency, SettleableExpense, formatAmount } from "@/lib/api";
import { translateCategory, translateSubCategory } from "@/lib/category-i18n";
import { merchantLabel, realMerchant } from "@/lib/merchant";
import { dayKey, formatDayLabel, isoDayKey, parseDate } from "@/lib/date";
import { useEscapeKey } from "@/lib/useEscapeKey";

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
  const pressStartedOnBackdrop = useRef(false);
  const sheetTitleId = useId();

  useEscapeKey(() => setOpen(false), open);

  useImperativeHandle(
    forwardedRef,
    () => ({
      open: () => {
        if (disabled) return;
        setOpen(true);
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

  function handleDateChange(day: Date) {
    setFilterDate(dayKey(day));
  }

  function clearDateFilter(e: React.MouseEvent) {
    e.stopPropagation();
    setFilterDate(null);
  }

  const sheetOverlay =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-[1px] sm:px-4 sm:pb-4"
            onMouseDown={(e) => {
              e.stopPropagation();
              pressStartedOnBackdrop.current = e.target === e.currentTarget;
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (pressStartedOnBackdrop.current && e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={sheetTitleId}
              className="flex h-[75dvh] w-full flex-col overflow-hidden rounded-sheet border border-gray-200/80 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-gray-900 sm:max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Subtle drag-handle pill */}
              <div className="flex shrink-0 justify-center pt-2.5 pb-1">
                <div className="h-1.5 w-12 rounded-full bg-gray-300 dark:bg-gray-700" />
              </div>

              {/* Sheet header */}
              <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2">
                <h3
                  id={sheetTitleId}
                  className="text-base font-bold tracking-tight text-gray-900 dark:text-white"
                >
                  {tTx("settlementExpense")}
                </h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={tCommon("close")}
                  className="-mr-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Fixed toolbar: ledger tabs, calendar filter, search */}
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-100 px-4 pb-3 dark:border-gray-800">
                {ledgers && ledgers.length > 1 && (
                  <div className="flex shrink-0 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
                    {ledgers.map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setPickedLedger(l)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                          ledger === l
                            ? "bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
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
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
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
                    className="flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:bg-blue-500/10 dark:text-blue-400"
                  >
                    {formatDayLabel(new Date(`${filterDate}T00:00:00`), locale)}
                    <X className="h-3 w-3" />
                  </button>
                )}
                <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
                  {tCommon("latestFirst")} · {tCommon("count", { count: filteredOptions.length })}
                </span>
                <div className="relative basis-full">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={tSettlement("searchPlaceholder")}
                    className="w-full rounded-control bg-gray-100 py-2 pl-9 pr-3 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-white dark:placeholder:text-gray-400 sm:text-sm"
                  />
                </div>
              </div>

              {/* Scrollable expense list filling remaining height */}
              <div className="min-h-0 flex-1 overflow-y-auto pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {filteredOptions.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-gray-500 dark:text-gray-400">
                    {filterDate
                      ? tSettlement("noExpensesOnDate")
                      : query.trim()
                        ? tSettlement("noExpensesMatch")
                        : tSettlement("noExpenses")}
                  </p>
                ) : (
                  <ul className="divide-y divide-gray-100 py-1 dark:divide-gray-800">
                    {filteredOptions.map((exp) => (
                      <li key={exp.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onChange(exp.id);
                            setOpen(false);
                          }}
                          className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-gray-50 active:bg-gray-100 dark:hover:bg-gray-800/80 dark:active:bg-gray-800"
                        >
                          <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-gray-500 dark:text-gray-400" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                              {label(exp)}
                            </p>
                            <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                              {formatDayLabel(new Date(exp.date), locale)} ·{" "}
                              {translateCategory(exp.category, tCategories)} ›{" "}
                              {translateSubCategory(exp.sub_category, tSubCategories)} ·{" "}
                              {tCommon("original")}{" "}
                              {formatAmount(exp.amount, currency)}
                              {exp.settled_amount > 0 &&
                                ` · ${tCommon("settled")} ${formatAmount(exp.settled_amount, currency)}`}
                            </p>
                            <p className="text-xs font-semibold tabular-nums text-red-500">
                              {tCommon("remainingAmount")}{" "}
                              {formatAmount(exp.remaining_amount, currency)}
                            </p>
                          </div>
                          {value === exp.id && (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative">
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

      {sheetOverlay}
    </div>
  );
});

export default SettlementExpenseSelect;
