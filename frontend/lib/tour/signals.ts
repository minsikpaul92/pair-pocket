/**
 * A tiny event bus that lets existing screens tell the tour something happened
 * ("the entry form opened") or ask a screen to change ("expand the add
 * buttons"), without either side importing the other.
 */

export const SIGNALS = {
  entryModalOpened: "entryModalOpened",
  entryModalClosed: "entryModalClosed",
  txSaved: "txSaved",
  subSaved: "subSaved",
  holdingSaved: "holdingSaved",
  inviteCreated: "inviteCreated",
  expandFab: "expandFab",
  setEntryType: "setEntryType",
  openSubModal: "openSubModal",
  openStockModal: "openStockModal",
  openInviteModal: "openInviteModal",
  setMoveKind: "setMoveKind",
  setListTab: "setListTab",
  setDashboardChartView: "setDashboardChartView",
} as const;

export type TourSignal = (typeof SIGNALS)[keyof typeof SIGNALS];

export type EntryTypeSignalValue = "expense" | "income" | "move";
export type MoveKindSignalValue = "transfer" | "card" | "settlement";
export type ListTabSignalValue = "all" | "expense" | "income" | "move";
export type DashboardChartViewSignalValue = "donut" | "line";

const EVENT_PREFIX = "pairpocket:tour:";

/** Fires a signal. Safe to call when no tour is running. */
export function signal(name: TourSignal): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENT_PREFIX + name));
}

/** Listens for a signal. Returns the function that stops listening. */
export function onSignal(name: TourSignal, fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + name;
  const handler = () => fn();
  window.addEventListener(type, handler);
  return () => window.removeEventListener(type, handler);
}

/** Asks an open TransactionModal to switch its entry type segment. */
export function signalEntryType(entryType: EntryTypeSignalValue): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ entryType: EntryTypeSignalValue }>(
      EVENT_PREFIX + SIGNALS.setEntryType,
      { detail: { entryType } }
    )
  );
}

/** Listens for tour requests to change the TransactionModal entry type. */
export function onEntryTypeSignal(
  fn: (entryType: EntryTypeSignalValue) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + SIGNALS.setEntryType;
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ entryType?: EntryTypeSignalValue }>).detail;
    if (detail?.entryType) fn(detail.entryType);
  };
  window.addEventListener(type, handler);
  return () => window.removeEventListener(type, handler);
}

/** Asks an open TransactionModal to switch its Settle/Move kind segment. */
export function signalMoveKind(kind: MoveKindSignalValue): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ kind: MoveKindSignalValue }>(
      EVENT_PREFIX + SIGNALS.setMoveKind,
      { detail: { kind } }
    )
  );
}

/** Listens for tour requests to change the TransactionModal Settle/Move kind. */
export function onMoveKindSignal(
  fn: (kind: MoveKindSignalValue) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + SIGNALS.setMoveKind;
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ kind?: MoveKindSignalValue }>).detail;
    if (detail?.kind) fn(detail.kind);
  };
  window.addEventListener(type, handler);
  return () => window.removeEventListener(type, handler);
}

/** Asks ListView to switch its active type filter tab. */
export function signalListTab(tab: ListTabSignalValue): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ tab: ListTabSignalValue }>(
      EVENT_PREFIX + SIGNALS.setListTab,
      { detail: { tab } }
    )
  );
}

/** Listens for tour requests to change the ListView active tab. */
export function onListTabSignal(
  fn: (tab: ListTabSignalValue) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + SIGNALS.setListTab;
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ tab?: ListTabSignalValue }>).detail;
    if (detail?.tab) fn(detail.tab);
  };
  window.addEventListener(type, handler);
  return () => window.removeEventListener(type, handler);
}

/** Asks DashboardView to switch its spending chart view (donut vs line). */
export function signalDashboardChartView(
  view: DashboardChartViewSignalValue
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ view: DashboardChartViewSignalValue }>(
      EVENT_PREFIX + SIGNALS.setDashboardChartView,
      { detail: { view } }
    )
  );
}

/** Listens for tour requests to switch DashboardView's chart view. */
export function onDashboardChartViewSignal(
  fn: (view: DashboardChartViewSignalValue) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + SIGNALS.setDashboardChartView;
  const handler = (event: Event) => {
    const detail = (
      event as CustomEvent<{ view?: DashboardChartViewSignalValue }>
    ).detail;
    if (detail?.view) fn(detail.view);
  };
  window.addEventListener(type, handler);
  return () => window.removeEventListener(type, handler);
}
