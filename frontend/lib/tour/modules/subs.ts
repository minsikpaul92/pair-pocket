import type { TourModule } from "../steps";

export const subsTour: TourModule = {
  id: "subs",
  steps: [
    {
      id: "subs.why",
      target: null,
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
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
      target: null,
      setup: [{ action: "closeModals" }, { action: "openView", view: "subscriptions" }],
      advanceOn: "next",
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
