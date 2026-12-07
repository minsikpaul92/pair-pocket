"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import {
  Currency,
  LedgerScope,
  SubscriptionOccurrence,
  Transaction,
  effectiveExpenseAmount,
  formatPendingDayLabels,
  isRefundIncome,
  isSettlementTransaction,
  isSubscriptionDueOrPast,
  isTransferTransaction,
} from "@/lib/api";
import {
  buildCalendarGrid,
  dayKey,
  isSameDay,
  isSameMonth,
  isoDayKey,
} from "@/lib/date";
import type { BankCountry } from "@/lib/banks";
import {
  currenciesForScope,
  resolveScopeCurrency,
  type CountryCurrency,
} from "@/lib/locale-countries";

/** Short amount for a narrow day cell: $1.2K, ₩12M, $45. */
function formatDayAmount(amount: number, currency: Currency): string {
  const symbol = currency === "KRW" ? "\u20A9" : currency === "USD" ? "US$" : "$";
  // Dollars always show 2 decimals ($45.00, $1.23K); won has none.
  const dollars = currency !== "KRW";
  const body = new Intl.NumberFormat("en", {
    notation: "compact",
    minimumFractionDigits: dollars ? 2 : 0,
    maximumFractionDigits: dollars ? 2 : amount >= 1000 ? 1 : 0,
  }).format(amount);
  return symbol + body;
}

interface Props {
  month: Date;
  scope: LedgerScope;
  enabledCountries?: BankCountry[];
  transactions: Transaction[];
  pendingOccurrences?: SubscriptionOccurrence[];
  onDayClick: (date: Date) => void;
  onPendingClick?: (occ: SubscriptionOccurrence) => void;
}

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

interface DayCounts {
  expenseCount: number;
  incomeCount: number;
  settlementCount: number;
}

interface SingleDayTotals extends DayCounts {
  income: number;
  expense: number;
}

interface AllDayTotals extends DayCounts {
  incomeByCurrency: Partial<Record<Currency, number>>;
  expenseByCurrency: Partial<Record<Currency, number>>;
}

function dayEntryCount(totals: DayCounts): number {
  return totals.expenseCount + totals.incomeCount + totals.settlementCount;
}

function accumulate(
  map: Map<string, SingleDayTotals | AllDayTotals>,
  key: string,
  tx: Transaction,
  scope: LedgerScope
) {
  // Internal transfers are not counted anywhere on the calendar.
  if (isTransferTransaction(tx)) return;

  const existing = map.get(key);
  const counts = { expenseCount: 0, incomeCount: 0, settlementCount: 0 };
  const entry: SingleDayTotals | AllDayTotals =
    existing ??
    (scope === "ALL"
      ? { ...counts, incomeByCurrency: {}, expenseByCurrency: {} }
      : { ...counts, income: 0, expense: 0 });
  map.set(key, entry);

  if (isSettlementTransaction(tx) || isRefundIncome(tx)) {
    entry.settlementCount += 1;
    return;
  }

  const amt = tx.type === "expense" ? effectiveExpenseAmount(tx) : tx.amount;
  if (tx.type === "income") entry.incomeCount += 1;
  else entry.expenseCount += 1;

  if ("incomeByCurrency" in entry) {
    if (tx.type === "income") {
      entry.incomeByCurrency[tx.currency] =
        (entry.incomeByCurrency[tx.currency] ?? 0) + amt;
    } else {
      entry.expenseByCurrency[tx.currency] =
        (entry.expenseByCurrency[tx.currency] ?? 0) + amt;
    }
  } else if (tx.type === "income") entry.income += amt;
  else entry.expense += amt;
}

export default function CalendarView({
  month,
  scope,
  enabledCountries,
  transactions,
  pendingOccurrences = [],
  onDayClick,
  onPendingClick,
}: Props) {
  const t = useTranslations("calendar");
  const tSub = useTranslations("subscriptions");
  const weekdays = useMemo(
    () => WEEKDAY_KEYS.map((key) => t(`weekdays.${key}`)),
    [t]
  );

  const cells = useMemo(() => buildCalendarGrid(month, true), [month]);
  const today = new Date();
  const hasTodayInMonth = isSameMonth(today, month);
  const displayCurrency = resolveScopeCurrency(scope);
  const allCurrencies: CountryCurrency[] = useMemo(
    () => currenciesForScope("ALL", enabledCountries),
    [enabledCountries]
  );

  const perDay = useMemo(() => {
    const map = new Map<string, SingleDayTotals | AllDayTotals>();
    for (const tx of transactions) {
      accumulate(map, isoDayKey(tx.date), tx, scope);
    }
    return map;
  }, [transactions, scope]);

  const pendingByDay = useMemo(() => {
    const map = new Map<string, SubscriptionOccurrence[]>();
    for (const occ of pendingOccurrences) {
      const key = isoDayKey(occ.due_date);
      const list = map.get(key) ?? [];
      list.push(occ);
      map.set(key, list);
    }
    return map;
  }, [pendingOccurrences]);

  return (
    // Phones: 12px margin on every side, rounded corners (page padding mostly undone) and it takes all the height the page layout leaves.
    <section className="card-inset -mx-1 mt-1 mb-3 flex min-h-0 flex-1 flex-col md:mt-0 md:mb-0 md:flex-none rounded-[2rem] p-1 shadow-none sm:mx-0 sm:rounded-2xl sm:p-5 sm:shadow-sm">
      <div className="grid grid-cols-7 gap-px mb-1 sm:mb-2">
        {weekdays.map((w, i) => (
          <div
            key={WEEKDAY_KEYS[i]}
            className={`py-0.5 sm:py-2 text-center text-xs font-semibold ${
              i === 0
                ? "text-red-400"
                : i === 6
                  ? "text-blue-400"
                  : "text-gray-500 dark:text-gray-400"
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      <div className="grid flex-1 auto-rows-[minmax(4rem,1fr)] grid-cols-7 gap-0.5 sm:auto-rows-auto sm:flex-none sm:gap-2">
        {cells.map((cell) => {
          const key = dayKey(cell);
          const inMonth = isSameMonth(cell, month);
          const isToday = isSameDay(cell, today);
          const isTourDay = hasTodayInMonth
            ? isToday
            : inMonth && cell.getDate() === 1;
          const totals = perDay.get(key);
          const hasTx = totals !== undefined && dayEntryCount(totals) > 0;
          const dayPending = pendingByDay.get(key) ?? [];
          const pendingItems = dayPending.map((occ) => ({
            currency: occ.currency,
            name: occ.subscription_name?.trim() || tSub("defaultName"),
          }));
          const pendingLines = formatPendingDayLabels(pendingItems, scope);
          const hasPending = pendingLines.length > 0;
          const pendingDueClass = dayPending.some((occ) =>
            isSubscriptionDueOrPast(occ.due_date)
          )
            ? "text-red-500"
            : "text-amber-500";

          return (
            <button
              key={key}
              type="button"
              data-tour={isTourDay ? "calendar-day" : undefined}
              onClick={() => onDayClick(cell)}
              className={`group relative flex flex-col items-center rounded-2xl border transition active:scale-[0.97] sm:min-h-[7rem] py-0.5 sm:py-2 px-0.5 ${
                inMonth
                  ? "border-transparent hover:border-gray-200 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  : "border-transparent opacity-35"
              } ${hasTx || hasPending ? "bg-gray-200/45 dark:bg-gray-950/45" : ""}`}
            >
              <span
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-base sm:text-sm font-medium ${
                  !isToday ? "rounded-full" : ""
                } ${
                  isToday
                    ? "rounded-full font-extrabold text-blue-600 underline decoration-2 underline-offset-4 dark:text-blue-300"
                    : "text-gray-800 dark:text-gray-100"
                }`}
              >
                {cell.getDate()}
              </span>

              {(hasTx || hasPending) && (
                <>
                  <span className="mt-0.5 w-full min-w-0 overflow-hidden px-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                    {hasTx ? (
                      <span className="block w-full min-w-0 truncate whitespace-nowrap text-center text-[11px] leading-[14px] sm:leading-normal">
                        {[
                          [totals!.expenseCount, "text-red-500"],
                          [totals!.incomeCount, "text-blue-500"],
                          [totals!.settlementCount, "text-gray-500 dark:text-gray-400"],
                        ]
                          .filter(([n]) => (n as number) > 0)
                          .map(([n, color], i) => (
                            <span key={color as string}>
                              {i > 0 && <span className="px-px sm:px-0.5">/</span>}
                              <span className={color as string}>
                                {/* Narrow cells show the bare number; the colour tells the type. */}
                                <span className="sm:hidden">{n}</span>
                                <span className="hidden sm:inline">
                                  {t("entryCount", { count: n as number })}
                                </span>
                              </span>
                            </span>
                          ))}
                      </span>
                    ) : null}
                    {hasPending ? (
                      <span className="flex w-full min-w-0 flex-col items-stretch gap-0">
                        {pendingLines.map((line, idx) => (
                          <span
                            key={`${key}-${idx}-${line}`}
                            role={onPendingClick ? "button" : undefined}
                            tabIndex={onPendingClick ? 0 : undefined}
                            onClick={
                              onPendingClick
                                ? (e) => {
                                    e.stopPropagation();
                                    if (dayPending.length === 1) {
                                      onPendingClick(dayPending[0]);
                                    } else {
                                      onDayClick(cell);
                                    }
                                  }
                                : undefined
                            }
                            onKeyDown={
                              onPendingClick
                                ? (e) => {
                                    if (e.key !== "Enter" && e.key !== " ")
                                      return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (dayPending.length === 1) {
                                      onPendingClick(dayPending[0]);
                                    } else {
                                      onDayClick(cell);
                                    }
                                  }
                                : undefined
                            }
                            className={`${pendingDueClass} block w-full min-w-0 truncate whitespace-nowrap text-center ${
                              onPendingClick
                                ? "cursor-pointer hover:underline"
                                : ""
                            }`}
                          >
                            {line}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                  <div className="mt-0.5 sm:mt-auto flex w-full flex-col items-center gap-0.5 px-0.5">
                    {hasTx && totals && scope === "ALL" ? (
                      <>
                        {allCurrencies.map((c) => {
                          const inc = (totals as AllDayTotals).incomeByCurrency[c] ?? 0;
                          if (inc <= 0) return null;
                          return (
                            <span
                              key={`inc-${c}`}
                              className="max-w-full truncate text-[10px] sm:text-xs font-semibold tracking-tight whitespace-nowrap text-blue-500"
                            >
                              {formatDayAmount(inc, c)}
                            </span>
                          );
                        })}
                        {allCurrencies.map((c) => {
                          const exp = (totals as AllDayTotals).expenseByCurrency[c] ?? 0;
                          if (exp <= 0) return null;
                          return (
                            <span
                              key={`exp-${c}`}
                              className="max-w-full truncate text-[10px] sm:text-xs font-semibold tracking-tight whitespace-nowrap text-red-500"
                            >
                              {formatDayAmount(exp, c)}
                            </span>
                          );
                        })}
                      </>
                    ) : hasTx && totals ? (
                      <>
                        {(totals as SingleDayTotals).income > 0 && (
                          <span className="max-w-full truncate text-[10px] sm:text-xs font-semibold tracking-tight whitespace-nowrap text-blue-500">
                            {formatDayAmount((totals as SingleDayTotals).income, displayCurrency)}
                          </span>
                        )}
                        {(totals as SingleDayTotals).expense > 0 && (
                          <span className="max-w-full truncate text-[10px] sm:text-xs font-semibold tracking-tight whitespace-nowrap text-red-500">
                            {formatDayAmount((totals as SingleDayTotals).expense, displayCurrency)}
                          </span>
                        )}
                      </>
                    ) : null}
                  </div>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
