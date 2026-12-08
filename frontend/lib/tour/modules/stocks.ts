import type { TourModule } from "../steps";

export const stocksTour: TourModule = {
  id: "stocks",
  steps: [
    {
      id: "stocks.why",
      target: "stocks-header",
      setup: [{ action: "closeModals" }, { action: "openView", view: "stocks" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "stocks.nav",
      target: "stocks-account",
      setup: [{ action: "closeModals" }, { action: "openView", view: "stocks" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "stocks.add",
      target: "stocks-add",
      setup: [{ action: "closeModals" }, { action: "openView", view: "stocks" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "stocks.trade",
      target: "stocks-trade",
      setup: [{ action: "closeModals" }, { action: "openView", view: "stocks" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "stocks.ticker",
      target: "stocks-ticker",
      setup: [{ action: "openView", view: "stocks" }, { action: "openStockModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "stocks.save",
      target: "stocks-save",
      setup: [{ action: "openView", view: "stocks" }, { action: "openStockModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "overview", stepId: "stocks.why" },
    { id: "brokerage", stepId: "stocks.nav" },
    { id: "addHolding", stepId: "stocks.add" },
    { id: "buySell", stepId: "stocks.trade" },
    { id: "tickerAndAvg", stepId: "stocks.ticker" },
  ],
};
