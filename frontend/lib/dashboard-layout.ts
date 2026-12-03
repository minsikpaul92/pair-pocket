import type {
  BalanceHiddenKind,
  DashboardLayout,
  LedgerScope,
  UserSettings,
} from "@/lib/api";
import type { BankCountry } from "@/lib/banks";
import { currenciesForScope, type CountryCurrency } from "@/lib/locale-countries";

export type BudgetCurrency = CountryCurrency;

/** Ledger currencies a scope covers: enabled countries for ALL, otherwise just that country. */
export function scopeCurrencies(
  scope: LedgerScope,
  countries?: BankCountry[]
): BudgetCurrency[] {
  return currenciesForScope(scope, countries);
}

export const DASHBOARD_CARD_IDS = [
  "balance",
  "budget",
  "spent",
  "expenseRatio",
  "fixedList",
  "expenseList",
  "netWorth",
  "monthlyFlow",
  "trend",
  "cards",
  "assets",
  "stocks",
] as const;

export type DashboardCardId = (typeof DASHBOARD_CARD_IDS)[number];

/** Cards shown side by side (two per row); everything else is full width. */
export const HALF_WIDTH_CARDS: ReadonlySet<DashboardCardId> = new Set([
  "budget",
  "spent",
  "fixedList",
  "expenseList",
]);

/** Cards that stay hidden until the user turns them on in Settings. */
const DEFAULT_HIDDEN: readonly DashboardCardId[] = [
  "netWorth",
  "monthlyFlow",
  "trend",
  "cards",
  "assets",
  "stocks",
];

export type CardSize = "half" | "full";

/** Balance card kinds a user can turn off. Checking is always offered, so it is not listed. */
export const BALANCE_OPTIONAL_KINDS: readonly BalanceHiddenKind[] = [
  "savings",
  "investment",
  "cash",
];

/** Kinds the balance card can show: checking first, then the optional ones. */
export type BalanceKind = "checking" | BalanceHiddenKind;

export interface ResolvedLayout {
  order: DashboardCardId[];
  hidden: DashboardCardId[];
  sizes: Partial<Record<DashboardCardId, CardSize>>;
  balance_hidden_kinds: BalanceHiddenKind[];
}

/** Whether a card is shown at half width, honoring the user's override. */
export function isHalfWidth(layout: ResolvedLayout, id: DashboardCardId): boolean {
  const size = layout.sizes[id];
  return size ? size === "half" : HALF_WIDTH_CARDS.has(id);
}

const isCardId = (id: string): id is DashboardCardId =>
  (DASHBOARD_CARD_IDS as readonly string[]).includes(id);

/** Merge a saved layout with the known cards (unknown ids dropped, new ones appended). */
export function resolveLayout(saved?: DashboardLayout | null): ResolvedLayout {
  if (!saved || (saved.order.length === 0 && saved.hidden.length === 0)) {
    return {
      order: [...DASHBOARD_CARD_IDS],
      hidden: [...DEFAULT_HIDDEN],
      sizes: {},
      balance_hidden_kinds: [],
    };
  }
  const order = saved.order.filter(isCardId);
  const hidden = saved.hidden.filter(isCardId);
  const sizes: ResolvedLayout["sizes"] = {};
  for (const [id, size] of Object.entries(saved.sizes ?? {})) {
    if (isCardId(id) && (size === "half" || size === "full")) sizes[id] = size;
  }
  for (const id of DASHBOARD_CARD_IDS) {
    if (order.includes(id)) continue;
    order.push(id);
    if (DEFAULT_HIDDEN.includes(id) && !hidden.includes(id)) hidden.push(id);
  }
  const balance_hidden_kinds = BALANCE_OPTIONAL_KINDS.filter((k) =>
    saved.balance_hidden_kinds?.includes(k)
  );
  return { order, hidden, sizes, balance_hidden_kinds };
}

export function defaultLayout(): ResolvedLayout {
  return resolveLayout(null);
}

function hasSavedLayout(saved?: DashboardLayout | null): boolean {
  if (!saved) return false;
  return (
    saved.order.length > 0 ||
    saved.hidden.length > 0 ||
    Object.keys(saved.sizes ?? {}).length > 0 ||
    (saved.balance_hidden_kinds?.length ?? 0) > 0
  );
}

/** Resolve the dashboard layout for a scope, handling ALL independently without clobbering CAD/KRW. */
export function resolveLayoutForScope(
  scope: LedgerScope,
  settings?: Pick<UserSettings, "dashboard_layout" | "dashboard_layouts"> | null
): ResolvedLayout {
  const saved = settings?.dashboard_layouts?.[scope];
  if (scope !== "ALL") {
    return resolveLayout(saved ?? settings?.dashboard_layout);
  }
  if (hasSavedLayout(saved)) {
    return resolveLayout(saved);
  }
  const cadSaved = settings?.dashboard_layouts?.CAD;
  const krwSaved = settings?.dashboard_layouts?.KRW;
  if (!hasSavedLayout(cadSaved) && !hasSavedLayout(krwSaved)) {
    return resolveLayout(settings?.dashboard_layout);
  }
  const cad = resolveLayout(cadSaved ?? settings?.dashboard_layout);
  const krw = resolveLayout(krwSaved ?? settings?.dashboard_layout);
  const primary = hasSavedLayout(cadSaved) ? cad : krw;
  return {
    order: primary.order,
    // Keep a card visible on All if it is visible on either Canada or Korea.
    hidden: primary.hidden.filter(
      (id) => cad.hidden.includes(id) && krw.hidden.includes(id)
    ),
    sizes: primary.sizes,
    balance_hidden_kinds: BALANCE_OPTIONAL_KINDS.filter(
      (k) =>
        cad.balance_hidden_kinds.includes(k) &&
        krw.balance_hidden_kinds.includes(k)
    ),
  };
}
