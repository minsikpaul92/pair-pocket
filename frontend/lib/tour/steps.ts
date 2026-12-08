import type { SettingsTab } from "@/components/SettingsView";
import type { AccountType, LedgerScope, TutorialModuleId } from "@/lib/api";

import type { TourSignal } from "./signals";
import { conceptsTour } from "./modules/concepts";
import { countryTour } from "./modules/country";
import { dashboardTour } from "./modules/dashboard";
import { partnerTour } from "./modules/partner";
import { settingsTour } from "./modules/settings";
import { stocksTour } from "./modules/stocks";
import { subsTour } from "./modules/subs";

/**
 * Module ids. Must match `TUTORIAL_MODULE_IDS` in
 * `backend/app/models/user_settings.py` and `TutorialModuleId` in `lib/api.ts`.
 */
export const TUTORIAL_MODULE_IDS = [
  "basics",
  "dashboard",
  "concepts",
  "subs",
  "stocks",
  "partner",
  "country",
  "settings",
] as const satisfies readonly TutorialModuleId[];

// Fails to compile if `TutorialModuleId` gains an id that is not listed above.
type MissingModuleIds = Exclude<
  TutorialModuleId,
  (typeof TUTORIAL_MODULE_IDS)[number]
>;
const _allModuleIdsListed: MissingModuleIds extends never ? true : false = true;
void _allModuleIdsListed;

/** Screens a step can open. Same values as `View` in `AppShell`. */
export type TourView =
  | "calendar"
  | "list"
  | "dashboard"
  | "subscriptions"
  | "stocks"
  | "settings"
  | "import"
  | "notifications";

export type TourEntryType = "expense" | "income" | "move";
export type TourMoveKind = "transfer" | "card" | "settlement";
export type TourListTab = "all" | "expense" | "income" | "move";

/** Runtime app facts available to conditional tour steps (`step.when`). */
export interface TourRuntimeContext {
  hasPartner: boolean;
  enabledCountryCount: number;
}

export const DEFAULT_TOUR_CONTEXT: TourRuntimeContext = {
  hasPartner: false,
  enabledCountryCount: 1,
};

/** Something the app does before a step is shown, so its target is on screen. */
export type TourSetup =
  | { action: "openView"; view: TourView }
  | { action: "setAccountType"; accountType: AccountType }
  | { action: "setScope"; scope: LedgerScope }
  | { action: "openSettingsTab"; tab: SettingsTab }
  | { action: "expandFab" }
  | { action: "openEntryModal" }
  | { action: "setEntryType"; entryType: TourEntryType }
  | { action: "setMoveKind"; kind: TourMoveKind }
  | { action: "setListTab"; tab: TourListTab }
  | { action: "setDashboardChartView"; chartView: "donut" | "line" }
  | { action: "openSampleExpenseForTour" }
  | { action: "openInviteModal" }
  | { action: "openSubModal" }
  | { action: "openStockModal" }
  | { action: "previewPartner"; enabled: boolean }
  | { action: "previewMultiCountry"; enabled: boolean }
  | { action: "closeModals" };

export type TourSetupAction = TourSetup["action"];

/** What moves the tour to the next step. */
export type TourAdvance =
  /** The Next button on the card. */
  | "next"
  /** A click on the highlighted control. */
  | "click"
  /** A signal fired by the app (see `signals.ts`). */
  | { signal: TourSignal }
  /** Either clicking the highlighted control or any of the listed signals. */
  | { clickOrSignals: TourSignal[] };

export interface TourStep {
  /** Stable id, also the i18n key under `tutorial.steps` ("basics.add"). */
  id: string;
  /**
   * `data-tour` value of the control to highlight, or `null` for an info-only
   * centered card (e.g. explaining features not yet enabled). With several
   * values the highlight covers the first visible match of each.
   */
  target: string | string[] | null;
  setup?: TourSetup[];
  advanceOn: TourAdvance;
  /**
   * Whether clicks inside the spotlight cutout pass through to the underlying
   * control. Defaults to `false` on `"next"` steps so a walkthrough never
   * triggers real writes (Save, Send invite, Delete).
   */
  allowInteraction?: boolean;
  /** Optional predicate; when it returns false, the step is skipped cleanly. */
  when?: (ctx: TourRuntimeContext) => boolean;
}

/** Topic entry shown in Settings > App Tutorial Hub for search & direct step jump. */
export interface TourTopic {
  /** Stable id under `tutorial.topics.<moduleId>.<id>.{title,summary,tags}`. */
  id: string;
  /** Step id to jump to when the user opens this topic. */
  stepId: string;
}

export interface TourModule {
  id: TutorialModuleId;
  steps: TourStep[];
  topics: TourTopic[];
}

const basics: TourModule = {
  id: "basics",
  steps: [
    {
      id: "basics.nav",
      target: "nav",
      setup: [{ action: "closeModals" }, { action: "openView", view: "calendar" }],
      advanceOn: "next",
    },
    {
      id: "basics.ledger",
      target: ["ledger-type", "ledger-month"],
      setup: [{ action: "closeModals" }, { action: "openView", view: "calendar" }],
      advanceOn: "next",
    },
    {
      id: "basics.add",
      target: "fab-add",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "calendar" },
        { action: "expandFab" },
      ],
      advanceOn: { signal: "entryModalOpened" },
    },
    {
      id: "basics.type",
      target: "entry-type",
      setup: [{ action: "openEntryModal" }],
      advanceOn: "next",
    },
    {
      id: "basics.fields",
      target: "entry-fields",
      setup: [{ action: "openEntryModal" }],
      advanceOn: "next",
    },
    {
      id: "basics.total",
      target: "entry-total",
      setup: [{ action: "openEntryModal" }],
      advanceOn: "next",
    },
    {
      id: "basics.save",
      target: "entry-save",
      setup: [{ action: "openEntryModal" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "basics.views",
      target: "calendar-day",
      setup: [{ action: "closeModals" }, { action: "openView", view: "calendar" }],
      advanceOn: "next",
    },
    {
      id: "basics.camera",
      target: "fab-camera",
      setup: [
        { action: "closeModals" },
        { action: "openView", view: "calendar" },
        { action: "expandFab" },
      ],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "basics.search",
      target: "list-search",
      setup: [{ action: "closeModals" }, { action: "openView", view: "list" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "basics.alerts",
      target: "nav-notifications",
      setup: [{ action: "closeModals" }, { action: "openView", view: "calendar" }],
      advanceOn: "next",
      allowInteraction: false,
    },
  ],
  topics: [
    { id: "nav", stepId: "basics.nav" },
    { id: "ledger", stepId: "basics.ledger" },
    { id: "add", stepId: "basics.add" },
    { id: "details", stepId: "basics.type" },
    { id: "saveAndViews", stepId: "basics.save" },
    { id: "camera", stepId: "basics.camera" },
    { id: "search", stepId: "basics.search" },
    { id: "alerts", stepId: "basics.alerts" },
  ],
};

export const TOURS: Partial<Record<TutorialModuleId, TourModule>> = {
  basics,
  dashboard: dashboardTour,
  concepts: conceptsTour,
  subs: subsTour,
  stocks: stocksTour,
  partner: partnerTour,
  country: countryTour,
  settings: settingsTour,
};

export function getTour(id: string | null | undefined): TourModule | null {
  if (!id) return null;
  const tour = TOURS[id as TutorialModuleId];
  return tour && tour.steps.length > 0 ? tour : null;
}

/** Available tutorial modules in canonical display order. */
export function getAvailableTours(): TourModule[] {
  const list: TourModule[] = [];
  for (const id of TUTORIAL_MODULE_IDS) {
    const tour = TOURS[id];
    if (tour && tour.steps.length > 0) list.push(tour);
  }
  return list;
}

/** Filters conditional steps using the current app runtime context. */
export function getVisibleSteps(
  tour: TourModule,
  ctx: TourRuntimeContext = DEFAULT_TOUR_CONTEXT
): TourStep[] {
  return tour.steps.filter((step) => !step.when || step.when(ctx));
}

export function stepTargets(step: TourStep): string[] {
  if (!step.target) return [];
  return Array.isArray(step.target) ? step.target : [step.target];
}
