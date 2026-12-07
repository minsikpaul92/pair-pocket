import type { TourModule } from "../steps";

/**
 * Settlement, Refund & Transfers tour (matches unified Transfer / Card payoff /
 * Settle segmented flow and in-expense Settle | Refund triggers).
 * Every step is read-only safe (`advanceOn: "next"`, `allowInteraction: false`).
 */
export const conceptsTour: TourModule = {
  id: "concepts",
  steps: [
    {
      id: "concepts.shared",
      target: "ledger-type",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "calendar" },
        { action: "previewPartner", enabled: true },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "move.tab",
      target: "entry-type",
      setup: [
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "move.kind",
      target: "move-kind",
      setup: [
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
        { action: "setMoveKind", kind: "transfer" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "move.accounts",
      target: "move-accounts",
      setup: [
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
        { action: "setMoveKind", kind: "transfer" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settle.explain",
      target: "expense-settle-refund",
      setup: [{ action: "closeModals" }, { action: "openSampleExpenseForTour" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settle.pick",
      target: "settle-expense",
      setup: [
        { action: "closeModals" },
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
        { action: "setMoveKind", kind: "settlement" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settle.amount",
      target: "settle-amount",
      setup: [
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
        { action: "setMoveKind", kind: "settlement" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settle.accounts",
      target: ["settle-accounts", "settle-counterparty"],
      setup: [
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "move" },
        { action: "setMoveKind", kind: "settlement" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settle.list",
      target: "list-tab-move",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "list" },
        { action: "setListTab", tab: "move" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "sharedLedger", stepId: "concepts.shared" },
    { id: "transfers", stepId: "move.tab" },
    { id: "settlement", stepId: "settle.explain" },
    { id: "settleList", stepId: "settle.list" },
  ],
};
