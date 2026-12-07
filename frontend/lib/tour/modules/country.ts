import type { TourModule } from "../steps";

/**
 * Countries & multi-currency ledger tour.
 * Previews the multi-country header bar safely for single-country users.
 */
export const countryTour: TourModule = {
  id: "country",
  steps: [
    {
      id: "country.why",
      target: ["settings-language", "settings-countries"],
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "app" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "country.settings",
      target: "settings-countries",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "app" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "country.header",
      target: "ledger-scope",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "calendar" },
        { action: "previewMultiCountry", enabled: true },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "overview", stepId: "country.why" },
    { id: "toggle", stepId: "country.settings" },
    { id: "allTab", stepId: "country.header" },
  ],
};
