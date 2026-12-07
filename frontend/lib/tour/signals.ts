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
  setDashboardChartView: "setDashboardChartView",
  openSubModal: "openSubModal",
  openStockModal: "openStockModal",
  closeModals: "closeModals",
} as const;

export type TourSignal = (typeof SIGNALS)[keyof typeof SIGNALS];

export type EntryTypeSignalValue = "expense" | "income" | "move";
export type DashboardChartViewSignalValue = "donut" | "line";

const EVENT_PREFIX = "pairpocket:tour:";

/**
 * Modal-open request signals can fire right after `openView(...)` before the
 * target view has mounted and registered its listener. Keep a short-lived
 * pending stamp so the view picks it up on mount.
 */
const BUFFERED_OPEN_SIGNALS = new Set<TourSignal>([
  SIGNALS.openSubModal,
  SIGNALS.openStockModal,
]);
const PENDING_TTL_MS = 1500;
const pendingSignals = new Map<TourSignal, number>();
let pendingDashboardChartView: {
  view: DashboardChartViewSignalValue;
  stampedAt: number;
} | null = null;

/** Fires a signal. Safe to call when no tour is running. */
export function signal(name: TourSignal): void {
  if (typeof window === "undefined") return;
  if (name === SIGNALS.closeModals) {
    pendingSignals.clear();
  } else if (BUFFERED_OPEN_SIGNALS.has(name)) {
    pendingSignals.set(name, Date.now());
  }
  window.dispatchEvent(new CustomEvent(EVENT_PREFIX + name));
}

/** Listens for a signal. Returns the function that stops listening. */
export function onSignal(name: TourSignal, fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + name;
  let active = true;
  const handler = () => {
    pendingSignals.delete(name);
    fn();
  };
  window.addEventListener(type, handler);

  const stampedAt = pendingSignals.get(name);
  if (stampedAt !== undefined) {
    pendingSignals.delete(name);
    if (Date.now() - stampedAt <= PENDING_TTL_MS) {
      queueMicrotask(() => {
        if (active) fn();
      });
    }
  }

  return () => {
    active = false;
    window.removeEventListener(type, handler);
  };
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

/** Asks DashboardAnalytics to switch between Donut and Line chart views. */
export function signalDashboardChartView(view: DashboardChartViewSignalValue): void {
  if (typeof window === "undefined") return;
  pendingDashboardChartView = { view, stampedAt: Date.now() };
  window.dispatchEvent(
    new CustomEvent<{ view: DashboardChartViewSignalValue }>(
      EVENT_PREFIX + SIGNALS.setDashboardChartView,
      { detail: { view } }
    )
  );
}

/** Listens for tour requests to switch the Dashboard chart view. */
export function onDashboardChartViewSignal(
  fn: (view: DashboardChartViewSignalValue) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const type = EVENT_PREFIX + SIGNALS.setDashboardChartView;
  let active = true;
  const handler = (event: Event) => {
    const detail = (
      event as CustomEvent<{ view?: DashboardChartViewSignalValue }>
    ).detail;
    if (detail?.view) {
      pendingDashboardChartView = null;
      fn(detail.view);
    }
  };
  window.addEventListener(type, handler);

  if (pendingDashboardChartView) {
    const { view, stampedAt } = pendingDashboardChartView;
    pendingDashboardChartView = null;
    if (Date.now() - stampedAt <= PENDING_TTL_MS) {
      queueMicrotask(() => {
        if (active) fn(view);
      });
    }
  }

  return () => {
    active = false;
    window.removeEventListener(type, handler);
  };
}
