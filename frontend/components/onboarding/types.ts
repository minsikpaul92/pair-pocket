import type { AppLocale } from "@/i18n/locales";
import type { BankCountry } from "@/lib/banks";
import { HOME_COUNTRY, countryForCurrency } from "@/lib/locale-countries";
import {
  addMonthsToDateKey,
  amountToInput,
  formatSharesInput,
  monthsBetweenDates,
  resolveAccountCountry,
  type Currency,
  type DefaultRole,
  type FinancialAccount,
  type FinancialAccountKind,
  type StockHolding,
  type Subscription,
} from "@/lib/api";

export type Step = 0 | 1 | 2 | 3 | 4;

export type DraftAccount = {
  key: string;
  /** Set after the draft was created on the server (prevents duplicates on Continue). */
  serverId?: string;
  name: string;
  kind: FinancialAccountKind;
  currency: Currency;
  country: BankCountry;
  opening_balance: string;
  institution: string;
  last_four: string;
  account_number: string;
  is_default_expense: boolean;
  is_default_credit: boolean;
  is_default_investment: boolean;
  /** Server default roles this wizard does not manage (e.g. income). */
  other_roles?: DefaultRole[];
};

export type DraftSub = {
  key: string;
  serverId?: string;
  name: string;
  amount: string;
  currency: Currency;
  url?: string;
  billing_day: string;
  sub_kind: "subscription" | "installment" | "fixed";
  cycle: "monthly" | "yearly";
  start_date: string;
  end_date: string;
  promo_enabled: boolean;
  promo_amount: string;
  promo_end_date: string;
  regular_amount: string;
  category: string;
  sub_category: string;
  merchant: string;
  total_installments: string;
  account_id: string;
};

export type DraftHolding = {
  key: string;
  serverId?: string;
  ticker: string;
  name: string;
  shares: string;
  avg_price: string;
  currency: Currency;
  account_id: string;
};

export const FIXED_BILL_OPTIONS = [
  {
    id: "rent",
    category: "주거/통신",
    sub_category: "월세/모기지",
  },
  {
    id: "internet",
    category: "주거/통신",
    sub_category: "인터넷",
  },
  {
    id: "mobile",
    category: "주거/통신",
    sub_category: "휴대폰",
  },
  {
    id: "utilities",
    category: "주거/통신",
    sub_category: "관리비/공과금",
  },
  {
    id: "academy",
    category: "교육",
    sub_category: "학원/교육",
  },
] as const;

export type FixedBillOption = (typeof FIXED_BILL_OPTIONS)[number];

export const DEFAULT_FIXED_CATEGORY = FIXED_BILL_OPTIONS[0].category;
export const DEFAULT_FIXED_RENT_SUB_CATEGORY = FIXED_BILL_OPTIONS[0].sub_category;
export const DEFAULT_FIXED_UTILITIES_SUB_CATEGORY = FIXED_BILL_OPTIONS[3].sub_category;
export const DEFAULT_SUB_CATEGORY = "문화/취미";
export const DEFAULT_SUB_SUB_CATEGORY = "정기 구독";

export const STEP_STORAGE_KEY = "pairpocket_onboarding_step";
export const LOCALES_STORAGE_KEY = "pairpocket_onboarding_locales";
export const ACCOUNTS_STORAGE_KEY = "pairpocket_onboarding_accounts";
export const SUBS_STORAGE_KEY = "pairpocket_onboarding_subs";
export const HOLDINGS_STORAGE_KEY = "pairpocket_onboarding_holdings";
export const COUNTRIES_STORAGE_KEY = "pairpocket_onboarding_countries";
export const DEFAULT_COUNTRY_STORAGE_KEY = "pairpocket_onboarding_default_country";
export const BASICS_SUBSTEP_STORAGE_KEY = "pairpocket_onboarding_basics_substep";

export const ONBOARDING_CARD_CLASS =
  "card-inset border border-gray-200/70 dark:border-white/[0.14] p-5";
export const ONBOARDING_ITEM_CARD_CLASS =
  "card-inset border border-gray-200/70 dark:border-white/[0.14] p-4";
export const ONBOARDING_INPUT_CLASS =
  "w-full min-h-11 rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900/60 px-3.5 py-2.5 text-base sm:text-sm text-gray-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500";
export const ONBOARDING_DROPDOWN_CLASS =
  "w-full min-h-11 rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900/60 px-3.5 py-2.5 text-base sm:text-sm text-gray-900 dark:text-white flex items-center justify-between text-left focus:outline-hidden focus:ring-2 focus:ring-blue-500";
export const ONBOARDING_DASHED_BTN_CLASS =
  "pressable flex w-full min-h-12 items-center justify-center gap-2 rounded-card border border-dashed border-gray-300 dark:border-white/18 bg-white/60 dark:bg-gray-800/40 px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-200 hover:border-blue-400 dark:hover:border-blue-400/60 whitespace-nowrap";
export const ONBOARDING_PRIMARY_BTN_CLASS =
  "pressable btn-raised inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-blue-600/20 dark:border-blue-400/25 bg-blue-500 hover:bg-blue-600 active:bg-blue-700 disabled:opacity-50 px-4 py-3 text-sm font-semibold text-white whitespace-nowrap";
export const ONBOARDING_SECONDARY_BTN_CLASS =
  "pressable btn-raised inline-flex min-h-12 items-center justify-center gap-1.5 rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/80 disabled:opacity-50 px-4 py-3 text-sm font-semibold text-gray-800 dark:text-gray-100 whitespace-nowrap";

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function todayDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function newKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The one default role the wizard's checkbox controls for a draft account. */
export function managedRole(a: Pick<DraftAccount, "kind">): DefaultRole {
  if (a.kind === "investment") return "brokerage";
  if (a.kind === "credit_card") return "card";
  return "bank";
}

export function draftDefaultRoles(a: DraftAccount): DefaultRole[] {
  const role = managedRole(a);
  const on =
    role === "brokerage"
      ? a.is_default_investment
      : role === "card"
        ? a.is_default_credit
        : a.is_default_expense;
  return [
    ...(a.other_roles ?? []).filter((r) => r !== role),
    ...(on ? [role] : []),
  ];
}

export function defaultBrokerId(list: FinancialAccount[]): string {
  const brokers = list.filter((a) => a.kind === "investment" && a.is_active);
  return (
    brokers.find((a) => a.default_roles.includes("brokerage"))?.id ||
    brokers[0]?.id ||
    ""
  );
}

export function emptyDraftSub(
  start: string,
  currency: Currency = "CAD",
  accountId = ""
): DraftSub {
  return {
    key: newKey(),
    name: "",
    amount: "",
    currency,
    billing_day: "1",
    sub_kind: "subscription",
    cycle: "monthly",
    start_date: start,
    end_date: "",
    promo_enabled: false,
    promo_amount: "",
    promo_end_date: "",
    regular_amount: "",
    category: DEFAULT_SUB_CATEGORY,
    sub_category: DEFAULT_SUB_SUB_CATEGORY,
    merchant: "",
    total_installments: "",
    account_id: accountId,
  };
}

export function preferredPaymentAccountId(
  list: FinancialAccount[],
  currency?: Currency
): string {
  const scoped = currency ? list.filter((a) => a.currency === currency) : list;
  const pool = scoped.length ? scoped : list;
  return (
    pool.find((a) => a.default_roles.includes("card"))?.id ||
    pool.find((a) => a.default_roles.includes("bank"))?.id ||
    pool.find((a) => a.kind === "credit_card")?.id ||
    pool.find((a) => a.kind !== "investment")?.id ||
    pool[0]?.id ||
    ""
  );
}

export function matchesBrokerCountry(
  acc: FinancialAccount,
  country: BankCountry
): boolean {
  const resolved = resolveAccountCountry(acc);
  if (resolved) return resolved === country;
  const fromCurrency = countryForCurrency(acc.currency);
  if (fromCurrency) return fromCurrency === country;
  // USD (and other) without country: show on both tabs.
  return true;
}

/** Accept ISO or common dotted/slash dates from AI screenshots. */
export function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return "";
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dotted = s.match(/^(\d{4})[./](\d{1,2})[./](\d{1,2})/);
  if (dotted) {
    return `${dotted[1]}-${dotted[2].padStart(2, "0")}-${dotted[3].padStart(2, "0")}`;
  }
  return "";
}

export function parseDayKey(iso?: string | null): Date | null {
  const raw = normalizeIsoDate(iso);
  if (!raw) return null;
  const [y, m, d] = raw.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function installmentTotalFromDates(start: string, end: string): string {
  if (!start || !end) return "";
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (![sy, sm, sd, ey, em, ed].every(Number.isFinite)) return "";
  const s = new Date(sy, sm - 1, sd);
  const e = new Date(ey, em - 1, ed);
  if (e < s) return "";
  return String(monthsBetweenDates(s, e) + 1);
}

export function installmentEndFromTotal(
  start: string,
  totalRaw: string
): string {
  const total = Number(totalRaw);
  if (!start || !Number.isFinite(total) || total < 1) return "";
  return addMonthsToDateKey(start, total - 1);
}

/** Current installment round as of today (1-based, capped at total). */
export function installmentCurrentRound(
  start: string,
  totalRaw: string
): number | null {
  const total = Number(totalRaw);
  if (!start || !Number.isFinite(total) || total < 1) return null;
  const [y, m] = start.split("-").map(Number);
  if (![y, m].every(Number.isFinite)) return null;
  const startMonth = new Date(y, m - 1, 1);
  const now = new Date();
  const view = new Date(now.getFullYear(), now.getMonth(), 1);
  if (view < startMonth) return 1;
  return Math.min(monthsBetweenDates(startMonth, view) + 1, total);
}

export function syncInstallmentFields(
  draft: DraftSub,
  changed: "start_date" | "end_date" | "total_installments"
): DraftSub {
  if (draft.sub_kind !== "installment") return draft;
  if (changed === "end_date" && draft.start_date && draft.end_date) {
    const total = installmentTotalFromDates(draft.start_date, draft.end_date);
    return total ? { ...draft, total_installments: total } : draft;
  }
  if (
    changed === "total_installments" &&
    draft.start_date &&
    draft.total_installments
  ) {
    const end = installmentEndFromTotal(
      draft.start_date,
      draft.total_installments
    );
    return end ? { ...draft, end_date: end } : draft;
  }
  if (changed === "start_date" && draft.start_date) {
    if (draft.total_installments) {
      const end = installmentEndFromTotal(
        draft.start_date,
        draft.total_installments
      );
      return end ? { ...draft, end_date: end } : draft;
    }
    if (draft.end_date) {
      const total = installmentTotalFromDates(draft.start_date, draft.end_date);
      return total ? { ...draft, total_installments: total } : draft;
    }
  }
  return draft;
}

export function billingStartDate(
  base: string,
  dayRaw: string,
  fallbackStartDate: string
): string {
  const day = Math.min(28, Math.max(1, Number(dayRaw) || 1));
  const parts = (base || fallbackStartDate || todayISO()).split("-");
  if (parts.length < 3) {
    return `${todayISO().slice(0, 8)}${String(day).padStart(2, "0")}`;
  }
  return `${parts[0]}-${parts[1]}-${String(day).padStart(2, "0")}`;
}

export function toIsoDateTime(dateKey: string): string {
  const key = dateKey.slice(0, 10);
  return key.includes("T") ? dateKey : `${key}T00:00:00`;
}

export function readStoredStep(): Step | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(STEP_STORAGE_KEY);
  if (raw == null) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 4) return null;
  return n as Step;
}

export function writeStoredStep(step: Step) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(STEP_STORAGE_KEY, String(step));
}

export function clearStoredStep() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(STEP_STORAGE_KEY);
}

export function readStoredLocales(): AppLocale[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(LOCALES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as string[];
    if (!Array.isArray(parsed) || !parsed.length) return null;
    return parsed.slice(0, 2) as AppLocale[];
  } catch {
    return null;
  }
}

export function writeStoredLocales(locales: AppLocale[]) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(
    LOCALES_STORAGE_KEY,
    JSON.stringify(locales.slice(0, 2))
  );
}

export function clearStoredLocales() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(LOCALES_STORAGE_KEY);
}

export function readJsonSession<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJsonSession(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(key, JSON.stringify(value));
}

export function clearDraftStorage() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(ACCOUNTS_STORAGE_KEY);
  sessionStorage.removeItem(SUBS_STORAGE_KEY);
  sessionStorage.removeItem(HOLDINGS_STORAGE_KEY);
  sessionStorage.removeItem(COUNTRIES_STORAGE_KEY);
  sessionStorage.removeItem(DEFAULT_COUNTRY_STORAGE_KEY);
  sessionStorage.removeItem(BASICS_SUBSTEP_STORAGE_KEY);
}

export function clearAllOnboardingStorage() {
  clearStoredStep();
  clearStoredLocales();
  clearDraftStorage();
}

export function accountToDraft(acc: FinancialAccount): DraftAccount {
  const resolved = resolveAccountCountry(acc);
  const country: BankCountry =
    resolved ?? countryForCurrency(acc.currency) ?? HOME_COUNTRY;
  return {
    key: acc.id,
    serverId: acc.id,
    name: acc.nickname?.trim() || acc.name,
    kind: acc.kind,
    currency: acc.currency,
    country,
    opening_balance: amountToInput(acc.opening_balance, acc.currency),
    institution: acc.institution || "",
    last_four: acc.last_four || "",
    account_number: acc.account_number || "",
    is_default_expense: acc.default_roles.includes("bank"),
    is_default_credit: acc.default_roles.includes("card"),
    is_default_investment: acc.default_roles.includes("brokerage"),
    other_roles: acc.default_roles.filter((r) => r !== managedRole(acc)),
  };
}

export function subscriptionToDraft(s: Subscription): DraftSub {
  const start = (s.installment_start_date || s.start_date || "").slice(0, 10);
  const day = start.slice(8, 10) || "1";
  const isFixed = Boolean(s.is_fixed_bill);
  const isInstallment = s.cycle === "installment";
  return {
    key: s.id,
    serverId: s.id,
    name: s.name,
    amount: amountToInput(s.amount, s.currency),
    currency: s.currency,
    billing_day: String(Number(day) || 1),
    sub_kind: isFixed ? "fixed" : isInstallment ? "installment" : "subscription",
    cycle: s.cycle === "yearly" ? "yearly" : "monthly",
    start_date: start,
    end_date: s.end_date ? s.end_date.slice(0, 10) : "",
    promo_enabled: s.promo_amount != null,
    promo_amount:
      s.promo_amount != null ? amountToInput(s.promo_amount, s.currency) : "",
    promo_end_date: s.promo_end_date ? s.promo_end_date.slice(0, 10) : "",
    regular_amount: amountToInput(s.amount, s.currency),
    category: s.category,
    sub_category: s.sub_category,
    merchant: s.merchant || "",
    total_installments: s.total_installments
      ? String(s.total_installments)
      : "",
    account_id: s.account_id,
  };
}

export function holdingToDraft(h: StockHolding): DraftHolding {
  return {
    key: h.id,
    serverId: h.id,
    ticker: h.ticker,
    name: h.name,
    shares: formatSharesInput(String(h.shares)),
    avg_price: amountToInput(h.avg_price, h.currency as Currency),
    currency: h.currency as Currency,
    account_id: h.account_id,
  };
}
