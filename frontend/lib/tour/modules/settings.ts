import type { TourModule } from "../steps";

/**
 * Settings overview tour covering all 5 Settings tabs safely without mutating preferences.
 */
export const settingsTour: TourModule = {
  id: "settings",
  steps: [
    {
      id: "settings.tabs",
      target: "settings-tabs",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "accounts" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settings.accounts",
      target: "settings-accounts-section",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "accounts" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settings.dashboard",
      target: "settings-dashboard-section",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "dashboard" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settings.entry",
      target: "settings-entry-section",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "entry" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "settings.app",
      target: "settings-app-prefs",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "app" }],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "accounts", stepId: "settings.accounts" },
    { id: "dashboard", stepId: "settings.dashboard" },
    { id: "entry", stepId: "settings.entry" },
    { id: "app", stepId: "settings.app" },
  ],
};
