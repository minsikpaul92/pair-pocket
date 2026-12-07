import type { TourModule } from "../steps";

export const dashboardTour: TourModule = {
  id: "dashboard",
  steps: [
    {
      id: "dashboard.budget",
      target: "dashboard-budget",
      setup: [{ action: "closeModals" }, { action: "openView", view: "dashboard" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "dashboard.balance",
      target: "dashboard-balance",
      setup: [{ action: "closeModals" }, { action: "openView", view: "dashboard" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "dashboard.spending",
      target: "dashboard-spending",
      setup: [{ action: "closeModals" }, { action: "openView", view: "dashboard" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "dashboard.charts",
      target: "dashboard-charts",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "dashboard" },
        { action: "setDashboardChartView", chartView: "donut" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "dashboard.trend",
      target: "dashboard-charts",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "dashboard" },
        { action: "setDashboardChartView", chartView: "line" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "budget", stepId: "dashboard.budget" },
    { id: "balance", stepId: "dashboard.balance" },
    { id: "spending", stepId: "dashboard.spending" },
    { id: "charts", stepId: "dashboard.charts" },
    { id: "trend", stepId: "dashboard.trend" },
  ],
};
