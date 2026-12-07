import type { TourModule } from "../steps";

export const subsTour: TourModule = {
  id: "subs",
  steps: [
    {
      id: "subs.why",
      target: "subs-header",
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.nav",
      target: "subs-totals",
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.due",
      target: "subs-due",
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.add",
      target: "subs-add",
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.kind",
      target: "subs-kind",
      setup: [{ action: "openView", view: "subscriptions" }, { action: "openSubModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.fields",
      target: "subs-fields",
      setup: [{ action: "openView", view: "subscriptions" }, { action: "openSubModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.promo",
      target: "subs-promo",
      setup: [{ action: "openView", view: "subscriptions" }, { action: "openSubModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.save",
      target: "subs-save",
      setup: [{ action: "openView", view: "subscriptions" }, { action: "openSubModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "subs.offer",
      target: "entry-to-fixed",
      setup: [
        { action: "closeModals" },
        { action: "openEntryModal" },
        { action: "setEntryType", entryType: "expense" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "overview", stepId: "subs.why" },
    { id: "dueAndAlerts", stepId: "subs.due" },
    { id: "typesAndSchedule", stepId: "subs.kind" },
    { id: "promo", stepId: "subs.promo" },
    { id: "twoWays", stepId: "subs.offer" },
  ],
};
