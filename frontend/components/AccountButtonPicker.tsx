"use client";

import { Check, Plus, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";

import { ACCOUNT_NONE } from "@/components/AccountSelect";
import { FinancialAccount, accountLabel } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Props {
  accounts: FinancialAccount[];
  value: string;
  onChange: (accountId: string) => void;
  onRegister?: () => void;
  disabled?: boolean;
  allowNone?: boolean;
  noneLabel?: string;
  filterAccounts?: (account: FinancialAccount) => boolean;
  disabledIds?: string[];
  showLedgerBadge?: boolean;
  ariaLabel?: string;
  emptyText?: string;
}

export default function AccountButtonPicker({
  accounts,
  value,
  onChange,
  onRegister,
  disabled = false,
  allowNone = false,
  noneLabel,
  filterAccounts,
  disabledIds,
  showLedgerBadge = false,
  ariaLabel,
  emptyText,
}: Props) {
  const t = useTranslations("account");
  const tCommon = useTranslations("common");

  const visible = filterAccounts ? accounts.filter(filterAccounts) : accounts;

  return (
    <div className="space-y-2">
      <div
        role="group"
        aria-label={ariaLabel}
        className="grid grid-cols-2 gap-2"
      >
        {allowNone && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={value === ACCOUNT_NONE}
            onClick={() => onChange(ACCOUNT_NONE)}
            className={cn(
              "pressable btn-raised flex min-h-[44px] items-center justify-between gap-1.5 rounded-control border px-3 py-2 text-left text-xs sm:text-[13px] font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 disabled:opacity-50 dark:focus-visible:ring-offset-gray-900",
              value === ACCOUNT_NONE
                ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/40 dark:bg-blue-500"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            )}
          >
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <Wallet
                className={cn(
                  "h-3.5 w-3.5 shrink-0",
                  value === ACCOUNT_NONE
                    ? "text-white"
                    : "text-gray-500 dark:text-gray-400"
                )}
                aria-hidden="true"
              />
              <span className="truncate">{noneLabel ?? t("noneCash")}</span>
            </span>
            {value === ACCOUNT_NONE && (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        )}

        {visible.map((acc) => {
          const isSelected = value === acc.id;
          const isShared = acc.account_type === "shared";
          const isItemDisabled =
            disabled || Boolean(disabledIds?.includes(acc.id));
          return (
            <button
              key={acc.id}
              type="button"
              disabled={isItemDisabled}
              aria-pressed={isSelected}
              onClick={() => {
                if (!isItemDisabled) onChange(acc.id);
              }}
              className={cn(
                "pressable btn-raised flex min-h-[44px] items-center justify-between gap-1.5 rounded-control border px-3 py-2 text-left text-xs sm:text-[13px] font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 disabled:opacity-45 disabled:cursor-not-allowed dark:focus-visible:ring-offset-gray-900",
                isSelected
                  ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/40 dark:bg-blue-500"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
              )}
            >
              <span className="min-w-0 flex-1 truncate">{accountLabel(acc)}</span>
              <span className="flex shrink-0 items-center gap-1">
                {showLedgerBadge && (
                  <span
                    className={cn(
                      "rounded-pill px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap",
                      isSelected
                        ? "bg-white/20 text-white"
                        : isShared
                          ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                          : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
                    )}
                  >
                    {isShared ? t("ledgerShared") : t("ledgerPersonal")}
                  </span>
                )}
                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
              </span>
            </button>
          );
        })}

        {onRegister && (
          <button
            type="button"
            disabled={disabled}
            onClick={onRegister}
            className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-dashed border-gray-300 bg-gray-50/70 px-3 py-2 text-xs sm:text-[13px] font-semibold whitespace-nowrap text-blue-600 transition-colors hover:bg-blue-50/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 disabled:opacity-50 dark:border-white/20 dark:bg-gray-800/50 dark:text-blue-400 dark:hover:bg-blue-950/30 dark:focus-visible:ring-offset-gray-900"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{tCommon("add")}</span>
          </button>
        )}
      </div>

      {visible.length === 0 && !allowNone && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {emptyText ?? t("noAccounts")}
        </p>
      )}
    </div>
  );
}
