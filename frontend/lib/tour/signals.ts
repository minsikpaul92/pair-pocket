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
} as const;

export type TourSignal = (typeof SIGNALS)[keyof typeof SIGNALS];

export type EntryTypeSignalValue = "expense" | "income" | "move";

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
