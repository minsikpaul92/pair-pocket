"use client";

import { Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import BankPicker from "@/components/BankPicker";
import OnboardingScreenshotScan from "@/components/OnboardingScreenshotScan";
import {
  ACCOUNT_KIND_KEYS,
  DefaultRole,
  AccountType,
  Currency,
  FinancialAccount,
  FinancialAccountKind,
  NewFinancialAccount,
  OnboardingParseResult,
  TransactionType,
  addInstitution,
  applicableDefaultRoles,
  createAccount,
  deleteAccount,
  fetchUserSettings,
  formatAmountInput,
  maskAccountNumber,
  normalizeLastFour,
  parseAmountInput,
  removeInstitution,
  updateAccount,
} from "@/lib/api";
import type { BankCountry } from "@/lib/banks";
import { translateError } from "@/lib/errors";
import { useEscapeKey } from "@/lib/useEscapeKey";

interface Props {
  currency: Currency;
  accountType?: AccountType;
  preferredType: TransactionType;
  account?: FinancialAccount | null;
  /** Prefill kind when creating (e.g. investment for brokerage). */
  initialKind?: FinancialAccountKind;
  /** Canada/Korea tab for brokerage filtering. */
  country?: BankCountry | null;
  onClose: () => void;
  onCreated: (account: FinancialAccount) => void;
  onUpdated?: (account: FinancialAccount) => void;
  onDeleted?: (accountId: string) => void;
}

const KINDS: FinancialAccountKind[] = [
  "checking",
  "credit_card",
  "savings",
  "investment",
  "cash",
];

export default function AccountRegisterModal({
  currency,
  accountType = "personal",
  preferredType,
  account = null,
  initialKind,
  country = null,
  onClose,
  onCreated,
  onUpdated,
  onDeleted,
}: Props) {
  const isEdit = Boolean(account);
  const t = useTranslations("account");
  const tKinds = useTranslations("accountKinds");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const titleId = useId();
  useEscapeKey(onClose);

  const [name, setName] = useState(account?.name ?? "");
  const [nickname, setNickname] = useState(account?.nickname ?? "");
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>(account?.currency ?? currency);
  const [kind, setKind] = useState<FinancialAccountKind>(
    account?.kind ??
      initialKind ??
      (preferredType === "expense" ? "credit_card" : "checking")
  );
  const [openingBalance, setOpeningBalance] = useState(
    account
      ? formatAmountInput(String(account.opening_balance), account.currency)
      : "0"
  );
  const [lastFour, setLastFour] = useState(account?.last_four ?? "");
  const [accountNumber, setAccountNumber] = useState(
    account?.account_number ?? ""
  );
  const [institution, setInstitution] = useState<string>(
    account?.institution ?? ""
  );
  const [customInstitutions, setCustomInstitutions] = useState<string[]>([]);
  // New accounts claim empty default slots on the server automatically;
  // checked roles also take over slots another account holds.
  const [defaultRoles, setDefaultRoles] = useState<Set<DefaultRole>>(
    () => new Set(account?.default_roles ?? [])
  );
  const [isActive, setIsActive] = useState(account?.is_active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiHint, setAiHint] = useState<string | null>(null);

  const isCreditCard = kind === "credit_card";
  const isCash = kind === "cash";
  const isInvestment = kind === "investment";
  const displayCurrency = account?.currency ?? selectedCurrency;
  const scanStep = isInvestment || initialKind === "investment" ? "brokerage" : "assets";
  const roleOptions = applicableDefaultRoles({ kind, currency: displayCurrency });
  const selectedRoles = roleOptions.filter((role) => defaultRoles.has(role));

  function toggleRole(role: DefaultRole, on: boolean) {
    setDefaultRoles((prev) => {
      const next = new Set(prev);
      if (on) next.add(role);
      else next.delete(role);
      return next;
    });
  }

  useEffect(() => {
    fetchUserSettings()
      .then((s) => {
        setCustomInstitutions(s.institutions || []);
      })
      .catch(() => {
        setCustomInstitutions([]);
      });
  }, []);

  function applyAiParse(result: OnboardingParseResult) {
    const accounts = result.data.accounts || [];
    const brokerage = result.data.brokerage;
    const first =
      accounts[0] ||
      (brokerage
        ? {
            name: brokerage.name,
            currency: brokerage.currency,
            kind: "investment",
            opening_balance: brokerage.cash_balance,
          }
        : null);
    if (!first) {
      setAiHint(t("aiEmpty"));
      return;
    }
    if (first.name) setName(String(first.name));
    if (first.institution) setInstitution(String(first.institution));
    const cur = String(first.currency || "").toUpperCase();
    if (cur === "CAD" || cur === "KRW" || cur === "USD") {
      setSelectedCurrency(cur);
    }
    const kindRaw = String(first.kind || "").toLowerCase();
    if (
      kindRaw === "checking" ||
      kindRaw === "savings" ||
      kindRaw === "credit_card" ||
      kindRaw === "investment" ||
      kindRaw === "cash"
    ) {
      setKind(kindRaw);
    }
    if (first.opening_balance != null) {
      const balCur =
        cur === "CAD" || cur === "KRW" || cur === "USD"
          ? cur
          : selectedCurrency;
      setOpeningBalance(
        formatAmountInput(String(first.opening_balance), balCur)
      );
    }
    if (first.last_four) setLastFour(String(first.last_four).slice(-4));
    if (first.account_number) setAccountNumber(String(first.account_number));
    setAiHint(
      accounts.length > 1 ? t("aiFilledMany", { count: accounts.length }) : t("aiFilled")
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setError(tErrors("accountNameRequired"));
      return;
    }

    const balance = parseAmountInput(openingBalance);
    if (Number.isNaN(balance)) {
      setError(tErrors("invalidBalance"));
      return;
    }

    const nick = nickname.trim();
    const maskedAccount =
      isCash || isCreditCard ? null : maskAccountNumber(accountNumber);
    const cardLastFour = isCreditCard ? normalizeLastFour(lastFour) : null;
    setSubmitting(true);
    try {
      if (isEdit && account) {
        const updated = await updateAccount(account.id, {
          name: trimmed,
          nickname: nick || null,
          opening_balance: balance,
          institution: isCash ? null : institution || null,
          last_four: cardLastFour,
          account_number: maskedAccount,
          default_roles: selectedRoles,
          is_active: isActive,
        });
        onUpdated?.(updated);
        onCreated(updated);
        return;
      }

      const payload: NewFinancialAccount = {
        name: trimmed,
        nickname: nick || null,
        kind,
        currency: selectedCurrency,
        account_type: accountType,
        country: country ?? undefined,
        opening_balance: balance,
        institution: isCash ? null : institution || null,
        last_four: cardLastFour,
        account_number: maskedAccount,
        default_roles: selectedRoles.length ? selectedRoles : undefined,
      };

      const created = await createAccount(payload);
      onCreated(created);
    } catch (err) {
      setError(translateError(err, tErrors, "registerFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-110 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full sm:max-w-md bg-white dark:bg-gray-900 rounded-t-sheet sm:rounded-sheet shadow-xl p-5 max-h-[90dvh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 id={titleId} className="text-lg font-bold tracking-tight">
              {isEdit ? t("editTitle") : t("registerTitle")}
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {displayCurrency} ·{" "}
              {preferredType === "expense"
                ? t("defaultForExpense")
                : t("defaultForIncome")}{" "}
              {t("defaultSettingHint")}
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!isEdit && (
            <div className="space-y-2">
              <OnboardingScreenshotScan
                step={scanStep}
                disabled={submitting}
                onParsed={applyAiParse}
              />
              {aiHint && (
                <p className="text-xs text-blue-600 dark:text-blue-400">{aiHint}</p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {tCommon("name")}
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                preferredType === "expense"
                  ? t("namePlaceholderExpense")
                  : t("namePlaceholderIncome")
              }
              className="input-field"
              autoFocus
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {t("nickname")}
            </label>
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t("nicknamePlaceholder")}
              className="input-field"
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {t("nicknameHint")}
            </p>
          </div>

          {!isEdit && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {tCommon("currency")}
              </label>
              <div
                role="group"
                aria-label={tCommon("currency")}
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    { value: "KRW", label: "KRW (₩)" },
                    { value: "CAD", label: "CAD (C$)" },
                    { value: "USD", label: "USD ($)" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={selectedCurrency === c.value}
                    onClick={() => setSelectedCurrency(c.value)}
                    className={`rounded-xl px-2.5 py-2.5 text-sm font-medium transition-colors ${
                      selectedCurrency === c.value
                        ? "bg-blue-500 text-white"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {t("type")}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={isEdit}
                  onClick={() => {
                    setKind(k);
                    if (k === "cash") setInstitution("");
                  }}
                  className={`rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    kind === k
                      ? "bg-blue-500 text-white"
                      : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                  } ${isEdit ? "opacity-60 cursor-not-allowed" : ""}`}
                >
                  {tKinds(ACCOUNT_KIND_KEYS[k])}
                </button>
              ))}
            </div>
          </div>

          <div className={isCash ? "space-y-3" : "grid grid-cols-2 gap-3"}>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("currentBalance")}
              </label>
              <input
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) =>
                  setOpeningBalance(
                    formatAmountInput(e.target.value, displayCurrency)
                  )
                }
                className="input-field"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {isCreditCard
                  ? t("cardDebt")
                  : isInvestment
                    ? t("investmentCashOnly")
                    : t("accountBalance")}
              </p>
            </div>
            {!isCash && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {isCreditCard ? t("lastFour") : t("accountNumber")}
              </label>
              {isCreditCard ? (
                <>
                  <input
                    value={lastFour}
                    onChange={(e) =>
                      setLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    placeholder="1234"
                    className="input-field"
                    inputMode="numeric"
                    maxLength={4}
                  />
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("lastFourHint")}
                  </p>
                </>
              ) : (
                <>
                  <input
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    onBlur={() =>
                      setAccountNumber((v) => maskAccountNumber(v) || "")
                    }
                    placeholder={t("accountNumberPlaceholder")}
                    className="input-field"
                  />
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("accountNumberHint")}
                  </p>
                </>
              )}
            </div>
            )}
          </div>

          {!isCash && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("institution")}
              </label>
              <BankPicker
                value={institution}
                onChange={setInstitution}
                country={country ?? "ALL"}
                customInstitutions={customInstitutions}
                onAddCustom={async (n) => {
                  const next = await addInstitution(n);
                  setCustomInstitutions(next);
                  return next;
                }}
                onRemoveCustom={async (n) => {
                  const next = await removeInstitution(n);
                  setCustomInstitutions(next);
                  return next;
                }}
              />
            </div>
          )}

          {roleOptions.length > 0 && (
            <fieldset className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-4 py-3 space-y-2">
              <legend className="sr-only">{t("defaultRolesTitle")}</legend>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                {t("defaultRolesTitle")}
              </p>
              {roleOptions.map((role) => (
                <label key={role} className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defaultRoles.has(role)}
                    onChange={(e) => toggleRole(role, e.target.checked)}
                    className="h-4 w-4 rounded-sm border-gray-300 text-blue-500 focus:ring-blue-500"
                  />
                  <span className="text-sm">{t(`defaultRole.${role}`)}</span>
                </label>
              ))}
              {!isEdit && (
                <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                  {t("defaultRolesAutoHint")}
                </p>
              )}
            </fieldset>
          )}

          {isEdit && (
            <label className="flex items-center gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={!isActive}
                onChange={(e) => setIsActive(!e.target.checked)}
                className="h-4 w-4 rounded-sm border-gray-300 text-blue-500 focus:ring-blue-500"
              />
              <span className="text-sm">{t("deactivate")}</span>
            </label>
          )}

          {error && (
            <p className="text-sm text-red-500" role="alert">
              {error}
            </p>
          )}

          {isEdit && (
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={async () => {
                  if (!account?.id) return;
                  if (!window.confirm(t("confirmDelete"))) return;
                  setSubmitting(true);
                  try {
                    await deleteAccount(account.id);
                    onDeleted?.(account.id);
                    onClose();
                  } catch (err: unknown) {
                    setError(translateError(err, t));
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                {t("deleteButton")}
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full disabled:opacity-50"
          >
            {submitting
              ? t("registering")
              : isEdit
                ? t("saveChanges")
                : t("register")}
          </button>
        </form>
      </div>
    </div>
  );
}
