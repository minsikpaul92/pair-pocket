import { ApiError } from "@/lib/errors";
import { dayKey } from "./date";
import type { BankCountry } from "./banks";
import {
  cacheCategoryPickerMode,
  isCategoryPickerMode,
  type CategoryPickerMode,
} from "./category-picker-mode";

export type { CategoryPickerMode };

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

const TOKEN_KEY = "pairpocket_token";

export const EXPENSE_CATEGORY_INVESTMENT = "투자/저축";
export const TRANSFER_CATEGORY = "자산 이동/카드";
export const TRANSFER_CATEGORY_LEGACY = "자산 이동";
export const TRANSFER_SUB_CARD_REPAYMENT = "카드 대금 상환";
export const TRANSFER_SUB_ACCOUNT_TRANSFER = "내 계좌 이동";
export const TRANSFER_SUB_ACCOUNT_TRANSFER_LEGACY = "계좌 이체";
export const TRANSFER_SUB_INVESTMENT_FUNDING = "투자 계좌 입금";
export const TRANSFER_SUB_SHARED_FUNDING = "공용 계좌 입금";
export const TRANSFER_SUB_SHARED_WITHDRAWAL = "개인 계좌로 인출";
/** No longer offered; kept so rows saved with it still count as cashflow. */
const TRANSFER_SUB_ETRANSFER_LEGACY = "e-Transfer/계좌이체";
export const INCOME_CATEGORY_SETTLEMENT = "정산";
/** Stored value. Shown to users as 정산/환급 through the message files. */
export const SUB_CATEGORY_SETTLEMENT = "N빵 정산/환급";
/** Stored value for expense refunds linked via settles_expense_id. */
export const SUB_CATEGORY_REFUND = "환불";

const CASHFLOW_TRANSFER_SUBS = new Set([
  TRANSFER_SUB_SHARED_FUNDING,
  TRANSFER_SUB_SHARED_WITHDRAWAL,
  TRANSFER_SUB_ETRANSFER_LEGACY,
]);

/** (sending ledger, receiving ledger) of personal ↔ shared transfers. */
const PAIRED_TRANSFER_LEDGERS: Record<string, ["personal" | "shared", "personal" | "shared"]> = {
  [TRANSFER_SUB_SHARED_FUNDING]: ["personal", "shared"],
  [TRANSFER_SUB_SHARED_WITHDRAWAL]: ["shared", "personal"],
};

export function pairedTransferLedgers(
  subCategory: string
): ["personal" | "shared", "personal" | "shared"] | null {
  return PAIRED_TRANSFER_LEDGERS[normalizeTransferSubCategory(subCategory)] ?? null;
}

export function normalizeTransferCategory(category: string): string {
  return category === TRANSFER_CATEGORY_LEGACY ? TRANSFER_CATEGORY : category;
}

export function normalizeTransferSubCategory(subCategory: string): string {
  return subCategory === TRANSFER_SUB_ACCOUNT_TRANSFER_LEGACY
    ? TRANSFER_SUB_ACCOUNT_TRANSFER
    : subCategory;
}

export function isCashflowTransferSub(subCategory: string): boolean {
  return CASHFLOW_TRANSFER_SUBS.has(normalizeTransferSubCategory(subCategory));
}

export function isSharedFundingSub(subCategory: string): boolean {
  return (
    normalizeTransferSubCategory(subCategory) === TRANSFER_SUB_SHARED_FUNDING
  );
}

/** Internal balance-only moves (grey / excluded from cashflow totals). */
export function isTransferTransaction(tx: {
  kind?: TransactionKind | null;
  category: string;
  sub_category?: string | null;
}): boolean {
  const cat = normalizeTransferCategory(tx.category);
  const isTransferCat =
    cat === TRANSFER_CATEGORY || tx.category === TRANSFER_CATEGORY_LEGACY;
  if (!isTransferCat && tx.kind !== "transfer") return false;
  if (tx.sub_category && isCashflowTransferSub(tx.sub_category)) return false;
  return (
    tx.kind === "transfer" ||
    isTransferCat
  );
}

export function isSettlementTransaction(tx: {
  category: string;
  sub_category?: string | null;
}): boolean {
  return (
    tx.category === INCOME_CATEGORY_SETTLEMENT &&
    tx.sub_category === SUB_CATEGORY_SETTLEMENT
  );
}

export function isRefundIncome(tx: {
  type?: TransactionType;
  category: string;
  sub_category?: string | null;
}): boolean {
  return (
    (tx.type === undefined || tx.type === "income") &&
    tx.category === INCOME_CATEGORY_SETTLEMENT &&
    tx.sub_category === SUB_CATEGORY_REFUND
  );
}

/** Internal transfers, settlements, and refunds: excluded from income/expense totals. */
export function isNonCashflowTransaction(tx: {
  kind?: TransactionKind | null;
  type?: TransactionType;
  category: string;
  sub_category?: string | null;
}): boolean {
  return (
    isTransferTransaction(tx) ||
    isSettlementTransaction(tx) ||
    isRefundIncome(tx)
  );
}

/** Personal ↔ shared transfers (공용 계좌 입금, 개인 계좌로 인출). */
export function isLedgerTransferTransaction(tx: {
  category: string;
  sub_category?: string | null;
}): boolean {
  return (
    normalizeTransferCategory(tx.category) === TRANSFER_CATEGORY &&
    pairedTransferLedgers(tx.sub_category ?? "") !== null
  );
}

/**
 * Entries the list shows under the Settle/Move tab instead of Expense or
 * Income. Only the list uses this; dashboard and stats numbers are unchanged.
 */
export function isMoveTransaction(tx: {
  kind?: TransactionKind | null;
  category: string;
  sub_category?: string | null;
  pair_kind?: string | null;
}): boolean {
  return (
    isNonCashflowTransaction(tx) ||
    isLedgerTransferTransaction(tx) ||
    tx.pair_kind === "settlement"
  );
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

export interface CurrentUser {
  id: string;
  google_id: string;
  email: string;
  name: string;
  picture: string | null;
  shared_group_id: string | null;
  terms_accepted: boolean;
  /** A try-it-out account with sample data, deleted after 7 days. */
  is_guest: boolean;
}

/**
 * Session routes go through this app's own origin (rewritten to the API in
 * next.config.js) so the HttpOnly refresh cookie is first-party.
 */
const SESSION_BASE = "/api/auth";

/** Fired when the session can no longer be renewed and sign-in is required. */
export const SESSION_EXPIRED_EVENT = "pairpocket:session-expired";

/** Store a new access token. Returns false when the server reports no session. */
async function requestSession(path: string, init: RequestInit = {}): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(`${SESSION_BASE}${path}`, {
      method: "POST",
      credentials: "same-origin",
      ...init,
    });
  } catch {
    throw new ApiError("network");
  }
  if (res.ok) {
    setToken(((await res.json()) as { access_token: string }).access_token);
    return true;
  }
  if ([401, 403, 404, 409].includes(res.status)) return false;
  throw new ApiError("serverUnavailable");
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Renew the access token with the refresh cookie. Concurrent callers share one
 * request, and tabs take turns so they do not rotate the same cookie at once.
 */
export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const staleToken = getToken();
  const renew = async (): Promise<boolean> => {
    const current = getToken();
    if (current && current !== staleToken) return true; // another tab renewed
    return requestSession("/refresh");
  };
  const locked: Promise<boolean> =
    typeof navigator !== "undefined" && navigator.locks
      ? // request() resolves with the callback's awaited result.
        (navigator.locks.request(
          "pairpocket-session-refresh",
          renew
        ) as unknown as Promise<boolean>)
      : renew();
  const inFlight = locked.finally(() => {
    refreshInFlight = null;
  });
  refreshInFlight = inFlight;
  return inFlight;
}

function expireSession(): void {
  clearToken();
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

async function sendWithToken(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    return await fetch(url, { ...init, headers });
  } catch {
    throw new ApiError("network");
  }
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get("Retry-After");
  if (!raw) return undefined;
  const seconds = Number.parseInt(raw, 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/**
 * fetch() with the access token. On 401 it renews the session once and
 * retries; if renewal fails the session is over. Network and server failures
 * throw ApiError("network" | "serverUnavailable") and keep the session.
 * HTTP 429 throws ApiError("tooManyRequests") directly so callers show a
 * translated rate-limit message.
 */
async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response | null = null;
  if (getToken()) {
    res = await sendWithToken(url, init);
    if (res.status !== 401) {
      if (res.status === 429) {
        throw new ApiError("tooManyRequests", parseRetryAfter(res));
      }
      return res;
    }
  }
  if (await refreshSession()) {
    res = await sendWithToken(url, init);
    if (res.status !== 401) {
      if (res.status === 429) {
        throw new ApiError("tooManyRequests", parseRetryAfter(res));
      }
      return res;
    }
  }
  expireSession();
  return res ?? new Response(null, { status: 401 });
}

/** Exchange the OAuth callback's one-time code for a session. */
export function completeSignIn(code: string): Promise<boolean> {
  return requestSession("/session", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

/**
 * Finish a first sign-in: the account is created only now, after the user
 * agreed. False when the pending sign-up expired.
 */
export async function signUp(token: string): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(`${SESSION_BASE}/signup`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, agree: true }),
    });
  } catch {
    throw new ApiError("network");
  }
  if (res.status === 401) return false;
  if (!res.ok) throw new ApiError("serverUnavailable");
  return completeSignIn(((await res.json()) as { code: string }).code);
}

/** Tokens issued before renewable sessions carry no session id (`sid`). */
function isLegacyToken(token: string): boolean {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return !("sid" in JSON.parse(atob(payload)));
  } catch {
    return false;
  }
}

/** Move a pre-session 7-day sign-in onto a renewable session, best effort. */
async function upgradeLegacySession(): Promise<void> {
  const token = getToken();
  if (!token || !isLegacyToken(token)) return;
  await requestSession("/session/upgrade", {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => false);
}

/** Record that the signed-in user agreed to the current terms. */
export async function acceptTerms(): Promise<void> {
  const res = await apiFetch(`${SESSION_BASE}/terms`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("acceptTerms");
}

export async function signOut(): Promise<void> {
  try {
    await fetch(`${SESSION_BASE}/logout`, {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Signing out locally still ends this browser's use of the token.
  }
  clearToken();
}

/**
 * The signed-in user, or null when there is no session. Network and server
 * failures throw so callers can offer a retry instead of the sign-in screen.
 */
export async function fetchCurrentUser(): Promise<CurrentUser | null> {
  const res = await apiFetch(`${API_BASE_URL}/api/auth/me`);
  if (res.status === 401) return null;
  if (!res.ok) throw new ApiError("serverUnavailable");
  const user = (await res.json()) as CurrentUser;
  await upgradeLegacySession();
  return user;
}

export const loginUrl = `${API_BASE_URL}/api/auth/login`;

/** Start a guest account with sample data in `locale` and sign in to it. */
export async function startGuest(locale: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${SESSION_BASE}/guest`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale }),
    });
  } catch {
    throw new ApiError("network");
  }
  if (!res.ok) await readApiError(res, "generic");
  const ok = await completeSignIn(((await res.json()) as { code: string }).code);
  if (!ok) throw new ApiError("generic");
}

/** Built-in test account; only the staging API offers these. */
export interface TestAccount {
  id: string;
  name: string;
  locale: string;
}

/** Test accounts, or null when this deployment has test login turned off. */
export async function fetchTestAccounts(): Promise<TestAccount[] | null> {
  try {
    const res = await fetch(`${SESSION_BASE}/test-login`, {
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    return ((await res.json()) as { accounts: TestAccount[] }).accounts;
  } catch {
    return null;
  }
}

async function postTestLogin(path: string, body: object): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${SESSION_BASE}/test-login${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network");
  }
  if (!res.ok) {
    throw new ApiError(
      res.status === 401 || res.status === 422 ? "testLoginFailed" : "generic"
    );
  }
  return res;
}

/**
 * One-time login code for a test account, redeemed by the auth callback page.
 * `ready`: an account that is not set up yet starts with onboarding done.
 */
export async function signInTestAccount(
  account: string,
  password: string,
  ready: boolean
): Promise<string> {
  const res = await postTestLogin("", { account, password, ready });
  return ((await res.json()) as { code: string }).code;
}

/** How test accounts start after a reset. */
export type TestResetPreset = "empty" | "couples" | "demo";

/**
 * Delete every test account and its data. "couples" then recreates Tester 1+2
 * and 3+4 as linked couples with default accounts, onboarding done. With
 * "empty" and an `account`, only that account is deleted.
 */
export async function resetTestAccounts(
  password: string,
  preset: TestResetPreset,
  account?: string
): Promise<void> {
  await postTestLogin("/reset", { password, preset, account });
}

export type Currency = "KRW" | "CAD" | "USD";
export type LedgerScope = Currency | "ALL";
export type TransactionType = "income" | "expense";
export type AccountType = "shared" | "personal";
export type FinancialAccountKind =
  | "checking"
  | "savings"
  | "credit_card"
  | "investment"
  | "cash";
export type TransactionKind = "normal" | "transfer";

export type AccountCountry = "CA" | "KR";

export interface FinancialAccount {
  id: string;
  owner_id: string;
  name: string;
  nickname: string | null;
  kind: FinancialAccountKind;
  currency: Currency;
  account_type: AccountType;
  /** Canada vs Korea registration tab. Null on legacy rows. */
  country: AccountCountry | null;
  opening_balance: number;
  is_liability: boolean;
  /** Default slots this account holds (server-managed). */
  default_roles: DefaultRole[];
  is_active: boolean;
  institution: string | null;
  last_four: string | null;
  account_number: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewFinancialAccount {
  name: string;
  nickname?: string | null;
  kind: FinancialAccountKind;
  currency: Currency;
  account_type?: AccountType;
  country?: AccountCountry | null;
  opening_balance?: number;
  /** Slots to claim; omit to let the server fill only empty slots. */
  default_roles?: DefaultRole[];
  institution?: string | null;
  last_four?: string | null;
  account_number?: string | null;
}

export const ACCOUNT_KIND_KEYS: Record<FinancialAccountKind, string> = {
  checking: "checking",
  savings: "savings",
  credit_card: "credit_card",
  investment: "investment",
  cash: "cash",
};

/** The expense a settlement entry pays back. */
export interface SettlementOrigin {
  id: string;
  date: string;
  amount: number;
  currency: Currency;
  account_type: AccountType;
  category: string;
  sub_category: string;
  merchant: string;
}

export interface Transaction {
  id: string;
  /** "settlement" for the two entries of a settlement paid across ledgers. */
  pair_kind?: string | null;
  /** On settlement entries: the expense being settled, when the user may see it. */
  origin?: SettlementOrigin | null;
  date: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  account_type: AccountType;
  category: string;
  sub_category: string;
  merchant: string;
  institution: string | null;
  settles_expense_id: string | null;
  account_id?: string | null;
  counter_account_id?: string | null;
  linked_transaction_id?: string | null;
  kind?: TransactionKind;
  owner_id: string;
  settled_amount?: number;
  refunded_amount?: number;
  effective_amount?: number;
  subscription_billing_cycle?: BillingCycle | null;
  subscription_id?: string | null;
  is_stock_trade?: boolean;
  trade_type?: "buy" | "sell";
  ticker?: string;
  shares?: number;
  price?: number;
  fee?: number;
  items?: TransactionItem[];
  tip_amount?: number | null;
  tip_percent?: number | null;
  subtotal?: number | null;
  tax_amount?: number | null;
  note?: string | null;
}

export interface TransactionItem {
  name: string;
  standardized_name?: string | null;
  quantity: number;
  unit?: string | null;
  unit_price: number;
  total_price: number;
}

export interface NewTransaction {
  date: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  account_type: AccountType;
  category: string;
  sub_category: string;
  merchant: string;
  institution?: string | null;
  settles_expense_id?: string | null;
  account_id?: string | null;
  counter_account_id?: string | null;
  linked_transaction_id?: string | null;
  kind?: TransactionKind;
  is_stock_trade?: boolean;
  trade_type?: "buy" | "sell";
  ticker?: string;
  shares?: number;
  price?: number;
  fee?: number;
  items?: TransactionItem[];
  tip_amount?: number | null;
  tip_percent?: number | null;
  subtotal?: number | null;
  tax_amount?: number | null;
  note?: string | null;
}

export interface CategoryGroup {
  category: string;
  sub_categories: string[];
}

export interface CategoryPresets {
  expense: CategoryGroup[];
  income: CategoryGroup[];
}

export interface StatsSummary {
  total_income: number;
  total_expense: number;
  investment_savings_total: number;
  settlement_refund_total: number;
  adjusted_expense: number;
  pure_consumption: number;
  net_cashflow: number;
  breakdown_by_category: { category: string; amount: number }[];
  expense_breakdown_by_category?: { category: string; amount: number }[];
  expense_breakdown_by_sub_category?: {
    category: string;
    sub_category: string;
    amount: number;
  }[];
  breakdown_by_sub_category: { label: string; amount: number }[];
  breakdown_by_merchant_effective?: { merchant: string; amount: number }[];
  settlement_details?: {
    expense_id: string;
    merchant: string;
    original_amount: number;
    settled_amount: number;
    effective_amount: number;
  }[];
}

function authHeaders(): HeadersInit {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface TransactionFilters {
  currency?: Currency;
  month?: string;
  /** Inclusive YYYY-MM-DD range; use instead of month. */
  start?: string;
  end?: string;
  accountType?: AccountType;
  type?: TransactionType;
  category?: string;
  sub_category?: string;
  merchant?: string;
  institution?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function fetchTransactions(
  filters: TransactionFilters = {}
): Promise<Transaction[]> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  if (filters.currency) params.set("currency", filters.currency);
  if (filters.month) params.set("month", filters.month);
  if (filters.start) params.set("start", filters.start);
  if (filters.end) params.set("end", filters.end);
  if (filters.type) params.set("type", filters.type);
  if (filters.category) params.set("category", filters.category);
  if (filters.sub_category) params.set("sub_category", filters.sub_category);
  if (filters.merchant) params.set("merchant", filters.merchant);
  if (filters.institution) params.set("institution", filters.institution);
  if (filters.q) params.set("q", filters.q);
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));
  if (filters.offset !== undefined) params.set("offset", String(filters.offset));

  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchTransactions");
  return (await res.json()) as Transaction[];
}

/** Fetch and merge CAD + KRW transactions for the ALL ledger view. */
export async function fetchAllTransactions(
  filters: Omit<TransactionFilters, "currency"> = {}
): Promise<Transaction[]> {
  const [cad, krw] = await Promise.all([
    fetchTransactions({ ...filters, currency: "CAD" }),
    fetchTransactions({ ...filters, currency: "KRW" }),
  ]);
  return [...cad, ...krw].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

/** Expense amount after settlements (for calendar/list display). */
export function effectiveExpenseAmount(tx: Transaction): number {
  if (tx.type !== "expense") return tx.amount;
  return tx.effective_amount ?? tx.amount;
}

export function hasSettlement(tx: Transaction): boolean {
  return (
    tx.type === "expense" &&
    (tx.settled_amount ?? 0) > 0 &&
    (tx.effective_amount ?? tx.amount) < tx.amount
  );
}

export function hasRefund(tx: Transaction): boolean {
  return (
    tx.type === "expense" &&
    (tx.refunded_amount ?? 0) > 0 &&
    (tx.effective_amount ?? tx.amount) < tx.amount
  );
}

export function hasExpenseOffset(tx: Transaction): boolean {
  return (
    tx.type === "expense" &&
    ((tx.settled_amount ?? 0) > 0 || (tx.refunded_amount ?? 0) > 0) &&
    (tx.effective_amount ?? tx.amount) < tx.amount
  );
}

export type ExpenseOffsetStamp =
  | "settled_full"
  | "settled_partial"
  | "refunded_full"
  | "refunded_partial"
  | "mixed_full"
  | "mixed_partial";

/** Stamp for the list: distinguishes settled, refunded, and mixed offset expenses. */
export function expenseOffsetStamp(tx: Transaction): ExpenseOffsetStamp | null {
  if (!hasExpenseOffset(tx)) return null;
  const settled = (tx.settled_amount ?? 0) > 0;
  const refunded = (tx.refunded_amount ?? 0) > 0;
  const full = (tx.effective_amount ?? tx.amount) <= 0.005;
  if (settled && refunded) return full ? "mixed_full" : "mixed_partial";
  if (refunded) return full ? "refunded_full" : "refunded_partial";
  return full ? "settled_full" : "settled_partial";
}

/** Stamp for the list: "full" when nothing is left to pay, "partial" when some of it was settled. */
export function settlementStamp(tx: Transaction): "full" | "partial" | null {
  if (!hasSettlement(tx)) return null;
  return (tx.effective_amount ?? tx.amount) <= 0.005 ? "full" : "partial";
}

export async function fetchCategoryPresets(): Promise<CategoryPresets> {
  const res = await apiFetch(`${API_BASE_URL}/api/categories`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchCategories");
  return (await res.json()) as CategoryPresets;
}

export async function addCustomCategory(
  type: TransactionType,
  category: string
): Promise<CategoryPresets> {
  const res = await apiFetch(`${API_BASE_URL}/api/categories/category`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ type, category }),
  });
  if (!res.ok) throw new ApiError("addCategory");
  return (await res.json()) as CategoryPresets;
}

export async function addCustomSubCategory(
  type: TransactionType,
  category: string,
  sub_category: string
): Promise<CategoryPresets> {
  const res = await apiFetch(`${API_BASE_URL}/api/categories/sub-category`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ type, category, sub_category }),
  });
  if (!res.ok) throw new ApiError("addSubCategory");
  return (await res.json()) as CategoryPresets;
}

export async function addInstitution(name: string): Promise<string[]> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/institutions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new ApiError("addInstitution");
  const data = await res.json();
  return data.institutions as string[];
}

export async function removeInstitution(name: string): Promise<string[]> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/settings/institutions?name=${encodeURIComponent(name)}`,
    {
      method: "DELETE",
      headers: authHeaders(),
    }
  );
  if (!res.ok) throw new ApiError("removeInstitution");
  const data = await res.json();
  return data.institutions as string[];
}

export interface UserSettings {
  merchants: string[];
  institutions: string[];
  custom_categories: {
    expense: Record<string, string[]>;
    income: Record<string, string[]>;
  };
  category_colors: Record<string, string>;
  expense_ratio_hidden_categories: string[];
  has_gemini_key?: boolean;
  has_effective_gemini_key?: boolean;
  partner_has_gemini_key?: boolean;
  partner_using_my_key?: boolean;
  using_partner_key?: boolean;
  share_gemini_api_key?: boolean;
  preferred_locale?: string | null;
  preferred_locales?: string[];
  /** Countries whose ledgers are shown; Canada is always first. */
  enabled_countries?: BankCountry[];
  /** Country opened first and preselected for new entries. */
  default_country?: BankCountry;
  ledger_start_date?: string | null;
  shared_ledger_start_date?: string | null;
  ledger_start_date_locked?: boolean;
  onboarding_personal_completed?: boolean;
  onboarding_personal_step?: number;
  tutorial?: TutorialProgress;
  budgets?: Partial<Record<AccountType, Partial<Record<"CAD" | "KRW", number>>>>;
  /** Months (YYYY-MM) that start without last month's overspend deducted. */
  budget_carry_skipped?: Partial<Record<AccountType, string[]>>;
  dashboard_layout?: DashboardLayout;
  dashboard_layouts?: Partial<Record<LedgerScope, DashboardLayout>>;
  spending_excluded_categories?: string[];
  /** Account ids left out of the budget; null/absent = savings accounts. */
  spending_excluded_accounts?: string[] | null;
  sales_tax_province?: string;
  category_picker_mode?: CategoryPickerMode;
}

export interface UserSettingsPatch {
  category_picker_mode?: CategoryPickerMode;
}

export interface DashboardLayout {
  order: string[];
  hidden: string[];
  sizes?: Record<string, "half" | "full">;
  /** Account kinds the balance card does not offer; absent or empty = all. */
  balance_hidden_kinds?: BalanceHiddenKind[];
}

export type BalanceHiddenKind = "savings" | "investment" | "cash";

/** Preferred UI languages from settings (primary first). */
export function preferredLocalesList(
  settings: Pick<UserSettings, "preferred_locales" | "preferred_locale"> | null | undefined
): string[] {
  if (!settings) return [];
  if (settings.preferred_locales?.length) {
    return settings.preferred_locales.slice(0, 2);
  }
  if (settings.preferred_locale) return [settings.preferred_locale];
  return [];
}

/** KO/EN chrome toggle only when the user opted into 2 languages at onboarding. */
export function shouldShowLocaleToggle(
  settings: Pick<UserSettings, "preferred_locales" | "preferred_locale"> | null | undefined
): boolean {
  return preferredLocalesList(settings).length >= 1;
}

export async function fetchUserSettings(): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchUserSettings");
  const data = (await res.json()) as UserSettings;
  if (isCategoryPickerMode(data.category_picker_mode)) {
    cacheCategoryPickerMode(data.category_picker_mode);
  }
  return {
    ...data,
    category_colors: data.category_colors ?? {},
    expense_ratio_hidden_categories: data.expense_ratio_hidden_categories ?? [],
  };
}

export async function updateUserSettings(
  patch: UserSettingsPatch
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new ApiError("updateUserSettings");
  const data = (await res.json()) as UserSettings;
  if (isCategoryPickerMode(data.category_picker_mode)) {
    cacheCategoryPickerMode(data.category_picker_mode);
  }
  return {
    ...data,
    category_colors: data.category_colors ?? {},
    expense_ratio_hidden_categories: data.expense_ratio_hidden_categories ?? [],
  };
}

export async function setCategoryColor(
  category: string,
  color: string
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/category-colors`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ category, color }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body && typeof body.detail === "string") throw new Error(body.detail);
    throw new ApiError("setCategoryColor");
  }
  const data = (await res.json()) as UserSettings;
  return {
    ...data,
    category_colors: data.category_colors ?? {},
    expense_ratio_hidden_categories: data.expense_ratio_hidden_categories ?? [],
  };
}

/** Hidden expense-ratio entry for one sub-category (matches the backend format). */
export function hiddenSubKey(category: string, subCategory: string): string {
  return `${category} › ${subCategory}`;
}

/** Entries are a category, or one sub-category written with `hiddenSubKey`. */
export function isSpendingExcluded(
  excluded: readonly string[],
  category: string,
  subCategory: string | null | undefined
): boolean {
  return (
    excluded.includes(normalizeTransferCategory(category)) ||
    excluded.includes(hiddenSubKey(category, subCategory ?? ""))
  );
}

export async function setExpenseRatioHiddenCategories(
  categories: string[]
): Promise<UserSettings> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/settings/expense-ratio-hidden-categories`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ categories }),
    }
  );
  if (!res.ok) throw new ApiError("setExpenseRatioHiddenCategories");
  const data = (await res.json()) as UserSettings;
  return {
    ...data,
    category_colors: data.category_colors ?? {},
    expense_ratio_hidden_categories: data.expense_ratio_hidden_categories ?? [],
  };
}

export async function setSalesTaxProvince(
  province: string
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/sales-tax-province`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ province }),
  });
  if (!res.ok) throw new ApiError("setSalesTaxProvince");
  const data = (await res.json()) as UserSettings;
  return {
    ...data,
    category_colors: data.category_colors ?? {},
    expense_ratio_hidden_categories: data.expense_ratio_hidden_categories ?? [],
  };
}

export async function fetchSubCategories(
  type: TransactionType,
  category: string
): Promise<string[]> {
  const params = new URLSearchParams({ type, category });
  const res = await apiFetch(
    `${API_BASE_URL}/api/categories/sub-categories?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as string[];
}

export async function fetchMerchantSuggestions(
  category: string,
  currency: Currency,
  subCategory?: string,
  accountType: AccountType = "personal"
): Promise<string[]> {
  const params = new URLSearchParams({
    category,
    currency,
    account_type: accountType,
  });
  if (subCategory) params.set("sub_category", subCategory);
  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions/merchants?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as string[];
}

export async function fetchAllMerchants(
  accountType: AccountType = "personal"
): Promise<string[]> {
  const params = new URLSearchParams({ account_type: accountType });
  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions/merchants/all?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as string[];
}

export async function lookupMerchant(
  name: string,
  accountType: AccountType = "personal"
): Promise<{ found: boolean; category?: string; sub_category?: string }> {
  if (!name.trim()) return { found: false };
  const params = new URLSearchParams({ name: name.trim(), account_type: accountType });
  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions/merchants/lookup?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return { found: false };
  return await res.json();
}

export async function fetchInstitutionSuggestions(
  currency: Currency,
  subCategory?: string
): Promise<string[]> {
  const params = new URLSearchParams({ currency });
  if (subCategory) params.set("sub_category", subCategory);
  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions/institutions?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as string[];
}

export interface SettleableExpense {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  settled_amount: number;
  refunded_amount?: number;
  remaining_amount: number;
  category: string;
  sub_category: string;
  /** Ledger the expense is in; set by the entry form when it lists both ledgers. */
  account_type?: AccountType;
}

export async function fetchSettleableExpenses(
  currency: Currency,
  excludeSettlementId?: string,
  accountType: AccountType = "personal"
): Promise<SettleableExpense[]> {
  const params = new URLSearchParams({
    currency,
    account_type: accountType,
  });
  if (excludeSettlementId) {
    params.set("exclude_settlement_id", excludeSettlementId);
  }
  const res = await apiFetch(
    `${API_BASE_URL}/api/transactions/settleable?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as SettleableExpense[];
}

export interface StatsFilters {
  currency?: Currency;
  month?: string;
  /** Inclusive YYYY-MM-DD range; use instead of month. */
  start?: string;
  end?: string;
  accountType?: AccountType;
  category?: string;
  sub_category?: string;
  merchant?: string;
  institution?: string;
  /** Expense categories left out of every expense figure. */
  excludeCategories?: string[];
  /** Leave out spending from the accounts the user excluded (budget view). */
  applyAccountExclusions?: boolean;
}

export async function fetchStatsSummary(
  filters: StatsFilters = {}
): Promise<StatsSummary> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  if (filters.currency) params.set("currency", filters.currency);
  if (filters.month) params.set("month", filters.month);
  if (filters.start) params.set("start", filters.start);
  if (filters.end) params.set("end", filters.end);
  if (filters.category) params.set("category", filters.category);
  if (filters.sub_category) params.set("sub_category", filters.sub_category);
  if (filters.merchant) params.set("merchant", filters.merchant);
  if (filters.institution) params.set("institution", filters.institution);
  for (const c of filters.excludeCategories ?? []) {
    params.append("exclude_categories", c);
  }
  if (filters.applyAccountExclusions) {
    params.set("apply_account_exclusions", "true");
  }

  const res = await apiFetch(
    `${API_BASE_URL}/api/stats/summary?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchStats");
  return (await res.json()) as StatsSummary;
}

export interface ExchangeRate {
  cad_krw: number;
  krw_cad: number;
  usd_krw?: number;
  krw_usd?: number;
  usd_cad?: number;
  cad_usd?: number;
  date: string | null;
  stale: boolean;
  source?: string;
}

/** Fallback rates matching backend/app/services/exchange.py when /api/exchange-rate is unavailable. */
export const FALLBACK_EXCHANGE_RATE = {
  cad_krw: 1000,
  krw_cad: 1 / 1000,
  usd_krw: 1350,
  krw_usd: 1 / 1350,
  usd_cad: 1.35,
  cad_usd: 1 / 1.35,
} as const;

/** Convert an amount between CAD, KRW, and USD using live rates with safe fallbacks. */
export function convertCurrency(
  amount: number,
  from: string,
  to: Currency,
  rate: ExchangeRate | null
): number {
  if (from === to || amount === 0) return amount;
  const cadKrw = rate?.cad_krw || FALLBACK_EXCHANGE_RATE.cad_krw;
  const krwCad = rate?.krw_cad || 1 / cadKrw;
  const usdKrw = rate?.usd_krw || FALLBACK_EXCHANGE_RATE.usd_krw;
  const krwUsd = rate?.krw_usd || 1 / usdKrw;
  const usdCad = rate?.usd_cad || FALLBACK_EXCHANGE_RATE.usd_cad;
  const cadUsd = rate?.cad_usd || 1 / usdCad;

  if (to === "CAD") {
    if (from === "KRW") return amount * krwCad;
    if (from === "USD") return amount * usdCad;
  } else if (to === "KRW") {
    if (from === "CAD") return amount * cadKrw;
    if (from === "USD") return amount * usdKrw;
  } else if (to === "USD") {
    if (from === "CAD") return amount * cadUsd;
    if (from === "KRW") return amount * krwUsd;
  }
  return amount;
}

export async function fetchExchangeRate(): Promise<ExchangeRate> {
  const res = await apiFetch(`${API_BASE_URL}/api/exchange-rate`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchExchangeRate");
  return (await res.json()) as ExchangeRate;
}

export interface AccountBalance {
  account_id: string;
  name: string;
  nickname: string | null;
  kind: FinancialAccountKind;
  currency: Currency;
  account_type: AccountType;
  is_liability: boolean;
  balance: number;
  net_worth_contribution: number;
}

export interface NetWorthSummary {
  account_type: AccountType;
  currency: Currency | null;
  total_assets: number;
  total_liabilities: number;
  net_worth: number;
  accounts: AccountBalance[];
}

export async function fetchNetWorth(filters: {
  currency?: Currency;
  accountType?: AccountType;
} = {}): Promise<NetWorthSummary> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  if (filters.currency) params.set("currency", filters.currency);

  const res = await apiFetch(
    `${API_BASE_URL}/api/accounts/net-worth?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchNetWorth");
  return (await res.json()) as NetWorthSummary;
}

async function readApiError(res: Response, fallbackCode: string): Promise<never> {
  if (res.status === 429) {
    throw new ApiError("tooManyRequests", parseRetryAfter(res));
  }
  if (res.status === 413) {
    throw new ApiError("fileTooLarge");
  }
  const body = await res.json().catch(() => null);
  if (body && typeof body.detail === "string") {
    if (body.detail.startsWith("errors.")) {
      throw new ApiError(body.detail.slice("errors.".length));
    }
    throw new Error(body.detail);
  }
  throw new ApiError(fallbackCode);
}

export type BillingCycle =
  | "monthly"
  | "yearly"
  | "every_x_days"
  | "weekly"
  | "biweekly"
  | "installment";
export type SubscriptionStatus =
  | "active"
  | "paused"
  | "cancel_scheduled"
  | "completed"
  | "cancelled";
export type OccurrenceStatus = "pending" | "completed" | "skipped";

export interface Subscription {
  id: string;
  owner_id: string;
  name: string;
  amount: number;
  currency: Currency;
  account_type: AccountType;
  cycle: BillingCycle;
  start_date: string;
  end_date: string | null;
  installment_start_date: string | null;
  total_installments: number | null;
  promo_amount: number | null;
  promo_end_date: string | null;
  promo_reminder_enabled: boolean;
  end_reminder_enabled: boolean;
  is_fixed_bill?: boolean;
  interval_days?: number | null;
  account_id: string;
  counter_account_id?: string | null;
  category: string;
  sub_category: string;
  merchant: string;
  status: SubscriptionStatus;
  next_due_date: string | null;
  completed_installments: number;
  cancel_effective_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewSubscription {
  name: string;
  amount: number;
  currency: Currency;
  account_type?: AccountType;
  cycle: BillingCycle;
  start_date: string;
  next_due_date?: string | null;
  end_date?: string | null;
  installment_start_date?: string | null;
  total_installments?: number | null;
  completed_installments?: number | null;
  promo_amount?: number | null;
  promo_end_date?: string | null;
  promo_reminder_enabled?: boolean;
  end_reminder_enabled?: boolean;
  is_fixed_bill?: boolean;
  interval_days?: number | null;
  account_id: string;
  counter_account_id?: string | null;
  category: string;
  sub_category: string;
  merchant?: string;
}

export interface SubscriptionHistory {
  subscription_id: string;
  start_date: string;
  end_date: string | null;
  months_active: number;
  payment_count: number;
  total_paid: number;
  currency: Currency;
  regular_total: number;
  total_saved: number;
  avg_saved_per_month: number;
}

export interface MonthlySubscriptionSummary {
  month: string;
  subscription_total: Partial<Record<Currency, number>>;
  installment_total: Partial<Record<Currency, number>>;
}

export interface SubscriptionOccurrence {
  id: string;
  subscription_id: string;
  due_date: string;
  amount: number;
  currency: Currency;
  status: OccurrenceStatus;
  transaction_id: string | null;
  subscription_name: string | null;
  subscription_billing_cycle?: BillingCycle | null;
  category?: string | null;
  sub_category?: string | null;
  merchant?: string | null;
}

export async function fetchSubscriptions(filters: {
  currency?: Currency;
  accountType?: AccountType;
  month?: string;
  hideZero?: boolean;
} = {}): Promise<Subscription[]> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  if (filters.currency) params.set("currency", filters.currency);
  if (filters.month) params.set("month", filters.month);
  if (filters.hideZero) params.set("hide_zero", "true");
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchSubscriptions");
  return (await res.json()) as Subscription[];
}

export async function fetchSubscriptionMonthlySummary(filters: {
  month: string;
  currency?: Currency;
  accountType?: AccountType;
}): Promise<MonthlySubscriptionSummary> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  params.set("month", filters.month);
  if (filters.currency) params.set("currency", filters.currency);
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions/summary?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) {
    return { month: filters.month, subscription_total: {}, installment_total: {} };
  }
  return (await res.json()) as MonthlySubscriptionSummary;
}

export async function fetchAllSubscriptionMonthlySummary(
  month: string,
  accountType: AccountType = "personal"
): Promise<MonthlySubscriptionSummary> {
  const [cad, krw] = await Promise.all([
    fetchSubscriptionMonthlySummary({ month, currency: "CAD", accountType }),
    fetchSubscriptionMonthlySummary({ month, currency: "KRW", accountType }),
  ]);
  const subscription_total: Partial<Record<Currency, number>> = {
    CAD: cad.subscription_total.CAD ?? 0,
    KRW: krw.subscription_total.KRW ?? 0,
  };
  const installment_total: Partial<Record<Currency, number>> = {
    CAD: cad.installment_total.CAD ?? 0,
    KRW: krw.installment_total.KRW ?? 0,
  };
  return { month, subscription_total, installment_total };
}

export async function fetchSubscriptionHistory(
  id: string
): Promise<SubscriptionHistory | null> {
  const res = await apiFetch(`${API_BASE_URL}/api/subscriptions/${id}/history`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  return (await res.json()) as SubscriptionHistory;
}

export async function createSubscription(
  payload: NewSubscription
): Promise<Subscription> {
  const res = await apiFetch(`${API_BASE_URL}/api/subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await readApiError(res, "saveSubscription");
  return (await res.json()) as Subscription;
}

export async function updateSubscription(
  id: string,
  payload: Partial<{
    name: string;
    amount: number;
    status: SubscriptionStatus;
    end_date: string | null;
    account_type: AccountType;
    account_id: string;
    counter_account_id: string | null;
    category: string;
    sub_category: string;
    merchant?: string;
    start_date: string;
    installment_start_date: string | null;
    total_installments: number | null;
    completed_installments: number | null;
    cycle: BillingCycle;
    promo_amount: number | null;
    promo_end_date: string | null;
    promo_reminder_enabled?: boolean;
    end_reminder_enabled?: boolean;
    is_fixed_bill?: boolean;
  }>
): Promise<Subscription> {
  const res = await apiFetch(`${API_BASE_URL}/api/subscriptions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await readApiError(res, "updateSubscription");
  return (await res.json()) as Subscription;
}

export async function scheduleSubscriptionCancel(
  id: string
): Promise<Subscription> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions/${id}/schedule-cancel?as_of=${dayKey(new Date())}`,
    { method: "POST", headers: authHeaders() }
  );
  if (!res.ok) throw await readApiError(res, "scheduleSubscriptionCancel");
  return (await res.json()) as Subscription;
}

export async function deleteSubscription(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/subscriptions/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) throw await readApiError(res, "deleteSubscription");
}

export async function fetchPendingOccurrences(filters: {
  month?: string;
  currency?: Currency;
  accountType?: AccountType;
} = {}): Promise<SubscriptionOccurrence[]> {
  const params = pendingQueryParams(filters);
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions/pending?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as SubscriptionOccurrence[];
}

export async function skipSubscriptionOccurrence(
  occurrenceId: string
): Promise<SubscriptionOccurrence> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions/occurrences/${occurrenceId}/skip`,
    { method: "POST", headers: authHeaders() }
  );
  if (!res.ok) throw await readApiError(res, "skipSubscriptionOccurrence");
  return (await res.json()) as SubscriptionOccurrence;
}

export async function syncSubscriptions(
  accountType: AccountType = "personal"
): Promise<number> {
  const params = new URLSearchParams({
    account_type: accountType,
    as_of: dayKey(new Date()),
  });
  const res = await apiFetch(
    `${API_BASE_URL}/api/subscriptions/sync?${params.toString()}`,
    { method: "POST", headers: authHeaders() }
  );
  if (!res.ok) return 0;
  const body = (await res.json()) as { materialized?: number };
  return body.materialized ?? 0;
}

function pendingQueryParams(filters: {
  month?: string;
  currency?: Currency;
  accountType?: AccountType;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  params.set("as_of", dayKey(new Date()));
  if (filters.month) params.set("month", filters.month);
  if (filters.currency) params.set("currency", filters.currency);
  return params;
}

export async function fetchAllPendingOccurrences(filters: {
  month?: string;
  accountType?: AccountType;
} = {}): Promise<SubscriptionOccurrence[]> {
  const [cad, krw] = await Promise.all([
    fetchPendingOccurrences({ ...filters, currency: "CAD" }),
    fetchPendingOccurrences({ ...filters, currency: "KRW" }),
  ]);
  return [...cad, ...krw].sort(
    (a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
  );
}

export async function createTransaction(
  tx: NewTransaction
): Promise<Transaction> {
  const res = await apiFetch(`${API_BASE_URL}/api/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(tx),
  });
  if (!res.ok) {
    throw await readApiError(res, "saveTransaction");
  }
  return (await res.json()) as Transaction;
}

export interface NewCrossSettlement {
  expense_id: string;
  amount: number;
  date: string;
  /** Account in the expense's ledger that receives the money. */
  receive_account_id: string;
  /** Account in the other ledger that pays it. */
  pay_account_id: string;
  note?: string;
}

/** Settle an expense with money from the other ledger (personal ↔ shared). */
export async function createCrossSettlement(
  settlement: NewCrossSettlement
): Promise<Transaction> {
  const res = await apiFetch(`${API_BASE_URL}/api/transactions/cross-settlement`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(settlement),
  });
  if (!res.ok) {
    throw await readApiError(res, "saveTransaction");
  }
  return (await res.json()) as Transaction;
}

export async function updateTransaction(
  id: string,
  tx: NewTransaction
): Promise<Transaction> {
  const res = await apiFetch(`${API_BASE_URL}/api/transactions/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(tx),
  });
  if (!res.ok) {
    throw await readApiError(res, "updateTransaction");
  }
  return (await res.json()) as Transaction;
}

export async function fetchTransaction(id: string): Promise<Transaction> {
  const res = await apiFetch(`${API_BASE_URL}/api/transactions/${id}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw await readApiError(res, "serverUnavailable");
  return (await res.json()) as Transaction;
}

export async function deleteTransaction(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/transactions/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw await readApiError(res, "deleteTransaction");
  }
}

export async function fetchAccounts(filters: {
  currency?: Currency;
  accountType?: AccountType;
  activeOnly?: boolean;
} = {}): Promise<FinancialAccount[]> {
  const params = new URLSearchParams();
  params.set("account_type", filters.accountType ?? "personal");
  if (filters.currency) params.set("currency", filters.currency);
  if (filters.activeOnly === false) params.set("active_only", "false");

  const res = await apiFetch(
    `${API_BASE_URL}/api/accounts?${params.toString()}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchAccounts");
  return (await res.json()) as FinancialAccount[];
}

export async function createAccount(
  payload: NewFinancialAccount
): Promise<FinancialAccount> {
  const res = await apiFetch(`${API_BASE_URL}/api/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      opening_balance: 0,
      account_type: "personal",
      ...payload,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body && typeof body.detail === "string") {
      throw new Error(body.detail);
    }
    throw new ApiError("createAccount");
  }
  return (await res.json()) as FinancialAccount;
}

export async function updateAccount(
  accountId: string,
  payload: Partial<
    Pick<
      FinancialAccount,
      | "name"
      | "nickname"
      | "opening_balance"
      | "default_roles"
      | "is_active"
      | "institution"
      | "last_four"
      | "account_number"
    >
  >
): Promise<FinancialAccount> {
  const res = await apiFetch(`${API_BASE_URL}/api/accounts/${accountId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new ApiError("updateAccount");
  return (await res.json()) as FinancialAccount;
}

export async function deleteAccount(accountId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/accounts/${accountId}`, {
    method: "DELETE",
    headers: { ...authHeaders() },
  });
  if (!res.ok) throw new ApiError("deleteAccount");
}

export type DefaultRole = "bank" | "card" | "income" | "subscription" | "brokerage";
export const DEFAULT_ROLES: DefaultRole[] = [
  "card",
  "bank",
  "income",
  "subscription",
  "brokerage",
];
/** What a form is choosing an account for; the server maps it to slot order. */
export type DefaultPurpose = "expense" | "transfer" | "income" | "subscription" | "stock";

export interface DefaultSlot {
  currency: "CAD" | "KRW";
  role: DefaultRole;
  account_id: string | null;
  status: "set" | "missing" | "invalid";
  eligible_account_ids: string[];
}

export interface ResolvedDefault {
  account_id: string | null;
  source: DefaultRole | "only_option" | null;
  reason: "not_set" | "no_account" | null;
}

export interface AccountDefaults {
  account_type: AccountType;
  slots: DefaultSlot[];
  resolved: Partial<Record<"CAD" | "KRW", Record<DefaultPurpose, ResolvedDefault>>>;
}

export async function fetchAccountDefaults(
  accountType: AccountType
): Promise<AccountDefaults> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/account-defaults?account_type=${accountType}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchAccountDefaults");
  return (await res.json()) as AccountDefaults;
}

export async function setAccountDefault(
  accountType: AccountType,
  currency: "CAD" | "KRW",
  role: DefaultRole,
  accountId: string | null
): Promise<AccountDefaults> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/account-defaults/${accountType}/${currency}/${role}`,
    accountId
      ? {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ account_id: accountId }),
        }
      : { method: "DELETE", headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("setAccountDefault");
  return (await res.json()) as AccountDefaults;
}

/**
 * Account a form should pre-select, or "" when none applies. Only returns ids
 * present in `accounts` so a stale default never selects a hidden account.
 */
export function resolveDefaultAccountId(
  defaults: AccountDefaults | null,
  currency: Currency,
  purpose: DefaultPurpose,
  accounts: FinancialAccount[]
): string {
  if (currency !== "CAD" && currency !== "KRW") return "";
  const id = defaults?.resolved[currency]?.[purpose]?.account_id;
  return id && accounts.some((a) => a.id === id) ? id : "";
}

/** Why no default applies, for an actionable hint ("not_set" | "no_account"). */
export function defaultMissingReason(
  defaults: AccountDefaults | null,
  currency: Currency,
  purpose: DefaultPurpose
): ResolvedDefault["reason"] {
  if (currency !== "CAD" && currency !== "KRW") return null;
  return defaults?.resolved[currency]?.[purpose]?.reason ?? null;
}

/**
 * Slot roles an account could hold, mirroring the server rules. Brokerages
 * follow the country tab; other kinds need a CAD or KRW account.
 */
export function applicableDefaultRoles(account: {
  kind: FinancialAccountKind;
  currency: Currency;
}): DefaultRole[] {
  if (account.kind === "investment") return ["brokerage"];
  if (account.currency !== "CAD" && account.currency !== "KRW") return [];
  return account.kind === "credit_card"
    ? ["card", "subscription"]
    : ["bank", "income", "subscription"];
}

export function accountLabel(account: FinancialAccount): string {
  return account.nickname?.trim() || account.name;
}

/** Name for pickers: credit cards also show their last four digits. */
export function accountPickerLabel(account: FinancialAccount): string {
  const label = accountLabel(account);
  return account.kind === "credit_card" && account.last_four
    ? `${label} ···${account.last_four}`
    : label;
}

/** Keep only last 4 digits for card PAN / display. */
export function normalizeLastFour(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return digits.slice(-4);
}

/**
 * Account numbers are sensitive. Store/display only a masked form ending in last 4.
 * e.g. "123-456-789012" -> "••••9012"
 */
export function maskAccountNumber(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const last4 = digits.slice(-4);
  if (digits.length <= 4) return `••••${last4}`;
  return `••••${last4}`;
}

export function formatAmount(
  amount: number,
  currency: Currency,
  options?: { plainUsd?: boolean }
): string {
  // CAD → $… ; USD → US$… so Canada holdings never look identical.
  // `plainUsd` kept for call-site compat but USD always uses the US$ prefix.
  // Negative amounts use a leading minus (e.g. −$12.34), never $+ or $−.
  void options?.plainUsd;
  const negative = amount < 0;
  const abs = Math.abs(amount);
  let body: string;
  if (currency === "USD") {
    body =
      "US$" +
      abs.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  } else if (currency === "CAD") {
    body =
      "$" +
      abs.toLocaleString("en-CA", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  } else {
    body = new Intl.NumberFormat("ko-KR", {
      style: "currency",
      currency: "KRW",
      maximumFractionDigits: 0,
    }).format(abs);
  }
  return negative ? `\u2212${body}` : body;
}

/** Format a typed amount string with thousands separators (e.g. 12,900). */
export function formatAmountInput(value: string, currency: Currency): string {
  if (currency === "KRW") {
    const digits = value.replace(/\D/g, "");
    if (!digits) return "";
    return Number(digits).toLocaleString("en-US");
  }
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const hasDot = cleaned.includes(".");
  const [intRaw, ...rest] = cleaned.split(".");
  const decimals = rest.join("").slice(0, 2);
  const intFormatted = intRaw
    ? Number(intRaw).toLocaleString("en-US")
    : "0";
  return hasDot ? `${intFormatted}.${decimals}` : intFormatted;
}

/** Share quantities may need more than 2 decimal places (fractional shares). */
export function formatSharesInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const hasDot = cleaned.includes(".");
  const [intRaw, ...rest] = cleaned.split(".");
  const decimals = rest.join("").slice(0, 6);
  const intFormatted = intRaw ? Number(intRaw).toLocaleString("en-US") : "0";
  return hasDot ? `${intFormatted}.${decimals}` : intFormatted;
}

export function parseAmountInput(value: string): number {
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function amountToInput(amount: number, currency: Currency): string {
  if (currency === "KRW") {
    return Math.round(amount).toLocaleString("en-US");
  }
  const fixed = amount.toFixed(2);
  const [intPart, dec] = fixed.split(".");
  const intFormatted = Number(intPart).toLocaleString("en-US");
  return `${intFormatted}.${dec}`;
}

/** Compact calendar label for pending subscription names on a day. */
const PENDING_NAME_MAX = 10;

function truncatePendingName(name: string, max = PENDING_NAME_MAX): string {
  if (name.length <= max) return name;
  return `${name.slice(0, max)}...`;
}

export function formatPendingLabel(names: string[]): string {
  const cleaned = names.map((n) => n.trim()).filter(Boolean);
  if (cleaned.length === 0) return "";
  const head = truncatePendingName(cleaned[0]);
  if (cleaned.length === 1) return head;
  return `${head} +${cleaned.length - 1}`;
}

export function formatPendingDayLabels(
  items: { currency: Currency; name: string }[],
  scope: LedgerScope
): string[] {
  if (items.length === 0) return [];
  if (scope === "ALL") {
    const cad = items
      .filter((i) => i.currency === "CAD")
      .map((i) => i.name);
    const krw = items
      .filter((i) => i.currency === "KRW")
      .map((i) => i.name);
    const lines: string[] = [];
    const cadLabel = formatPendingLabel(cad);
    const krwLabel = formatPendingLabel(krw);
    if (cadLabel) lines.push(cadLabel);
    if (krwLabel) lines.push(krwLabel);
    return lines;
  }
  return [formatPendingLabel(items.map((i) => i.name))];
}

export function monthsBetweenDates(start: Date, end: Date): number {
  return Math.max(
    0,
    (end.getFullYear() - start.getFullYear()) * 12 +
      (end.getMonth() - start.getMonth())
  );
}

export type SubscriptionDraftType = "subscription" | "installment" | "fixed";

/** What the subscription form is filled with when an entry is handed off or looks like a subscription. */
export interface SubscriptionDraft {
  name: string;
  amount: number;
  currency: Currency;
  accountType: AccountType;
  accountId: string | null;
  category: string;
  subCategory: string;
  /** Day the entry was made; the subscription continues from the next period unless alreadyLogged is false. */
  date: string;
  /** Pre-selected recurring type when handed off from expense entry. */
  subType?: SubscriptionDraftType;
  /** False when switching directly without saving today's expense first. Defaults to true. */
  alreadyLogged?: boolean;
}

/** Saved expense form state when switching to SubscriptionRegisterModal so Back restores everything. */
export interface ExpenseReturnDraft {
  amount: string;
  merchant: string;
  note: string;
  category: string;
  subCategory: string;
  accountId: string;
  currency: Currency;
  accountType: AccountType;
  date: string;
  subtotal: string;
  taxAmount: string;
  tipPercent: string;
  tipAmount: string;
  items: TransactionItem[];
  isTaxChecked: boolean;
}

/** Updated fields returned when going back from SubscriptionRegisterModal to Expense entry. */
export interface SubscriptionBackValues {
  name: string;
  amount: string;
  category: string;
  subCategory: string;
  accountId: string;
  date: string;
}

/** The same day next month, clamped to the end of a shorter month. */
export function sameDayNextMonth(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const last = new Date(y, m + 1, 0).getDate();
  const next = new Date(y, m, Math.min(d, last));
  const nm = String(next.getMonth() + 1).padStart(2, "0");
  const nd = String(next.getDate()).padStart(2, "0");
  return `${next.getFullYear()}-${nm}-${nd}`;
}

export function addMonthsToDateKey(dateKey: string, months: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, m - 1 + months, d);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, "0");
  const nd = String(date.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export {
  isPromoActive,
  subscriptionDisplayAmount,
  subscriptionPromoReferenceDate,
  type PromoSubscriptionLike,
} from "./subscription-promo";

/** Infer listing currency from Yahoo exchange suffix. */
export function inferCurrencyFromTicker(ticker: string): Currency | null {
  const t = ticker.trim().toUpperCase();
  if (t.endsWith(".KS") || t.endsWith(".KQ")) return "KRW";
  if (
    t.endsWith(".TO") ||
    t.endsWith(".V") ||
    t.endsWith(".NE") ||
    t.endsWith(".CN")
  ) {
    return "CAD";
  }
  return null;
}

/** Infer CA/KR tab for legacy accounts without country. */
export function resolveAccountCountry(
  account: Pick<FinancialAccount, "country" | "currency" | "institution" | "name">
): AccountCountry | null {
  if (account.country === "CA" || account.country === "KR") return account.country;
  const hay = `${account.institution || ""} ${account.name || ""}`.toLowerCase();
  if (
    /toss|토스|키움|kiwoom|미래에셋|mirae|삼성증권|한국투자|kb증권|nh투자|나무|shinhan invest|한투/.test(
      hay
    )
  ) {
    return "KR";
  }
  if (
    /wealthsimple|questrade|td direct|rbc direct|cibc investor|national bank direct|interactive brokers/.test(
      hay
    )
  ) {
    return "CA";
  }
  if (account.currency === "KRW") return "KR";
  if (account.currency === "CAD") return "CA";
  return null;
}

/** True when subscription charge is due today or already past (show red). */
export function isSubscriptionDueOrPast(
  dueDate: string,
  asOf: Date = new Date()
): boolean {
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const today = new Date(asOf);
  today.setHours(0, 0, 0, 0);
  return due.getTime() <= today.getTime();
}

export function subscriptionScheduleAmountClass(
  dueDate: string,
  asOf: Date = new Date()
): string {
  return isSubscriptionDueOrPast(dueDate, asOf)
    ? "text-red-500"
    : "text-amber-600 dark:text-amber-400";
}

export function isSubscriptionTransaction(tx: Transaction): boolean {
  return Boolean(tx.subscription_id || tx.subscription_billing_cycle);
}

export interface PendingMonthlyTotals {
  subscription: Partial<Record<Currency, number>>;
  installment: Partial<Record<Currency, number>>;
}

export function pendingMonthlyTotals(
  pending: SubscriptionOccurrence[]
): PendingMonthlyTotals {
  const subscription: Partial<Record<Currency, number>> = {};
  const installment: Partial<Record<Currency, number>> = {};
  for (const occ of pending) {
    const bucket =
      occ.subscription_billing_cycle === "installment" ? installment : subscription;
    bucket[occ.currency] = (bucket[occ.currency] ?? 0) + occ.amount;
  }
  return { subscription, installment };
}

export function categoriesForType(
  presets: CategoryPresets,
  type: TransactionType
): string[] {
  const groups = type === "expense" ? presets.expense : presets.income;
  return groups.map((g) => g.category);
}

export function subCategoriesFor(
  presets: CategoryPresets,
  type: TransactionType,
  category: string
): string[] {
  const groups = type === "expense" ? presets.expense : presets.income;
  return groups.find((g) => g.category === category)?.sub_categories ?? [];
}

export interface PartnerSummary {
  id: string;
  email: string;
  name: string;
  picture: string | null;
  /** When the two of you linked (ISO). Missing right after accepting. */
  connected_at?: string | null;
}

export interface InvitationOut {
  id: string;
  invitee_email: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  created_at: string;
  expires_at: string;
  email_sent?: boolean;
  accept_url?: string | null;
  shared_ledger_start_date?: string | null;
}

export interface InvitationMe {
  shared_group_id: string | null;
  partner: PartnerSummary | null;
  pending_invite: InvitationOut | null;
}

export async function fetchInvitationMe(): Promise<InvitationMe> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations/me`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchInvitationMe");
  return (await res.json()) as InvitationMe;
}

export async function createInvitation(
  inviteeEmail: string,
  sharedLedgerStartDate: string
): Promise<InvitationOut> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      invitee_email: inviteeEmail,
      shared_ledger_start_date: sharedLedgerStartDate,
    }),
  });
  if (!res.ok) await readApiError(res, "createInvitation");
  return (await res.json()) as InvitationOut;
}

export async function acceptInvitation(token: string): Promise<InvitationMe> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations/accept`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body && typeof body.detail === "string") {
      throw new Error(body.detail);
    }
    throw new ApiError("acceptInvitation");
  }
  return (await res.json()) as InvitationMe;
}

export async function revokePendingInvitation(): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations/pending`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body && typeof body.detail === "string") {
      throw new Error(body.detail);
    }
    throw new ApiError("revokePendingInvitation");
  }
}

/** Guests link with a demo partner instead of inviting someone. */
export async function linkDemoPartner(): Promise<InvitationMe> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations/demo-partner`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) await readApiError(res, "generic");
  return (await res.json()) as InvitationMe;
}

export async function unlinkPartnership(): Promise<InvitationMe> {
  const res = await apiFetch(`${API_BASE_URL}/api/invitations/partnership`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body && typeof body.detail === "string") {
      throw new Error(body.detail);
    }
    throw new ApiError("unlinkPartnership");
  }
  return (await res.json()) as InvitationMe;
}

// STOCKS PORTFOLIO API IMPLEMENTATION

export interface StockHolding {
  id: string;
  account_id: string;
  account_name: string;
  institution: string;
  account_country?: AccountCountry | null;
  ticker: string;
  name: string;
  shares: number;
  avg_price: number;
  price: number;
  prev_close: number;
  currency: string;
  invested: number;
  valuation: number;
  profit: number;
  yield: number;
  daily_change: number;
  daily_change_percent: number;
  updated_at: string;
}

export interface StockHoldingCreate {
  account_id: string;
  ticker: string;
  name: string;
  avg_price: number;
  shares: number;
  currency: Currency;
}

export interface StockHoldingUpdate {
  avg_price?: number;
  shares?: number;
}

export interface StockSummary {
  display_currency: Currency;
  total_invested: number;
  total_valuation: number;
  total_profit: number;
  total_yield: number;
  cash_balances: {
    account_id: string;
    name: string;
    institution: string;
    balance: number;
    currency: Currency;
  }[];
}

export interface StockSearchResult {
  ticker: string;
  name: string;
  exchange: string;
  quote_type: string;
}

export interface MarketIndexQuote {
  id: string;
  symbol: string;
  price: number;
  prev_close: number;
  change_percent: number;
  currency: string;
}

export async function fetchMarketIndices(): Promise<MarketIndexQuote[]> {
  const res = await apiFetch(`${API_BASE_URL}/api/stocks/market-indices`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchMarketIndices");
  const data = (await res.json()) as { indices: MarketIndexQuote[] };
  return data.indices ?? [];
}

export async function searchStocks(query: string): Promise<StockSearchResult[]> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/stocks/search?q=${encodeURIComponent(query)}`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  return (await res.json()) as StockSearchResult[];
}

export async function fetchStockHoldings(
  accountType: AccountType = "personal"
): Promise<StockHolding[]> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/stocks/holdings?account_type=${accountType}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new ApiError("fetchStockHoldings");
  return (await res.json()) as StockHolding[];
}

export async function createStockHolding(
  payload: StockHoldingCreate
): Promise<any> {
  const res = await apiFetch(`${API_BASE_URL}/api/stocks/holdings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await readApiError(res, "createStockHolding");
  return await res.json();
}

export async function updateStockHolding(
  id: string,
  payload: StockHoldingUpdate
): Promise<any> {
  const res = await apiFetch(`${API_BASE_URL}/api/stocks/holdings/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await readApiError(res, "updateStockHolding");
  return await res.json();
}

export async function deleteStockHolding(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/stocks/holdings/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) throw await readApiError(res, "deleteStockHolding");
}

export async function fetchStockSummary(
  accountType: AccountType = "personal",
  displayCurrency: Currency = "CAD",
  accountId?: string
): Promise<StockSummary> {
  let url = `${API_BASE_URL}/api/stocks/summary?account_type=${accountType}&display_currency=${displayCurrency}`;
  if (accountId) {
    url += `&account_id=${accountId}`;
  }
  const res = await apiFetch(url, { headers: authHeaders() });
  if (!res.ok) throw new ApiError("fetchStockSummary");
  return (await res.json()) as StockSummary;
}

export interface ParsedTransaction {
  /** The scan history entry this came from, to link the saved transaction to it. */
  log_id?: string;
  date: string;
  amount: number;
  currency: "CAD" | "KRW" | "USD";
  merchant: string;
  category: string;
  sub_category: string;
  file_name: string;
  items?: TransactionItem[];
  subtotal?: number | null;
  tax_amount?: number | null;
  tip_amount?: number | null;
  tip_percent?: number | null;
  note?: string | null;
  /** Fields two reads of the photo disagreed on; left empty, never computed. */
  blank_fields?: string[];
  is_refund?: boolean;
  /** Same date, amount and merchant as an earlier row of the scan. Kept: it may be a real second purchase. */
  possible_duplicate?: boolean;
}

/** Error codes (in `errors`) for a failed scan, keyed by the server's reason. */
const SCAN_ERROR_CODES: Record<string, string> = {
  quota: "aiQuota",
  no_key: "aiNoKey",
};
const SCAN_CONCURRENCY = 3;

/**
 * Scan one file over the streaming endpoint. The server sends progress right
 * away, so a slow AI answer is not cut off by the host's 30-second limit on
 * the first byte, which the browser would report as a network error.
 */
async function parseOneReceiptOrStatement(
  file: File,
  query: string,
  onFraction?: (fraction: number) => void
): Promise<ParsedTransaction> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch(`${API_BASE_URL}/api/ai/parse-stream?${query}`, {
    method: "POST",
    headers: { ...authHeaders() },
    body: formData,
  });
  if (!res.ok) await readApiError(res, "aiFailed");
  if (!res.body) throw new ApiError("aiFailed");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      throw new ApiError("network");
    }
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const messages = buffer.split("\n\n");
    buffer = messages.pop() || "";
    for (const message of messages) {
      const line = message.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      let payload: {
        event?: string;
        reason?: string;
        result?: ParsedTransaction;
        log_id?: string;
        done?: number;
        total?: number;
      };
      try {
        payload = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (payload.event === "progress" && payload.total) {
        onFraction?.((payload.done ?? 0) / payload.total);
      }
      if (payload.event === "success" && payload.result) {
        onFraction?.(1);
        return { ...payload.result, file_name: file.name, log_id: payload.log_id };
      }
      if (payload.event === "error") {
        throw new ApiError(SCAN_ERROR_CODES[payload.reason ?? ""] ?? "aiFailed");
      }
    }
  }
  // The stream ended without a result: the connection dropped mid-scan.
  throw new ApiError("network");
}

/**
 * Scan receipts or statements, a few files at a time. Files that fail are
 * left out; if every file fails, the first file's error is thrown.
 */
export async function parseReceiptsOrStatements(
  files: File[],
  options?: {
    flowType?: "expense" | "income";
    retryCount?: number;
    forceModel?: string;
    /** Called with 0 to 100 as the files are read. */
    onProgress?: (percent: number) => void;
  }
): Promise<ParsedTransaction[]> {
  const params = new URLSearchParams({
    flow_type: options?.flowType ?? "expense",
    retry_count: String(options?.retryCount ?? 0),
  });
  if (options?.forceModel) params.set("force_model", options.forceModel);
  const query = params.toString();

  const outcomes: PromiseSettledResult<ParsedTransaction>[] = new Array(files.length);
  const fractions = new Array<number>(files.length).fill(0);
  const report = () =>
    options?.onProgress?.((fractions.reduce((a, b) => a + b, 0) / files.length) * 100);
  report();
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const index = next++;
      outcomes[index] = await parseOneReceiptOrStatement(files[index], query, (f) => {
        fractions[index] = f;
        report();
      }).then(
        (value) => ({ status: "fulfilled", value }) as const,
        (reason: unknown) => {
          // A failed file counts as done, so the bar still reaches the end.
          fractions[index] = 1;
          report();
          return { status: "rejected", reason } as const;
        }
      );
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(SCAN_CONCURRENCY, files.length) }, worker)
  );

  const results = outcomes.flatMap((o) => (o.status === "fulfilled" ? [o.value] : []));
  if (results.length === 0 && outcomes.length > 0) {
    throw (outcomes[0] as PromiseRejectedResult).reason;
  }
  return results;
}

export async function parseReceiptItems(
  file: File
): Promise<TransactionItem[]> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch(`${API_BASE_URL}/api/ai/parse-items`, {
    method: "POST",
    headers: { ...authHeaders() },
    body: formData,
  });
  if (!res.ok) await readApiError(res, "aiFailed");
  const data = await res.json();
  return (data.items || []) as TransactionItem[];
}

export async function saveGeminiApiKey(apiKey: string): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/ai`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ api_key: apiKey }),
  });
  if (!res.ok) throw await readApiError(res, "saveApiKey");
  return (await res.json()) as UserSettings;
}

export async function setShareGeminiApiKey(
  share: boolean
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/ai/share`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ share }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to update API key sharing");
  }
  return (await res.json()) as UserSettings;
}

export async function updateLedgerStartDate(
  ledgerStartDate: string,
  kind: "personal" | "shared" = "personal"
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/ledger-start-date`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      ledger_start_date: ledgerStartDate,
      kind,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to update ledger start date");
  }
  return (await res.json()) as UserSettings;
}

export async function updateBudget(payload: {
  kind: AccountType;
  currency: "CAD" | "KRW";
  amount: number;
}): Promise<UserSettings> {
  const res = await fetch(`${API_BASE_URL}/api/settings/budget`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to update budget");
  }
  return (await res.json()) as UserSettings;
}

export async function updateBudgetCarry(payload: {
  kind: AccountType;
  month: string;
  carry: boolean;
}): Promise<UserSettings> {
  const res = await fetch(`${API_BASE_URL}/api/settings/budget-carry`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new ApiError("updateBudgetCarry");
  return (await res.json()) as UserSettings;
}

export async function saveSpendingExclusions(
  categories: string[]
): Promise<UserSettings> {
  const res = await fetch(`${API_BASE_URL}/api/settings/spending-exclusions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ categories }),
  });
  if (!res.ok) throw new ApiError("saveSpendingExclusions");
  return (await res.json()) as UserSettings;
}

export async function saveSpendingAccountExclusions(
  accounts: string[]
): Promise<UserSettings> {
  const res = await fetch(
    `${API_BASE_URL}/api/settings/spending-account-exclusions`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ accounts }),
    }
  );
  if (!res.ok) throw new ApiError("saveSpendingAccountExclusions");
  return (await res.json()) as UserSettings;
}

export async function saveDashboardLayout(
  country: LedgerScope,
  layout: DashboardLayout
): Promise<UserSettings> {
  const res = await fetch(`${API_BASE_URL}/api/settings/dashboard-layout`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ country, ...layout }),
  });
  if (!res.ok) throw new ApiError("saveDashboardLayout");
  return (await res.json()) as UserSettings;
}

export async function saveOnboardingBasics(payload: {
  preferred_locales: string[];
  ledger_start_date: string;
  api_key?: string | null;
  preferred_locale?: string;
  enabled_countries?: BankCountry[];
  default_country?: BankCountry;
}): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/onboarding/basics`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      preferred_locales: payload.preferred_locales,
      preferred_locale: payload.preferred_locales[0] ?? payload.preferred_locale,
      ledger_start_date: payload.ledger_start_date,
      api_key: payload.api_key,
      ...(payload.enabled_countries
        ? { enabled_countries: payload.enabled_countries }
        : {}),
      ...(payload.default_country
        ? { default_country: payload.default_country }
        : {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to save onboarding basics");
  }
  return (await res.json()) as UserSettings;
}

/** Switch the UI language; the enabled languages (and countries) never shrink. */
export async function updateActiveLocale(locale: string): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/active-locale`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ preferred_locale: locale }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to update language");
  }
  return (await res.json()) as UserSettings;
}

/** Show or hide country ledgers, and optionally pick the default country. Hiding a country deletes nothing. */
export async function updateEnabledCountries(
  countries: BankCountry[],
  defaultCountry?: BankCountry
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/countries`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      countries,
      ...(defaultCountry ? { default_country: defaultCountry } : {}),
    }),
  });
  if (!res.ok) throw new ApiError("updateEnabledCountries");
  return (await res.json()) as UserSettings;
}

export async function updatePreferredLocales(
  preferred_locales: string[]
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/locales`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({
      preferred_locales,
      preferred_locale: preferred_locales[0],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || "Failed to update language settings");
  }
  return (await res.json()) as UserSettings;
}

export async function saveOnboardingStep(step: number): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/onboarding/step`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ step }),
  });
  if (!res.ok) throw new ApiError("saveOnboardingStep");
  return (await res.json()) as UserSettings;
}

export type TutorialModuleId =
  | "basics"
  | "dashboard"
  | "concepts"
  | "subs"
  | "stocks"
  | "partner"
  | "country"
  | "settings";

export interface TutorialProgress {
  completed: TutorialModuleId[];
  dismissed: boolean;
  offer_shown: boolean;
  whats_new_done: string[];
}

/** Always sends the whole object; saving the same one twice changes nothing. */
export async function saveTutorialProgress(
  tutorial: TutorialProgress
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/tutorial`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(tutorial),
  });
  if (!res.ok) throw new ApiError("saveTutorialProgress");
  return (await res.json()) as UserSettings;
}

export type FeedbackCategory = "bug" | "feedback" | "other";

export interface FeedbackSubmitPayload {
  category: FeedbackCategory;
  title: string;
  message: string;
  app_version?: string;
  locale?: string;
}

export interface FeedbackSubmitResponse {
  id: string;
  emailed: boolean;
}

export async function submitFeedback(
  payload: FeedbackSubmitPayload
): Promise<FeedbackSubmitResponse> {
  const res = await apiFetch(`${API_BASE_URL}/api/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError("submitFeedback", res.status);
  }
  return (await res.json()) as FeedbackSubmitResponse;
}

export async function completeOnboarding(
  completed = true
): Promise<UserSettings> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/onboarding/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ completed }),
  });
  if (!res.ok) throw new ApiError("completeOnboarding");
  return (await res.json()) as UserSettings;
}

export type OnboardingParseStep = "assets" | "subscriptions" | "brokerage";

export interface OnboardingParsedAccount {
  name?: string;
  institution?: string;
  kind?: string;
  currency?: string;
  opening_balance?: number;
  /** Credit cards only — last 4 digits. */
  last_four?: string;
  /** Bank/broker — may be full or already masked; client masks before save. */
  account_number?: string;
}

export interface OnboardingParsedSubscription {
  name?: string;
  amount?: number;
  regular_amount?: number;
  currency?: string;
  kind?: string;
  cycle?: string;
  billing_day?: number;
  start_date?: string;
  end_date?: string;
  total_installments?: number;
  promo_amount?: number;
  promo_end_date?: string;
  category?: string;
  sub_category?: string;
}

export interface OnboardingParsedHolding {
  ticker?: string;
  name?: string;
  shares?: number;
  avg_price?: number;
  currency?: string;
}

export interface OnboardingParseResult {
  step: OnboardingParseStep;
  data: {
    accounts?: OnboardingParsedAccount[];
    subscriptions?: OnboardingParsedSubscription[];
    brokerage?: {
      name?: string;
      currency?: string;
      cash_balance?: number;
      holdings?: OnboardingParsedHolding[];
    };
  };
  models_used?: string[];
  notes?: string[];
  errors?: string[] | null;
  batch_count?: number;
  image_count?: number;
}

export async function parseOnboardingScreenshots(
  step: OnboardingParseStep,
  files: File[],
  onEvent?: (event: {
    event: string;
    model?: string;
    fallback_model?: string;
    resume_at?: string;
    message?: string;
    count?: number;
    batch?: number;
    batch_count?: number;
    error?: string;
  }) => void
): Promise<OnboardingParseResult> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }
  const res = await apiFetch(
    `${API_BASE_URL}/api/ai/onboarding-parse-stream?step=${encodeURIComponent(step)}`,
    {
      method: "POST",
      headers: authHeaders(),
      body: formData,
    }
  );
  if (!res.ok) await readApiError(res, "aiFailed");
  if (!res.body) {
    throw new ApiError("aiFailed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: OnboardingParseResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      const line = chunk
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.startsWith("data:"));
      if (!line) continue;
      const raw = line.replace(/^data:\s*/, "");
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        continue;
      }
      const eventName = String(payload.event || "");
      if (
        eventName === "trying" ||
        eventName === "scanning" ||
        eventName === "quota_fallback" ||
        eventName === "batch_done"
      ) {
        onEvent?.({
          event: eventName,
          model: payload.model as string | undefined,
          fallback_model: payload.fallback_model as string | undefined,
          resume_at: payload.resume_at as string | undefined,
          message: payload.message as string | undefined,
          count: payload.count as number | undefined,
          batch: payload.batch as number | undefined,
          batch_count: payload.batch_count as number | undefined,
        });
      } else if (eventName === "error") {
        throw new Error(String(payload.error || "Onboarding screenshot parse failed"));
      } else if (eventName === "success") {
        finalResult = {
          step: payload.step as OnboardingParseStep,
          data: payload.data as OnboardingParseResult["data"],
          models_used: payload.models_used as string[] | undefined,
          notes: payload.notes as string[] | undefined,
          errors: (payload.errors as string[] | null | undefined) ?? null,
          batch_count: payload.batch_count as number | undefined,
          image_count: payload.image_count as number | undefined,
        };
      }
    }
  }

  if (!finalResult) {
    throw new Error("Onboarding screenshot parse failed");
  }
  return finalResult;
}

export interface CanadaSubscriptionChip {
  id: string;
  name: string;
  url: string;
}

export async function fetchCanadaSubscriptions(): Promise<{
  top7: CanadaSubscriptionChip[];
  more: CanadaSubscriptionChip[];
}> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/canada-subscriptions`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchCanadaSubscriptions");
  return (await res.json()) as {
    top7: CanadaSubscriptionChip[];
    more: CanadaSubscriptionChip[];
  };
}

export async function fetchKoreaSubscriptions(): Promise<{
  top7: CanadaSubscriptionChip[];
  more: CanadaSubscriptionChip[];
}> {
  const res = await apiFetch(`${API_BASE_URL}/api/settings/korea-subscriptions`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("fetchKoreaSubscriptions");
  return (await res.json()) as {
    top7: CanadaSubscriptionChip[];
    more: CanadaSubscriptionChip[];
  };
}

export type ResetScope = "all" | "ledger" | "subscriptions" | "stocks";
export type ResetAccountType = "all" | "personal" | "shared";

export async function resetUserData(
  scope: ResetScope = "all",
  accountType: ResetAccountType = "all"
): Promise<{ status: string; scope: string; detail: string }> {
  const params = new URLSearchParams({
    scope,
    account_type: accountType,
  });
  const res = await apiFetch(
    `${API_BASE_URL}/api/settings/reset?${params.toString()}`,
    {
      method: "POST",
      headers: authHeaders(),
    }
  );
  if (!res.ok) throw await readApiError(res, "resetData");
  return (await res.json()) as {
    status: string;
    scope: string;
    detail: string;
  };
}

export interface OCRLog {
  id: string;
  timestamp: string;
  file_name: string;
  /** Whether an AI model ran for this scan. */
  ai_used: boolean;
  parsed_data: any;
  feedback: "thumbs_up" | "thumbs_down" | null;
  status: "success" | "failed";
  error_message: string | null;
  owner_id: string;
  /** The transaction saved from this scan, if it still exists. */
  transaction_id: string | null;
  /** The entry saved from this scan has since been deleted. */
  deleted: boolean;
  error_code: "network" | "hourLimit" | "dayLimit" | "other" | null;
}

export async function fetchAIUsage(): Promise<{ used: number; limit: number }> {
  const res = await apiFetch(`${API_BASE_URL}/api/ai/usage`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await readApiError(res, "fetchOcrLogs");
  return await res.json();
}

export async function fetchOCRLogs(): Promise<OCRLog[]> {
  const res = await apiFetch(`${API_BASE_URL}/api/ai/logs`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await readApiError(res, "fetchOcrLogs");
  return (await res.json()) as OCRLog[];
}

export async function linkOCRLogTransaction(logId: string, transactionId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/ai/logs/${logId}/transaction`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ transaction_id: transactionId }),
  });
  if (!res.ok) throw await readApiError(res, "aiFailed");
}

export async function updateOCRLogFeedback(logId: string, feedback: "thumbs_up" | "thumbs_down" | null): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/ai/logs/${logId}/feedback`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ feedback }),
  });
  if (!res.ok) throw await readApiError(res, "updateOcrFeedback");
}


export interface AppNotification {
  id: string;
  transaction_id: string;
  actor_id: string;
  actor_name: string;
  merchant: string;
  amount: number;
  currency: Currency;
  tx_type: "income" | "expense";
  tx_date: string | null;
  category: string;
  sub_category: string;
  is_read: boolean;
  created_at: string;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  const res = await apiFetch(`${API_BASE_URL}/api/notifications`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("serverUnavailable");
  return (await res.json()) as AppNotification[];
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const res = await apiFetch(`${API_BASE_URL}/api/notifications/unread-count`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("serverUnavailable");
  return ((await res.json()) as { count: number }).count;
}

/** Marks one notification read and returns the new unread count. */
export async function markNotificationRead(id: string): Promise<number> {
  const res = await apiFetch(`${API_BASE_URL}/api/notifications/${id}/read`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("serverUnavailable");
  return ((await res.json()) as { count: number }).count;
}

export async function markAllNotificationsRead(): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/notifications/read-all`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("serverUnavailable");
}

export type BankRowHint =
  | "normal"
  | "card_repayment"
  | "account_transfer"
  | "e_transfer";

export interface BankRowSuggestion {
  merchant: string;
  type: "expense" | "income";
  category: string;
  sub_category: string;
  confidence: number;
  source: "history" | "ai";
}

export interface BankPreviewRow {
  index: number;
  date: string;
  description: string;
  amount: number;
  direction: "out" | "in";
  balance: number | null;
  hint: BankRowHint;
  counterpart: string | null;
  status: "new" | "duplicate" | "review";
  match: { id: string; date: string; merchant: string | null; amount: number } | null;
  suggestion: BankRowSuggestion | null;
  bucket: "auto" | "review" | "duplicate";
}

export interface BankPreview {
  account_id: string;
  rows: BankPreviewRow[];
  summary: { auto: number; review: number; duplicate: number };
}

export interface BankImportItem {
  date: string;
  amount: number;
  direction: "out" | "in";
  merchant: string;
  category?: string;
  sub_category?: string;
  kind?: "normal" | "card_repayment" | "account_move";
  counter_account_id?: string;
  note?: string;
  settles_expense_id?: string;
}

export async function previewBankCsv(
  accountId: string,
  file: File
): Promise<BankPreview> {
  const formData = new FormData();
  formData.append("account_id", accountId);
  formData.append("file", file);
  const res = await apiFetch(`${API_BASE_URL}/api/import/bank/preview`, {
    method: "POST",
    headers: { ...authHeaders() },
    body: formData,
  });
  if (!res.ok) throw await readApiError(res, "previewBank");
  return (await res.json()) as BankPreview;
}

export async function commitBankRows(
  accountId: string,
  items: BankImportItem[],
  pendingIds: string[] = []
): Promise<{ created: number; batch_id: string }> {
  const res = await apiFetch(`${API_BASE_URL}/api/import/bank/commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ account_id: accountId, items, pending_ids: pendingIds }),
  });
  if (!res.ok) throw await readApiError(res, "saveBank");
  return (await res.json()) as { created: number; batch_id: string };
}

export async function undoBankImport(batchId: string): Promise<void> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/import/bank/batch/${encodeURIComponent(batchId)}`,
    { method: "DELETE", headers: authHeaders() }
  );
  if (!res.ok) throw await readApiError(res, "undoBank");
}

/** A statement row set aside to finish later; the partner sees it in a shared ledger. */
export interface PendingImportRow<T = unknown> {
  id: string;
  account_id: string;
  source_name: string;
  state: T;
  created_at: string;
  mine: boolean;
}

export async function listPendingImports<T>(accountId: string): Promise<PendingImportRow<T>[]> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/import/bank/pending?account_id=${encodeURIComponent(accountId)}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw await readApiError(res, "saveBank");
  return (await res.json()) as PendingImportRow<T>[];
}

export async function createPendingImport<T>(
  accountId: string,
  state: T,
  sourceName: string
): Promise<PendingImportRow<T>> {
  const res = await apiFetch(`${API_BASE_URL}/api/import/bank/pending`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ account_id: accountId, state, source_name: sourceName }),
  });
  if (!res.ok) throw await readApiError(res, "saveBank");
  return (await res.json()) as PendingImportRow<T>;
}

export async function updatePendingImport<T>(id: string, state: T): Promise<void> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/import/bank/pending/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ state }),
    }
  );
  if (!res.ok) throw await readApiError(res, "saveBank");
}

export async function deletePendingImport(id: string): Promise<void> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/import/bank/pending/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders() }
  );
  if (!res.ok) throw await readApiError(res, "undoBank");
}

export type AccountExportFormat = "json" | "csv";

function filenameFromDisposition(
  header: string | null,
  fallback: string
): string {
  if (!header) return fallback;
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] || fallback;
}

/** Download everything the signed-in user owns (JSON) or transactions (CSV). */
export async function downloadMyData(
  format: AccountExportFormat = "json"
): Promise<void> {
  const res = await apiFetch(
    `${API_BASE_URL}/api/me/export?format=${encodeURIComponent(format)}`,
    {
      method: "GET",
      headers: authHeaders(),
    }
  );
  if (!res.ok) throw new ApiError("exportMyData");
  const blob = await res.blob();
  const today = dayKey(new Date());
  const fallback =
    format === "csv"
      ? `pairpocket-transactions-${today}.csv`
      : `pairpocket-export-${today}.json`;
  const filename = filenameFromDisposition(
    res.headers.get("Content-Disposition"),
    fallback
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Permanently delete the signed-in user's account and clear local auth state. */
export async function deleteMyAccount(): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/api/me`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError("deleteMyAccount");
  await signOut();
}
