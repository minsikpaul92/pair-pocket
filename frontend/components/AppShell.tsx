"use client";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Repeat,
  Settings,
  Camera,
  Loader2,
  UserCheck,
  UserPlus,
  Wallet,
  Play,
  X,
  Trash2,
  ImagePlus,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";

import {
  ScanDraft,
  deleteDrafts,
  listDrafts,
  markDone,
  purgeOldDone,
  saveDrafts,
  DONE_KEEP_DAYS,
} from "@/lib/scan-drafts";
import AppUpdateWatcher from "@/components/AppUpdateWatcher";
import { salesTaxPercent } from "@/lib/canada-tax";
import CalendarView from "@/components/CalendarView";
import ScanProgressBar from "@/components/ScanProgressBar";
import DashboardView from "@/components/DashboardView";
import GuestBanner from "@/components/GuestBanner";
import InviteModal from "@/components/InviteModal";
import ListView, { type ListPeriod } from "@/components/ListView";
import NotificationBell from "@/components/NotificationBell";
import NotificationsView from "@/components/NotificationsView";
import PullToRefresh from "@/components/PullToRefresh";
import ThemeToggle from "@/components/ThemeToggle";
import SubscriptionOffer from "@/components/SubscriptionOffer";
import SubscriptionRegisterModal from "@/components/SubscriptionRegisterModal";
import SubscriptionsView from "@/components/SubscriptionsView";
import TransactionModal from "@/components/TransactionModal";
import StocksView from "@/components/StocksView";
import SettingsView, {
  SETTINGS_TABS,
  type SettingsTab,
} from "@/components/SettingsView";
import ImportView from "@/components/ImportView";
import MonthPicker from "@/components/MonthPicker";
import FloatingActionStack from "@/components/FloatingActionStack";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import TourProvider, {
  type TourApi,
  type TourReturnTo,
  type TourSetupHandlers,
  type TourStartOptions,
} from "@/components/tour/TourProvider";
import TutorialOfferCard from "@/components/tour/TutorialOfferCard";
import {
  signal,
  signalDashboardChartView,
  signalEntryType,
  signalListTab,
  signalMoveKind,
} from "@/lib/tour/signals";
import type {
  TourEntryType,
  TourListTab,
  TourMoveKind,
} from "@/lib/tour/steps";
import {
  clearFirstUseTours,
  DEFAULT_TUTORIAL_PROGRESS,
  hasSeenFirstUseTour,
  markFirstUseTourSeen,
  mergeCompletedModule,
  normalizeTutorialProgress,
  readCachedTutorialProgress,
  resetCompletedModules,
  writeCachedTutorialProgress,
} from "@/lib/tour/progress";
import { LineChart, Sparkles } from "lucide-react";
import {
  AccountType,
  CategoryPresets,
  Currency,
  AppNotification,
  CurrentUser,
  LedgerScope,
  PartnerSummary,
  SubscriptionOccurrence,
  Transaction,
  TutorialModuleId,
  TutorialProgress,
  effectiveExpenseAmount,
  fetchAllPendingOccurrences,
  fetchAllTransactions,
  fetchCategoryPresets,
  fetchCurrentUser,
  fetchInvitationMe,
  fetchPendingOccurrences,
  fetchSubscriptions,
  fetchTransaction,
  fetchTransactions,
  fetchUnreadNotificationCount,
  fetchUserSettings,
  isNonCashflowTransaction,
  preferredLocalesList,
  saveTutorialProgress,
  signOut,
  skipSubscriptionOccurrence,
  syncSubscriptions,
  parseReceiptsOrStatements,
  ExpenseReturnDraft,
  Subscription,
  SubscriptionBackValues,
  SubscriptionDraft,
} from "@/lib/api";
import {
  ChartPeriod,
  fetchChartTransactions,
  loadChartRules,
} from "@/lib/chart-transactions";
import { Toaster } from "@/components/ui/toast";
import {
  canonicalizeCategory,
  canonicalizeSubCategory,
} from "@/lib/category-i18n";
import { addMonths, dayKey, isoDayKey, monthKey, monthLabel, monthRangeLabel, parseDate, scanDate } from "@/lib/date";
import { translateError } from "@/lib/errors";
import { formatSubscriptionDate } from "@/lib/subscription-i18n";
import { hasUnseenWhatsNew } from "@/lib/whats-new";
import { useNavStyle } from "@/lib/nav-style";
import type { BankCountry } from "@/lib/banks";
import {
  HOME_COUNTRY,
  currencyForCountry,
  defaultCurrency,
  enabledCountriesFromSettings,
  isCountryCurrency,
  ledgerScopesForCountries,
  resolveScopeCurrency,
  type CountryCurrency,
} from "@/lib/locale-countries";

type View =
  | "calendar"
  | "list"
  | "dashboard"
  | "subscriptions"
  | "stocks"
  | "settings"
  | "import"
  | "notifications";

const ACTIVE_VIEW_KEY = "pairpocket.activeView";

const VALID_VIEWS: View[] = [
  "calendar",
  "list",
  "dashboard",
  "subscriptions",
  "stocks",
  "settings",
  "import",
  "notifications",
];

function isView(value: string | null): value is View {
  return Boolean(value && VALID_VIEWS.includes(value as View));
}

const NAV: {
  id: View;
  labelKey: "calendar" | "list" | "dashboard" | "subscriptions" | "stocks" | "settings" | "smartImport";
  mobileLabelKey?: "calendar" | "list" | "dashboard" | "subscriptionsShort" | "stocks";
  icon: any;
}[] = [
  { id: "dashboard", labelKey: "dashboard", icon: LayoutDashboard },
  { id: "calendar", labelKey: "calendar", icon: CalendarDays },
  { id: "list", labelKey: "list", icon: ListOrdered },
  { id: "subscriptions", labelKey: "subscriptions", mobileLabelKey: "subscriptionsShort", icon: Repeat },
  { id: "stocks", labelKey: "stocks", icon: LineChart },
  { id: "import", labelKey: "smartImport", icon: Sparkles },
  { id: "settings", labelKey: "settings", icon: Settings },
];

/** Mobile bottom tabs omit smart import & settings (gear icon toggles settings). */
const MOBILE_NAV = NAV.filter(
  (item) => item.id !== "import" && item.id !== "settings"
);

const LEDGERS: { scope: LedgerScope; labelKey: "all" | "canada" | "korea" }[] = [
  { scope: "ALL", labelKey: "all" },
  { scope: "CAD", labelKey: "canada" },
  { scope: "KRW", labelKey: "korea" },
];

const LAST_COUNTRY_KEY = "pairpocket:lastCountry";

const SCOPE_LABEL_KEY: Record<LedgerScope, "allLedger" | "canadaLedger" | "koreaLedger"> = {
  ALL: "allLedger",
  CAD: "canadaLedger",
  KRW: "koreaLedger",
  USD: "canadaLedger",
};

const NAV_COLLAPSED_KEY = "pairpocket_nav_collapsed";
const ACCOUNT_TYPE_KEY = "pairpocket.accountType";
const SCOPE_KEY = "pairpocket.scope";
const SETTINGS_TAB_KEY = "pairpocket.settingsTab";

const REMEMBERED_SCOPES: LedgerScope[] = ["ALL", "CAD", "KRW"];
const TOUR_SAMPLE_EXPENSE_ID = "__tour_sample_expense__";

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable; the selection just isn't remembered */
  }
}

function ledgerTabLabel(
  labelKey: "all" | "canada" | "korea",
  tLedger: (key: string) => string,
  tCommon: (key: string) => string
): string {
  if (labelKey === "all") return tLedger("all");
  return tCommon(labelKey);
}

interface Props {
  user: CurrentUser;
  onLogout: () => void;
}

export default function AppShell({ user, onLogout }: Props) {
  const tNav = useTranslations("nav");
  const tLedger = useTranslations("ledger");
  const tCommon = useTranslations("common");
  const tInvite = useTranslations("invite");
  const tAccountType = useTranslations("accountType");
  const tSub = useTranslations("subscriptions");
  const tErrors = useTranslations("errors");
  const tScan = useTranslations("scanQueue");
  const tList = useTranslations("list");
  const locale = useLocale();

  const [view, setView] = useState<View>(() => {
    if (typeof window === "undefined") return "calendar";
    const stored = window.sessionStorage.getItem(ACTIVE_VIEW_KEY);
    return isView(stored) ? stored : "calendar";
  });
  const [previousView, setPreviousView] = useState<View>("calendar");
  const [unreadCount, setUnreadCount] = useState(0);
  const [whatsNewUnseen, setWhatsNewUnseen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("app");
  const [enabledCountries, setEnabledCountries] = useState<BankCountry[]>([
    HOME_COUNTRY,
  ]);
  const [defaultUserCurrency, setDefaultUserCurrency] =
    useState<CountryCurrency>(() => currencyForCountry(HOME_COUNTRY));
  const [scope, setScope] = useState<LedgerScope>(() =>
    currencyForCountry(HOME_COUNTRY)
  );
  // Per-country settings tabs cannot use "All", so they fall back to the
  // country tab picked most recently (or the default country).
  const [lastCountry, setLastCountry] = useState<CountryCurrency>(() => {
    try {
      const raw = window.localStorage.getItem(LAST_COUNTRY_KEY);
      return raw && isCountryCurrency(raw)
        ? raw
        : currencyForCountry(HOME_COUNTRY);
    } catch {
      return currencyForCountry(HOME_COUNTRY);
    }
  });
  const scopeChanged = useRef(false);
  const hasStoredScopeRef = useRef(false);
  const userPickedScopeRef = useRef(false);
  const lastDefaultCurrencyRef = useRef<CountryCurrency | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [enabledScopes, setEnabledScopes] = useState<LedgerScope[]>(() => [
    currencyForCountry(HOME_COUNTRY),
  ]);
  const fallbackCountryScope: LedgerScope =
    scope !== "ALL"
      ? scope
      : enabledScopes.includes(lastCountry)
        ? lastCountry
        : enabledScopes.includes(defaultUserCurrency)
          ? defaultUserCurrency
          : (enabledScopes.find(isCountryCurrency) ??
            currencyForCountry(HOME_COUNTRY));
  // Account and dashboard settings are per country, so "All" is not offered there.
  const countryOnly =
    view === "settings" &&
    (settingsTab === "dashboard" || settingsTab === "accounts");
  const visibleLedgers = useMemo(
    () =>
      LEDGERS.filter(
        (l) =>
          enabledScopes.includes(l.scope) && !(countryOnly && l.scope === "ALL")
      ),
    [enabledScopes, countryOnly]
  );
  const [accountType, setAccountType] = useState<AccountType>("personal");
  const [currentUser, setCurrentUser] = useState(user);
  const hasPartner = Boolean(currentUser.shared_group_id);
  // Remembered tabs are read after mount so server and first client render match.
  const [tabsReady, setTabsReady] = useState(false);
  const [partner, setPartner] = useState<PartnerSummary | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const tourRef = useRef<TourApi>(null);
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgress>(
    DEFAULT_TUTORIAL_PROGRESS
  );
  const tutorialProgressRef = useRef<TutorialProgress>(DEFAULT_TUTORIAL_PROGRESS);
  const [onboardingPersonalCompleted, setOnboardingPersonalCompleted] =
    useState(false);
  const [tourActive, setTourActive] = useState(false);
  const tourActiveRef = useRef(false);
  const [tourPreview, setTourPreview] = useState<{
    partner?: boolean;
    multiCountry?: boolean;
  }>({});
  const [tourEntryType, setTourEntryType] = useState<TourEntryType | null>(null);
  const [tourMoveKind, setTourMoveKind] = useState<TourMoveKind | null>(null);
  const [tourListTab, setTourListTab] = useState<TourListTab | null>(null);
  const [tourSampleExpenseOpen, setTourSampleExpenseOpen] = useState(false);
  const tourSampleExpenseOpenRef = useRef(false);
  const newEntryModalOpenRef = useRef(false);
  const showPartnerToggle = hasPartner || Boolean(tourPreview.partner);
  const headerLedgers = useMemo(
    () =>
      tourPreview.multiCountry
        ? LEDGERS.filter((l) => !(countryOnly && l.scope === "ALL"))
        : visibleLedgers,
    [tourPreview.multiCountry, countryOnly, visibleLedgers]
  );
  const [tutorialOpenSignal, setTutorialOpenSignal] = useState(0);
  const [month, setMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [subscriptionFocusId, setSubscriptionFocusId] = useState<string | null>(
    null
  );
  const [subscriptionCancelAction, setSubscriptionCancelAction] =
    useState(false);
  const [listCategoryFilter, setListCategoryFilter] = useState<string | undefined>(
    undefined
  );
  const [listSubCategoryFilter, setListSubCategoryFilter] = useState<string | undefined>(
    undefined
  );
  const [fromExpenseChart, setFromExpenseChart] = useState(false);
  // The days a tapped chart slice covers; the list then shows that period's chart entries.
  const [listPeriod, setListPeriod] = useState<ChartPeriod | null>(null);
  const [listRangeMode, setListRangeMode] = useState<ListPeriod>("month");
  const [chartListTxs, setChartListTxs] = useState<Transaction[]>([]);
  // Bumped when the List tab is opened, so it starts fresh (all accounts and categories).
  const [listKey, setListKey] = useState(0);
  // The list keeps the dashboard's scroll position otherwise, so open it at the top.
  useEffect(() => {
    if (view === "list") window.scrollTo({ top: 0 });
  }, [view]);
  // Going back from a chart's detail list lands on the expense ratio card, not the top.
  const [scrollToExpense, setScrollToExpense] = useState(false);
  useEffect(() => {
    if (!scrollToExpense || view !== "dashboard") return;
    // The card renders after the dashboard data loads, so wait for it.
    let tries = 0;
    const timer = window.setInterval(() => {
      const card = document.getElementById("expense-ratio-card");
      tries += 1;
      if (card) card.scrollIntoView({ block: "start" });
      if (card || tries >= 30) {
        window.clearInterval(timer);
        setScrollToExpense(false);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [scrollToExpense, view]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [pendingOccurrences, setPendingOccurrences] = useState<
    SubscriptionOccurrence[]
  >([]);
  const [presets, setPresets] = useState<CategoryPresets | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const bumpVersion = useCallback(() => setVersion((v) => v + 1), []);
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  const handlePullRefresh = useCallback(async () => {
    bumpVersion();
    const started = Date.now();
    let sawLoading = false;
    await new Promise<void>((resolve) => {
      const id = window.setInterval(() => {
        if (loadingRef.current) sawLoading = true;
        const elapsed = Date.now() - started;
        if (sawLoading && !loadingRef.current) {
          window.clearInterval(id);
          resolve();
          return;
        }
        // Dashboard / settings / stocks may refresh without AppShell loading.
        if (!sawLoading && elapsed > 700) {
          window.clearInterval(id);
          resolve();
          return;
        }
        if (elapsed > 8_000) {
          window.clearInterval(id);
          resolve();
        }
      }, 50);
    });
  }, [bumpVersion]);

  const [modalDate, setModalDate] = useState<Date | null>(null);
  const [modalCurrency, setModalCurrency] = useState<Currency>("CAD");
  const [taxPercent, setTaxPercent] = useState(() => salesTaxPercent(null));
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [directSubscriptionDraft, setDirectSubscriptionDraft] =
    useState<SubscriptionDraft | null>(null);
  const [expenseReturnDraft, setExpenseReturnDraft] =
    useState<ExpenseReturnDraft | null>(null);
  const [returnDraftNonce, setReturnDraftNonce] = useState(0);

  const [aiParsing, setAiParsing] = useState(false);
  const [scanPercent, setScanPercent] = useState(0);
  const [parsedData, setParsedData] = useState<any>(null);
  const [settleExpense, setSettleExpense] = useState<Transaction | null>(null);
  const [refundExpense, setRefundExpense] = useState<Transaction | null>(null);
  const [stockTradeInitial, setStockTradeInitial] = useState<{
    side: "buy" | "sell";
    accountId?: string;
  } | null>(null);
  const [scanQueue, setScanQueue] = useState<
    { id: string; file: File; previewUrl: string | null }[]
  >([]);
  const [scanQueueOpen, setScanQueueOpen] = useState(false);
  useEscapeKey(() => setScanQueueOpen(false), scanQueueOpen && !aiParsing);
  const [scanQueueError, setScanQueueError] = useState<string | null>(null);
  const [recentScans, setRecentScans] = useState<ScanDraft[]>([]);
  const [scanRestored, setScanRestored] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const scanMoreInputRef = useRef<HTMLInputElement>(null);
  const MAX_SCAN_FILES = 15;

  function enqueueScanFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    const list = Array.from(fileList as FileList | File[]);
    const accepted = list.filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf"
    );
    if (!accepted.length) {
      setScanQueueError(tScan("errorUnsupported"));
      return;
    }
    setScanQueueError(null);
    const room = MAX_SCAN_FILES - scanQueue.length;
    if (room <= 0) {
      setScanQueueError(tScan("errorMax", { max: MAX_SCAN_FILES }));
      return;
    }
    if (accepted.length > room) {
      setScanQueueError(tScan("errorMax", { max: MAX_SCAN_FILES }));
    }
    const entries = accepted.slice(0, room).map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
    }));
    setScanQueue((prev) => [...prev, ...entries]);
    void saveDrafts(entries);
    setScanQueueOpen(true);
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (scanMoreInputRef.current) scanMoreInputRef.current.value = "";
  }

  function clearScanQueue(finished = false) {
    const ids = scanQueue.map((q) => q.id);
    if (finished) {
      void markDone(ids).then(() => listDrafts()).then((all) =>
        setRecentScans(all.filter((d) => d.status === "done"))
      );
    } else {
      void deleteDrafts(ids);
    }
    setScanQueue((prev) => {
      prev.forEach((q) => {
        if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
      });
      return [];
    });
    setScanQueueError(null);
  }

  function removeScanQueued(id: string) {
    void deleteDrafts([id]);
    setScanQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    enqueueScanFiles(e.target.files);
  }

  async function startScanQueueAnalysis() {
    if (aiParsing || scanQueue.length === 0) return;
    try {
      setAiParsing(true);
      setScanQueueError(null);
      const files = scanQueue.map((q) => q.file);
      setScanPercent(0);
      const results = await parseReceiptsOrStatements(files, { onProgress: setScanPercent });
      const flat: any[] = [];
      for (const r of results as any[]) {
        if (Array.isArray(r?.transactions)) {
          for (const tx of r.transactions) {
            flat.push({
              ...tx,
              file_name: r.file_name,
              log_id: r.log_id,
              items: tx.items || [],
            });
          }
        } else if (r?.date != null) {
          flat.push(r);
        }
      }
      if (flat.length > 0) {
        const parsed = flat[0];
        setParsedData(flat);
        setModalDate(scanDate(parsed.date).date);
        setModalCurrency(parsed.currency || defaultUserCurrency);
        setScanQueueOpen(false);
        clearScanQueue(true);
      } else {
        setScanQueueError(tScan("errorInvalidResult"));
      }
    } catch (err: any) {
      console.error(err);
      setScanQueueError(translateError(err, tErrors, "aiFailed"));
    } finally {
      setAiParsing(false);
    }
  }

  const scopeLabel = tLedger(SCOPE_LABEL_KEY[scope]);

  // Bring back files from an interrupted or failed scan, and drop old finished ones.
  useEffect(() => {
    let cancelled = false;
    void purgeOldDone()
      .then(() => listDrafts())
      .then((all) => {
        if (cancelled) return;
        const pending = all.filter((d) => d.status === "pending");
        setRecentScans(all.filter((d) => d.status === "done"));
        if (pending.length === 0) return;
        setScanQueue((prev) => [
          ...prev,
          ...pending
            .filter((d) => !prev.some((q) => q.id === d.id))
            .map((d) => ({
              id: d.id,
              file: d.file,
              previewUrl: d.file.type.startsWith("image/")
                ? URL.createObjectURL(d.file)
                : null,
            })),
        ]);
        setScanRestored(pending.length);
        setScanQueueOpen(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function addRecentScans() {
    const files = recentScans.map((d) => d.file);
    void deleteDrafts(recentScans.map((d) => d.id));
    setRecentScans([]);
    enqueueScanFiles(files);
  }

  // Desktop: pasting an image from the clipboard adds it to the scan queue.
  // Subscriptions view has its own AI screenshot flow and must not redirect to TransactionModal.
  const pasteStateRef = useRef({ blocked: false });
  pasteStateRef.current.blocked =
    aiParsing ||
    modalDate !== null ||
    directSubscriptionDraft !== null ||
    view === "subscriptions";
  const enqueueRef = useRef(enqueueScanFiles);
  enqueueRef.current = enqueueScanFiles;

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (e.defaultPrevented || pasteStateRef.current.blocked) return;
      const items = Array.from(e.clipboardData?.items ?? []);
      const images = items
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f !== null);
      if (images.length === 0) return;
      e.preventDefault();
      enqueueRef.current(images);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(NAV_COLLAPSED_KEY);
    if (stored === "true") setNavCollapsed(true);
    const cachedTutorial = readCachedTutorialProgress();
    if (cachedTutorial) {
      tutorialProgressRef.current = cachedTutorial;
      setTutorialProgress(cachedTutorial);
    }
  }, []);

  useEffect(() => {
    const storedType = readStored(ACCOUNT_TYPE_KEY);
    if (
      storedType === "shared" &&
      currentUser.shared_group_id
    ) {
      setAccountType("shared");
    }
    const storedScope = readStored(SCOPE_KEY) as LedgerScope | null;
    if (storedScope && REMEMBERED_SCOPES.includes(storedScope)) {
      hasStoredScopeRef.current = true;
      setScope(storedScope);
    }
    const storedSettingsTab = readStored(SETTINGS_TAB_KEY) as SettingsTab | null;
    if (storedSettingsTab && SETTINGS_TABS.includes(storedSettingsTab)) {
      setSettingsTab(storedSettingsTab);
    }
    setTabsReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasPartner && accountType === "shared") {
      setAccountType("personal");
    }
  }, [hasPartner, accountType]);

  useEffect(() => {
    if (!tabsReady) return;
    writeStored(ACCOUNT_TYPE_KEY, accountType);
  }, [tabsReady, accountType]);

  useEffect(() => {
    if (!tabsReady || !settingsLoaded) return;
    if (hasStoredScopeRef.current || userPickedScopeRef.current) {
      writeStored(SCOPE_KEY, scope);
    }
  }, [tabsReady, settingsLoaded, scope]);

  useEffect(() => {
    if (!tabsReady) return;
    writeStored(SETTINGS_TAB_KEY, settingsTab);
  }, [tabsReady, settingsTab]);

  useEffect(() => {
    fetchInvitationMe()
      .then((status) => {
        setPartner(status.partner);
      })
      .catch(() => setPartner(null));
  }, []);

  useEffect(() => {
    fetchCategoryPresets()
      .then(setPresets)
      .catch(() => setPresets(null));
  }, []);

  useEffect(() => {
    let active = true;
    fetchUserSettings()
      .then((s) => {
        if (!active) return;
        const countries = enabledCountriesFromSettings(s);
        const scopes = ledgerScopesForCountries(countries);
        const defCurrency = defaultCurrency(s);
        const prevDefault = lastDefaultCurrencyRef.current;
        const defaultChanged =
          prevDefault !== null && prevDefault !== defCurrency;
        lastDefaultCurrencyRef.current = defCurrency;

        setEnabledCountries(countries);
        setEnabledScopes(scopes);
        setDefaultUserCurrency(defCurrency);
        setTaxPercent(salesTaxPercent(s.sales_tax_province));
        setOnboardingPersonalCompleted(Boolean(s.onboarding_personal_completed));
        const serverTutorial = normalizeTutorialProgress(s.tutorial);
        tutorialProgressRef.current = serverTutorial;
        setTutorialProgress(serverTutorial);
        writeCachedTutorialProgress(serverTutorial);
        setScope((prev) => {
          if (!scopes.includes(prev)) return defCurrency;
          if (defaultChanged) {
            userPickedScopeRef.current = false;
            hasStoredScopeRef.current = false;
            try {
              window.localStorage.removeItem(SCOPE_KEY);
            } catch {
              /* ignore */
            }
            return defCurrency;
          }
          if (!hasStoredScopeRef.current && !userPickedScopeRef.current) {
            return defCurrency;
          }
          return prev;
        });
        setModalCurrency((prev) =>
          defaultChanged || !scopes.includes(prev) ? defCurrency : prev
        );
        if (defaultChanged) {
          setLastCountry(defCurrency);
          writeStored(LAST_COUNTRY_KEY, defCurrency);
        }
      })
      .catch(() => {
        /* keep defaults */
      })
      .finally(() => {
        if (active) setSettingsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [version]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view");
    const subId = params.get("subscription");
    const action = params.get("action");
    // `?tour=<id>` starts a tour from the first step (testing and clip recording).
    const tourParam = params.get("tour");
    if (isView(viewParam)) setView(viewParam);
    if (subId) {
      setSubscriptionFocusId(subId);
      if (action === "cancel") setSubscriptionCancelAction(true);
    }
    if (tourParam) tourRef.current?.start(tourParam);
    if (viewParam || subId || tourParam) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(ACTIVE_VIEW_KEY, view);
  }, [view]);

  function toggleSettings() {
    if (view === "settings") {
      setView(previousView === "settings" ? "calendar" : previousView);
    } else {
      setPreviousView(view);
      setView("settings");
    }
  }

  function toggleNotifications() {
    if (view === "notifications") {
      setView(previousView === "notifications" ? "calendar" : previousView);
    } else {
      setPreviousView(view);
      setView("notifications");
    }
  }

  useEffect(() => {
    setWhatsNewUnseen(hasUnseenWhatsNew());
  }, []);

  // Keep the bell badge fresh: on load, every minute, and when the tab returns.
  useEffect(() => {
    let active = true;
    const refresh = () =>
      fetchUnreadNotificationCount()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => null);
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function openNotification(item: AppNotification) {
    const target: LedgerScope = isCountryCurrency(item.currency)
      ? item.currency
      : defaultUserCurrency;
    if (hasPartner) setAccountType("shared");
    if (enabledScopes.includes(target)) setScope(target);
    if (item.tx_date) setMonth(parseDate(item.tx_date));
    setView("list");
    // Open the entry itself; if it is gone, the list is all there is to show.
    fetchTransaction(item.transaction_id)
      .then(openEdit)
      .catch(() => null);
  }

  function openView(next: View, opts?: { triggerFirstUse?: boolean }) {
    if (next === "settings") {
      if (view !== "settings") setPreviousView(view);
      setView("settings");
      if (opts?.triggerFirstUse !== false && settingsTab === "partner") {
        maybeStartFirstUseTour("partner-open", "partner");
      }
      return;
    }
    if (next === "list") {
      setListCategoryFilter(undefined);
      setListSubCategoryFilter(undefined);
      setFromExpenseChart(false);
      setListPeriod(null);
      setListRangeMode("month");
      setTourListTab(null);
      setListKey((k) => k + 1);
      bumpVersion();
    }
    setView(next);
    if (opts?.triggerFirstUse !== false) {
      if (next === "subscriptions") {
        maybeStartFirstUseTour("subs-view", "subs");
      } else if (next === "stocks") {
        maybeStartFirstUseTour("stocks-view", "stocks");
      } else if (next === "dashboard") {
        maybeStartFirstUseTour("dashboard-view", "dashboard");
      }
    }
  }

  function handleSettingsTabChange(nextTab: SettingsTab) {
    setSettingsTab(nextTab);
    if (nextTab === "partner") {
      maybeStartFirstUseTour("partner-open", "partner");
    }
  }

  useEffect(() => {
    if (countryOnly && scope === "ALL") setScope(fallbackCountryScope);
  }, [countryOnly, scope, fallbackCountryScope]);

  useEffect(() => {
    if (!scopeChanged.current) {
      scopeChanged.current = true;
      return;
    }
    if (!isCountryCurrency(scope)) return;
    setLastCountry(scope);
    try {
      window.localStorage.setItem(LAST_COUNTRY_KEY, scope);
    } catch {
      /* storage unavailable: keep it in memory only */
    }
  }, [scope]);

  // Materialize due subscriptions when ledger type changes (not on every data bump).
  useEffect(() => {
    if (!tabsReady) return;
    syncSubscriptions(accountType).catch(() => {
      /* non-blocking */
    });
  }, [accountType, tabsReady]);

  // A list opened from a chart slice shows the entries the slices were built from.
  useEffect(() => {
    if (!listPeriod || view !== "list") return;
    let active = true;
    const effectivePeriod: ChartPeriod = {
      start: listPeriod.start,
      end: listPeriod.end,
      currency: scope === "ALL" ? undefined : scope,
    };
    loadChartRules(accountType)
      .then((rules) => fetchChartTransactions(accountType, effectivePeriod, rules))
      .then((rows) => {
        if (active) setChartListTxs(rows);
      })
      .catch(() => {
        if (active) setChartListTxs([]);
      });
    return () => {
      active = false;
    };
  }, [listPeriod, view, accountType, scope, version]);

  // Load ledger transactions / pending for the selected month & scope.
  useEffect(() => {
    if (!tabsReady || !settingsLoaded) return;
    let active = true;
    setLoading(true);
    const monthStr = monthKey(month);
    const txFilters = { month: monthStr, accountType };
    const pendingFilters = { month: monthStr, accountType };
    const txLoader =
      scope === "ALL"
        ? fetchAllTransactions(txFilters)
        : fetchTransactions({ ...txFilters, currency: scope });
    const pendingLoader =
      scope === "ALL"
        ? fetchAllPendingOccurrences(pendingFilters)
        : fetchPendingOccurrences({ ...pendingFilters, currency: scope });

    Promise.allSettled([txLoader, pendingLoader])
      .then(([txRes, pendingRes]) => {
        if (!active) return;
        setTransactions(txRes.status === "fulfilled" ? txRes.value : []);
        setPendingOccurrences(pendingRes.status === "fulfilled" ? pendingRes.value : []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, accountType, month, version, tabsReady, settingsLoaded]);

  function toggleNavCollapsed() {
    setNavCollapsed((v) => {
      const next = !v;
      window.localStorage.setItem(NAV_COLLAPSED_KEY, String(next));
      return next;
    });
  }

  function handleLogout() {
    void signOut().finally(onLogout);
  }

  function handleInvite() {
    setInviteOpen(true);
    maybeStartFirstUseTour("partner-open", "partner");
  }

  function handleInviteLinked() {
    fetchCurrentUser().then((u) => {
      if (u) setCurrentUser(u);
    });
    fetchInvitationMe().then((status) => {
      setPartner(status.partner);
    });
  }

  function handleInviteUnlinked() {
    setPartner(null);
    setCurrentUser((prev) => ({ ...prev, shared_group_id: null }));
    if (accountType === "shared") {
      setAccountType("personal");
    }
    bumpVersion();
  }

  /** Entries that repeat can also be registered as subscriptions; skip ones that already are. */
  async function offerSubscriptions(drafts: SubscriptionDraft[]) {
    const known: Record<string, Subscription[]> = {};
    const fresh: SubscriptionDraft[] = [];
    for (const draft of drafts) {
      const key = `${draft.accountType}|${draft.currency}`;
      if (!known[key]) {
        known[key] = await fetchSubscriptions({
          accountType: draft.accountType,
          currency: draft.currency,
        }).catch(() => []);
      }
      const name = draft.name.trim().toLowerCase();
      const exists = known[key].some(
        (s) =>
          s.name.trim().toLowerCase() === name ||
          (s.merchant ?? "").trim().toLowerCase() === name
      );
      if (!exists) fresh.push(draft);
    }
    if (fresh.length > 0) setSubscriptionOffer((prev) => [...prev, ...fresh]);
  }

  function startSubscriptionDrafts() {
    const drafts = subscriptionOffer;
    setSubscriptionOffer([]);
    setModalDate(null);
    setEditingTransaction(null);
    setStockTradeInitial(null);
    setSubscriptionQueue(drafts);
    if (scope !== "ALL" && drafts[0]) setScope(drafts[0].currency);
    setView("subscriptions");
  }

  function handleSaved() {
    newEntryModalOpenRef.current = false;
    tourSampleExpenseOpenRef.current = false;
    setTourSampleExpenseOpen(false);
    setModalDate(null);
    setEditingTransaction(null);
    setSettleExpense(null);
    setRefundExpense(null);
    setStockTradeInitial(null);
    setParsedData(null);
    setExpenseReturnDraft(null);
    setTourEntryType(null);
    setTourMoveKind(null);
    bumpVersion();
    signal("txSaved");
  }

  function closeModal() {
    newEntryModalOpenRef.current = false;
    tourSampleExpenseOpenRef.current = false;
    setTourSampleExpenseOpen(false);
    setModalDate(null);
    setEditingTransaction(null);
    setSettleExpense(null);
    setRefundExpense(null);
    setStockTradeInitial(null);
    setParsedData(null);
    setExpenseReturnDraft(null);
    setTourEntryType(null);
    setTourMoveKind(null);
  }

  const [subscriptionOffer, setSubscriptionOffer] = useState<SubscriptionDraft[]>([]);
  const [subscriptionQueue, setSubscriptionQueue] = useState<SubscriptionDraft[]>([]);

  function handleSwitchToRecurring(
    subDraft: SubscriptionDraft,
    returnDraft: ExpenseReturnDraft
  ) {
    closeModal();
    setExpenseReturnDraft(returnDraft);
    setDirectSubscriptionDraft(subDraft);
  }

  function handleBackFromSubscription(values: SubscriptionBackValues) {
    setDirectSubscriptionDraft(null);
    if (!expenseReturnDraft) return;
    const keepNoteOnly =
      !expenseReturnDraft.merchant.trim() &&
      values.name === expenseReturnDraft.note.trim();
    const mergedDate = values.date || expenseReturnDraft.date;
    const merged: ExpenseReturnDraft = {
      ...expenseReturnDraft,
      amount: values.amount,
      merchant: keepNoteOnly ? "" : values.name,
      category: values.category,
      subCategory: values.subCategory,
      accountId: values.accountId,
      date: mergedDate,
    };
    setExpenseReturnDraft(merged);
    setReturnDraftNonce((n) => n + 1);
    setModalCurrency(merged.currency);
    setModalDate(parseDate(mergedDate));
  }

  function openModal(date: Date, opts?: { triggerFirstUse?: boolean }) {
    newEntryModalOpenRef.current = true;
    tourSampleExpenseOpenRef.current = false;
    setTourSampleExpenseOpen(false);
    setSettleExpense(null);
    setRefundExpense(null);
    setStockTradeInitial(null);
    setEditingTransaction(null);
    setExpenseReturnDraft(null);
    setTourEntryType(null);
    setTourMoveKind(null);
    setModalDate(date);
    setModalCurrency(resolveScopeCurrency(scope, defaultUserCurrency));
    if (opts?.triggerFirstUse !== false) {
      maybeStartFirstUseTour("basics-entry", "basics", "basics.type");
    }
  }

  function openStockTradeModal(opts?: {
    side?: "buy" | "sell";
    accountId?: string;
    currency?: Currency;
  }) {
    setSettleExpense(null);
    setEditingTransaction(null);
    setExpenseReturnDraft(null);
    setParsedData(null);
    setStockTradeInitial({
      side: opts?.side ?? "buy",
      accountId: opts?.accountId,
    });
    setModalCurrency(
      opts?.currency ?? resolveScopeCurrency(scope, defaultUserCurrency)
    );
    setModalDate(new Date());
  }

  function openSubscriptionById(subscriptionId: string, currency?: Currency) {
    setModalDate(null);
    setEditingTransaction(null);
    setStockTradeInitial(null);
    setSubscriptionFocusId(subscriptionId);
    setSubscriptionCancelAction(false);
    if (currency && scope !== "ALL") {
      setScope(currency);
    }
    setView("subscriptions");
  }

  // Leave the edit screen and open a new entry on the Settle tab for this expense.
  function startSettle(tx: Transaction) {
    setEditingTransaction(null);
    setRefundExpense(null);
    setExpenseReturnDraft(null);
    setStockTradeInitial(null);
    setSettleExpense(tx);
    setModalCurrency(tx.currency);
    setModalDate(new Date());
  }

  // Leave the edit screen and open a focused refund form for this expense.
  function startRefund(tx: Transaction) {
    setEditingTransaction(null);
    setSettleExpense(null);
    setStockTradeInitial(null);
    setExpenseReturnDraft(null);
    setRefundExpense(tx);
    setModalCurrency(tx.currency);
    setModalDate(new Date());
  }

  function openEdit(tx: Transaction) {
    newEntryModalOpenRef.current = false;
    tourSampleExpenseOpenRef.current = false;
    setTourSampleExpenseOpen(false);
    setSettleExpense(null);
    setRefundExpense(null);
    setStockTradeInitial(null);
    setExpenseReturnDraft(null);
    setEditingTransaction(tx);
    setModalCurrency(tx.currency);
    setModalDate(parseDate(tx.date));
  }

  function openSubscriptionFromPending(occ: SubscriptionOccurrence) {
    openSubscriptionById(occ.subscription_id, occ.currency);
  }

  async function handleSkipPendingOccurrence(occ: SubscriptionOccurrence) {
    const name = occ.subscription_name || tSub("defaultName");
    const dateLabel = formatSubscriptionDate(occ.due_date, locale);
    if (!window.confirm(tSub("skipConfirm", { name, date: dateLabel }))) {
      return;
    }
    try {
      await skipSubscriptionOccurrence(occ.id);
      bumpVersion();
    } catch (err) {
      alert(translateError(err, tErrors, "skipSubscriptionOccurrence"));
    }
  }

  // Tell a running tour when the entry form opens or closes.
  const entryModalOpen = Boolean(modalDate && presets);
  const entryModalWasOpen = useRef(false);
  useEffect(() => {
    if (entryModalOpen === entryModalWasOpen.current) return;
    entryModalWasOpen.current = entryModalOpen;
    signal(entryModalOpen ? "entryModalOpened" : "entryModalClosed");
  }, [entryModalOpen]);

  const persistTutorialProgress = useCallback(async (next: TutorialProgress) => {
    const normalized = normalizeTutorialProgress(next);
    tutorialProgressRef.current = normalized;
    setTutorialProgress(normalized);
    writeCachedTutorialProgress(normalized);
    const saved = await saveTutorialProgress(normalized);
    const synced = normalizeTutorialProgress(saved.tutorial ?? normalized);
    tutorialProgressRef.current = synced;
    setTutorialProgress(synced);
    writeCachedTutorialProgress(synced);
  }, []);

  const handleTourActiveChange = useCallback((active: boolean) => {
    tourActiveRef.current = active;
    setTourActive(active);
    if (!active) {
      setTourPreview({});
      setTourMoveKind(null);
      setTourListTab(null);
      if (tourSampleExpenseOpenRef.current) {
        tourSampleExpenseOpenRef.current = false;
        newEntryModalOpenRef.current = false;
        setTourSampleExpenseOpen(false);
        setModalDate(null);
        setEditingTransaction(null);
      }
    }
  }, []);

  const handleBeforeStepSetup = useCallback(() => {
    setTourPreview({});
  }, []);

  const handleTourComplete = useCallback(
    (moduleId: TutorialModuleId) => {
      const next = mergeCompletedModule(tutorialProgressRef.current, moduleId);
      void persistTutorialProgress(next).catch(() => null);
    },
    [persistTutorialProgress]
  );

  const handleOfferStart = useCallback(() => {
    const next: TutorialProgress = {
      ...tutorialProgressRef.current,
      offer_shown: true,
    };
    void persistTutorialProgress(next).catch(() => null);
    tourRef.current?.start("basics");
  }, [persistTutorialProgress]);

  const handleOfferDismiss = useCallback(() => {
    const next: TutorialProgress = {
      ...tutorialProgressRef.current,
      offer_shown: true,
      dismissed: true,
    };
    void persistTutorialProgress(next).catch(() => null);
  }, [persistTutorialProgress]);

  function maybeStartFirstUseTour(
    triggerId: string,
    moduleId: TutorialModuleId,
    stepId?: string
  ) {
    if (!settingsLoaded || !onboardingPersonalCompleted) return;
    if (tourActiveRef.current) return;
    if (tutorialProgressRef.current.completed.includes(moduleId)) return;
    if (hasSeenFirstUseTour(currentUser.id, triggerId)) return;
    if (tourRef.current?.start(moduleId, { stepId })) {
      markFirstUseTourSeen(currentUser.id, triggerId);
    }
  }

  const handleTourReturn = useCallback((returnTo: TourReturnTo) => {
    closeModal();
    setDirectSubscriptionDraft(null);
    setInviteOpen(false);
    setScanQueueOpen(false);
    if (isView(returnTo.view)) {
      openView(returnTo.view, { triggerFirstUse: false });
      if (
        returnTo.view === "settings" &&
        returnTo.tab &&
        (SETTINGS_TABS as readonly string[]).includes(returnTo.tab)
      ) {
        setSettingsTab(returnTo.tab as SettingsTab);
        setTutorialOpenSignal((n) => n + 1);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleResetTutorialProgress = useCallback(async () => {
    clearFirstUseTours(currentUser.id);
    const next = resetCompletedModules(tutorialProgressRef.current);
    await persistTutorialProgress(next);
  }, [currentUser.id, persistTutorialProgress]);

  const handleStartTour = useCallback(
    (tourId: TutorialModuleId, options?: TourStartOptions) => {
      tourRef.current?.start(tourId, {
        ...options,
        returnTo: options?.returnTo ?? { view: "settings", tab: "app" },
      });
    },
    []
  );

  const tourContext = useMemo(
    () => ({
      hasPartner,
      enabledCountryCount: enabledCountries.length,
    }),
    [hasPartner, enabledCountries.length]
  );

  // What a tour step may ask the app to do before it is shown.
  const tourSetup: TourSetupHandlers = {
    openView: ({ view: next }) => openView(next, { triggerFirstUse: false }),
    setAccountType: ({ accountType: next }) => {
      if (next === "shared" && !currentUser.shared_group_id) return;
      setAccountType(next);
    },
    setScope: ({ scope: next }) => {
      if (enabledScopes.includes(next)) setScope(next);
    },
    openSettingsTab: ({ tab }) => {
      openView("settings", { triggerFirstUse: false });
      setSettingsTab(tab);
    },
    expandFab: () => signal("expandFab"),
    openEntryModal: () => {
      if (!newEntryModalOpenRef.current) {
        openModal(new Date(), { triggerFirstUse: false });
      }
    },
    setEntryType: ({ entryType }) => {
      setTourEntryType(entryType);
      if (entryType !== "move") setTourMoveKind(null);
      signalEntryType(entryType);
    },
    setMoveKind: ({ kind }) => {
      setTourEntryType("move");
      setTourMoveKind(kind);
      signalMoveKind(kind);
    },
    setListTab: ({ tab }) => {
      setTourListTab(tab);
      signalListTab(tab);
    },
    setDashboardChartView: ({ chartView }) =>
      signalDashboardChartView(chartView),
    openSampleExpenseForTour: () => {
      const realExpense = transactions.find(
        (tx) =>
          tx.type === "expense" &&
          !tx.pair_kind &&
          !tx.is_stock_trade &&
          !isNonCashflowTransaction(tx) &&
          effectiveExpenseAmount(tx) > 0
      );
      const sample: Transaction = realExpense ?? {
        id: TOUR_SAMPLE_EXPENSE_ID,
        type: "expense",
        amount: 100,
        currency: defaultUserCurrency,
        category: canonicalizeCategory("Food"),
        sub_category: canonicalizeSubCategory("Dining / delivery"),
        merchant: "Sample Cafe",
        institution: null,
        settles_expense_id: null,
        owner_id: currentUser.id,
        date: new Date().toISOString().slice(0, 10),
        account_type: accountType,
        settled_amount: 0,
        refunded_amount: 0,
      };
      newEntryModalOpenRef.current = false;
      tourSampleExpenseOpenRef.current = true;
      setTourSampleExpenseOpen(true);
      setDirectSubscriptionDraft(null);
      setInviteOpen(false);
      setScanQueueOpen(false);
      setSettleExpense(null);
      setRefundExpense(null);
      setStockTradeInitial(null);
      setExpenseReturnDraft(null);
      setTourEntryType(null);
      setTourMoveKind(null);
      setEditingTransaction(sample);
      setModalCurrency(sample.currency);
      setModalDate(parseDate(sample.date));
    },
    openInviteModal: () => {
      closeModal();
      setDirectSubscriptionDraft(null);
      setScanQueueOpen(false);
      setInviteOpen(true);
      signal("openInviteModal");
    },
    openSubModal: () => signal("openSubModal"),
    openStockModal: () => signal("openStockModal"),
    previewPartner: ({ enabled }) =>
      setTourPreview((prev) => ({ ...prev, partner: enabled || undefined })),
    previewMultiCountry: ({ enabled }) =>
      setTourPreview((prev) => ({
        ...prev,
        multiCountry: enabled || undefined,
      })),
    closeModals: () => {
      closeModal();
      setDirectSubscriptionDraft(null);
      setInviteOpen(false);
      setScanQueueOpen(false);
    },
  };

  const navItemTourId = (id: View): string | undefined =>
    id === "dashboard"
      ? "nav-dashboard"
      : id === "list"
        ? "nav-list"
        : id === "subscriptions"
          ? "nav-subs"
          : id === "stocks"
            ? "nav-stocks"
            : undefined;

  const showTutorialOffer =
    settingsLoaded &&
    onboardingPersonalCompleted &&
    !tutorialProgress.offer_shown &&
    !tourActive &&
    !modalDate &&
    !scanQueueOpen &&
    !inviteOpen &&
    subscriptionOffer.length === 0;

  const modalDayTransactions = modalDate
    ? transactions.filter(
        (tx) => dayKey(parseDate(tx.date)) === dayKey(modalDate)
      )
    : [];

  const modalDayPending = modalDate
    ? pendingOccurrences.filter(
        (occ) => isoDayKey(occ.due_date) === dayKey(modalDate)
      )
    : [];

  const [navStyle] = useNavStyle();
  const isGlassNav = navStyle === "glass";
  const sidebarWidth = navCollapsed ? "md:w-16" : "md:w-60";
  const mainPad = isGlassNav
    ? navCollapsed
      ? "md:pl-22"
      : "md:pl-66"
    : navCollapsed
      ? "md:pl-16"
      : "md:pl-60";

  return (
    <div className="min-h-dvh bg-gray-50 dark:bg-black">
      <aside
        className={`hidden md:flex fixed ${sidebarWidth} flex-col px-3 transition-[width] duration-200 ${
          isGlassNav
            ? "inset-y-3 left-3 z-40 rounded-[20px] glass-sidebar py-5"
            : "inset-y-0 left-0 border-r glass-bar bg-white/60 dark:bg-gray-900/40 backdrop-blur-xl py-6"
        }`}
      >
        <div
          className={`flex ${navCollapsed ? "flex-col items-center gap-2" : "items-center gap-2"} px-1`}
        >
          <button
            type="button"
            onClick={() => openView("dashboard")}
            aria-label={tCommon("appName")}
            className={`pressable flex items-center gap-2 rounded-control-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
              navCollapsed ? "justify-center p-1" : "min-w-0 flex-1 text-left"
            }`}
          >
            <Wallet className="h-6 w-6 text-blue-500 shrink-0" aria-hidden />
            {!navCollapsed && (
              <span className="text-lg font-semibold tracking-tight truncate">
                {tCommon("appName")}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleNavCollapsed}
            aria-label={
              navCollapsed ? tNav("expandSidebar") : tNav("collapseSidebar")
            }
            className={`pressable rounded-control-sm p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white shrink-0 ${
              isGlassNav
                ? "hover:bg-black/5 dark:hover:bg-white/8"
                : "hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            {navCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </button>
        </div>

        <nav data-tour="nav" className="mt-8 space-y-1">
          {NAV.map((item) => {
            const label = tNav(item.labelKey);
            return (
              <button
                key={item.id}
                type="button"
                data-tour={navItemTourId(item.id)}
                onClick={() => openView(item.id)}
                aria-current={view === item.id ? "page" : undefined}
                title={navCollapsed ? label : undefined}
                className={`pressable ${isGlassNav ? "glass-hover" : ""} w-full flex items-center gap-3 rounded-control py-2.5 text-sm font-medium ${
                  navCollapsed ? "justify-center px-2" : "px-3"
                } ${
                  view === item.id
                    ? "bg-blue-500 text-white shadow-xs"
                    : isGlassNav
                      ? "text-gray-700 dark:text-gray-300 hover:bg-black/5 dark:hover:bg-white/8"
                      : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                <item.icon className="h-5 w-5 shrink-0" />
                {!navCollapsed && label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-1">
          {partner ? (
            <button
              type="button"
              data-tour="nav-partner"
              onClick={handleInvite}
              title={navCollapsed ? partner.name : undefined}
              className={`pressable w-full flex items-center gap-2 rounded-control py-2 text-sm font-medium text-gray-600 dark:text-gray-300 ${
                isGlassNav
                  ? "hover:bg-black/5 dark:hover:bg-white/8"
                  : "hover:bg-gray-100 dark:hover:bg-gray-800"
              } ${
                navCollapsed ? "justify-center px-2" : "px-3"
              }`}
            >
              {partner.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={partner.picture}
                  alt={partner.name}
                  className="h-8 w-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 dark:bg-gray-700 shrink-0">
                  <UserCheck className="h-4 w-4 text-green-500" />
                </span>
              )}
              {!navCollapsed && (
                <span className="flex-1 truncate text-left text-sm">
                  {partner.name}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              data-tour="nav-partner"
              onClick={handleInvite}
              title={navCollapsed ? tNav("invite") : undefined}
              className={`pressable w-full flex items-center gap-3 rounded-control py-2.5 text-sm font-medium text-gray-600 dark:text-gray-300 ${
                isGlassNav
                  ? "hover:bg-black/5 dark:hover:bg-white/8"
                  : "hover:bg-gray-100 dark:hover:bg-gray-800"
              } ${
                navCollapsed ? "justify-center px-2" : "px-3"
              }`}
            >
              <UserPlus className="h-5 w-5 shrink-0" />
              {!navCollapsed && tNav("invite")}
            </button>
          )}
          {!navCollapsed && (
            <div className="flex items-center gap-2 rounded-control px-3 py-2">
              {currentUser.picture && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentUser.picture}
                  alt={currentUser.name}
                  className="h-8 w-8 rounded-full"
                />
              )}
              <span className="flex-1 truncate text-sm">{currentUser.name}</span>
              <button
                type="button"
                onClick={handleLogout}
                aria-label={tNav("logout")}
                className="pressable rounded-control-sm p-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div
        className={`${mainPad} transition-[padding] duration-200 ${
          // Calendar on phones: the page is exactly one screen tall and the grid takes what is left.
          view === "calendar" ? "max-md:flex max-md:min-h-dvh max-md:flex-col" : ""
        }`}
      >
        <header
          className={`sticky top-0 z-40 ${
            isGlassNav
              ? "glass-header-shell pt-[max(0.5rem,calc(env(safe-area-inset-top)+6px))] md:pt-3"
              : "glass-bar border-b pt-[env(safe-area-inset-top)]"
          }`}
        >
          <div
            className={`mx-auto max-w-3xl px-3 sm:px-6 flex items-center gap-2 flex-nowrap ${
              isGlassNav ? "pb-2 pt-0.5 md:pb-2.5 md:pt-0" : "py-3"
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 min-[420px]:gap-2 min-w-0 flex-1">
              {!showPartnerToggle && headerLedgers.length <= 1 ? (
                <button
                  type="button"
                  onClick={() => openView("dashboard")}
                  aria-label={tCommon("appName")}
                  className={
                    isGlassNav
                      ? "pressable glass-chrome-pill flex h-11 items-center gap-2 rounded-pill px-3.5 md:hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
                      : "pressable flex items-center gap-2 rounded-control-sm md:hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
                  }
                >
                  <Wallet className="h-5 w-5 text-blue-500 shrink-0" aria-hidden />
                  <span className="text-base font-semibold tracking-tight text-gray-900 dark:text-white truncate">
                    {tCommon("appName")}
                  </span>
                </button>
              ) : isGlassNav ? (
                <button
                  type="button"
                  onClick={() => openView("dashboard")}
                  aria-label={tCommon("appName")}
                  className="pressable glass-chrome-pill hidden min-[420px]:inline-flex md:hidden h-11 w-11 shrink-0 items-center justify-center rounded-pill focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Wallet className="h-5 w-5 text-blue-500" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openView("dashboard")}
                  aria-label={tCommon("appName")}
                  className="pressable hidden min-[420px]:inline-flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-control-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Wallet className="h-6 w-6 text-blue-500 shrink-0" aria-hidden />
                </button>
              )}
              {(showPartnerToggle || headerLedgers.length > 1) && (
                <div
                  className={
                    isGlassNav
                      ? `flex flex-1 min-w-0 items-center gap-1.5 min-[420px]:gap-2 ${
                          headerLedgers.length > 1 ? "md:flex-1" : "md:flex-none"
                        }`
                      : `flex min-w-0 items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none [&::-webkit-scrollbar]:hidden md:overflow-visible ${
                          headerLedgers.length > 1 ? "flex-1" : "flex-none"
                        }`
                  }
                >
                  {showPartnerToggle && (
                    <div
                      data-tour="ledger-type"
                      data-glass-host=""
                      role="radiogroup"
                      className={`flex items-stretch min-w-0 ${
                        isGlassNav
                          ? `glass-chrome-pill relative isolate h-11 rounded-pill p-0.5 sm:p-1 ${
                              headerLedgers.length > 1
                                ? "flex-auto md:flex-1"
                                : "flex-1 md:flex-none"
                            }`
                          : `seg-track ${
                              headerLedgers.length > 1 ? "flex-auto sm:flex-1" : "flex-none"
                            }`
                      }`}
                    >
                      {isGlassNav && <GlassLens value={accountType} />}
                      {(["personal", "shared"] as AccountType[]).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            if (!hasPartner) return;
                            setAccountType(type);
                          }}
                          role="radio"
                          aria-checked={accountType === type}
                          className={`inline-flex items-center justify-center flex-auto md:flex-1 px-1 min-[400px]:px-2 md:px-4 text-[11px] min-[400px]:text-xs sm:text-sm font-medium whitespace-nowrap ${
                            isGlassNav
                              ? `relative h-full rounded-pill ${
                                  accountType === type
                                    ? "text-gray-900 dark:text-white in-data-glass-traveling:text-gray-600 dark:in-data-glass-traveling:text-gray-300"
                                    : "text-gray-600 dark:text-gray-300"
                                }`
                              : `pressable py-1.5 ${
                                  accountType === type ? "seg-thumb" : "seg-item"
                                }`
                          }`}
                        >
                          {isGlassNav && accountType === type && (
                            <span
                              aria-hidden="true"
                              data-glass-highlight=""
                              className="absolute inset-0 rounded-full bg-white shadow-xs dark:bg-gray-600 in-data-glass-moving:opacity-0"
                            />
                          )}
                          <span className="relative z-20">{tAccountType(type)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {headerLedgers.length > 1 && (
                    <div
                      data-tour="ledger-scope"
                      data-glass-host=""
                      role="radiogroup"
                      className={`flex items-stretch min-w-0 ${
                        isGlassNav
                          ? `glass-chrome-pill relative isolate h-11 rounded-pill p-0.5 sm:p-1 ${
                              showPartnerToggle
                                ? "flex-auto md:flex-[1.4]"
                                : "flex-1 md:flex-none"
                            }`
                          : `seg-track ${
                              showPartnerToggle
                                ? "flex-auto sm:flex-[1.4]"
                                : "flex-1 sm:flex-none"
                            }`
                      }`}
                    >
                      {isGlassNav && <GlassLens value={scope} />}
                      {headerLedgers.map((l) => (
                        <button
                          key={l.scope}
                          type="button"
                          onClick={() => {
                            if (!enabledScopes.includes(l.scope)) return;
                            userPickedScopeRef.current = true;
                            setScope(l.scope);
                          }}
                          role="radio"
                          aria-checked={scope === l.scope}
                          className={`inline-flex items-center justify-center flex-auto md:flex-1 px-1 min-[400px]:px-2 md:px-4 text-[11px] min-[400px]:text-xs sm:text-sm font-medium whitespace-nowrap ${
                            isGlassNav
                              ? `relative h-full rounded-pill ${
                                  scope === l.scope
                                    ? "text-gray-900 dark:text-white in-data-glass-traveling:text-gray-600 dark:in-data-glass-traveling:text-gray-300"
                                    : "text-gray-600 dark:text-gray-300"
                                }`
                              : `pressable py-1.5 ${
                                  scope === l.scope ? "seg-thumb" : "seg-item"
                                }`
                          }`}
                        >
                          {isGlassNav && scope === l.scope && (
                            <span
                              aria-hidden="true"
                              data-glass-highlight=""
                              className="absolute inset-0 rounded-full bg-white shadow-xs dark:bg-gray-600 in-data-glass-moving:opacity-0"
                            />
                          )}
                          <span className="relative z-20">{ledgerTabLabel(l.labelKey, tLedger, tCommon)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div
                className={`flex shrink-0 items-center ${
                  !showPartnerToggle && headerLedgers.length <= 1 ? "ml-auto" : "md:ml-auto"
                } ${
                  isGlassNav
                    ? "glass-chrome-pill h-11 rounded-pill p-0.5"
                    : "gap-1 sm:gap-2"
                }`}
              >
                {!showPartnerToggle && (
                  <button
                    type="button"
                    onClick={handleInvite}
                    aria-label={tNav("invite")}
                    title={tNav("invite")}
                    className={`pressable md:hidden shrink-0 inline-flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isGlassNav ? "h-10 w-10 rounded-pill" : "h-11 w-11 rounded-control"
                    }`}
                  >
                    <UserPlus className="h-5 w-5" />
                  </button>
                )}
                <NotificationBell
                  count={unreadCount}
                  dot={whatsNewUnseen}
                  active={view === "notifications"}
                  onClick={toggleNotifications}
                  pill={isGlassNav}
                  dataTour="nav-notifications"
                />
                <button
                  type="button"
                  onClick={toggleSettings}
                  aria-label={tNav("settings")}
                  aria-pressed={view === "settings"}
                  className={`pressable md:hidden shrink-0 inline-flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isGlassNav ? "h-10 w-10 rounded-pill" : "h-11 w-11 rounded-control"
                  } ${
                    view === "settings"
                      ? "bg-blue-500 text-white"
                      : "text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  <Settings className="h-5 w-5" />
                </button>
                {isGlassNav && (
                  <div className="hidden md:inline-flex items-center">
                    <ThemeToggle pill />
                  </div>
                )}
              </div>
            </div>

            {!isGlassNav && (
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <ThemeToggle />
              </div>
            )}
          </div>
        </header>

        {currentUser.is_guest && <GuestBanner />}

        <main
          className={`mx-auto w-full max-w-3xl px-4 sm:px-6 ${
            view === "settings" ? "pt-5" : "pt-1 sm:pt-5"
          } md:pb-10 ${
            // Calendar on phones: only clear the floating tab pill so the grid can fill the screen.
            view === "calendar"
              ? "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col pb-[calc(var(--mobile-nav-clearance)+0.5rem)]"
              : "pb-[calc(var(--mobile-nav-clearance)+4.25rem)]"
          }`}
        >
          <PullToRefresh
            className={view === "calendar" ? "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col" : undefined}
            onRefresh={handlePullRefresh}
            disabled={
              Boolean(modalDate) ||
              Boolean(editingTransaction) ||
              Boolean(directSubscriptionDraft) ||
              scanQueueOpen ||
              aiParsing
            }
          >
          {view === "notifications" ? null : view === "settings" ? (
            <div className="mb-4">
              <div className="flex md:hidden items-center gap-2.5">
                <Wallet
                  className="h-7 w-7 text-blue-500 shrink-0"
                  aria-hidden
                />
                <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white whitespace-nowrap">
                  {tCommon("appName")}
                </h1>
                <div className="ml-auto flex items-center gap-2">
                  <ThemeToggle round />
                  {currentUser.picture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentUser.picture}
                      alt={currentUser.name}
                      title={currentUser.name}
                      className="h-9 w-9 rounded-full object-cover ring-2 ring-white dark:ring-gray-900"
                    />
                  ) : (
                    <span
                      title={currentUser.name}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 text-xs font-bold ring-2 ring-white dark:ring-gray-900"
                    >
                      {(currentUser.name || "?").slice(0, 1)}
                    </span>
                  )}
                </div>
              </div>
              <h1 className="hidden md:block text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
                {tNav("settings")}
              </h1>
            </div>
          ) : (
          <div
            data-tour="ledger-month"
            className="mb-1 sm:mb-4 flex shrink-0 items-center justify-between gap-2"
          >
            {(() => {
              const listCustomRange =
                view === "list" && !fromExpenseChart && listRangeMode !== "month";
              const isAllTimeList = listCustomRange && listRangeMode === "all";
              const rangeSpan =
                listRangeMode === "3m" ? 3 : listRangeMode === "6m" ? 6 : 1;
              const customMonthLabel =
                listCustomRange && !isAllTimeList
                  ? monthRangeLabel(
                      addMonths(month, -(rangeSpan - 1)),
                      month,
                      locale
                    )
                  : undefined;
              return (
                <>
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    {isAllTimeList ? (
                      <h1 className="shrink-0 whitespace-nowrap text-lg sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
                        {tList("allTimeHeader")}
                      </h1>
                    ) : view === "calendar" ||
                      view === "list" ||
                      view === "subscriptions" ||
                      view === "stocks" ||
                      view === "dashboard" ? (
                      <MonthPicker
                        value={month}
                        onChange={setMonth}
                        locale={locale}
                        label={customMonthLabel}
                        triggerClassName={customMonthLabel ? "min-w-0 truncate" : "shrink-0"}
                        titleClassName={
                          customMonthLabel
                            ? "whitespace-nowrap text-base sm:text-3xl"
                            : "whitespace-nowrap text-lg sm:text-3xl"
                        }
                      />
                    ) : (
                      <h1 className="shrink-0 whitespace-nowrap text-lg sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
                        {monthLabel(month, locale)}
                      </h1>
                    )}
                    {enabledCountries.length > 1 && (
                      <p className="min-w-0 truncate text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                        <span aria-hidden>· </span>
                        {scopeLabel}
                      </p>
                    )}
                  </div>
                  {!isAllTimeList && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMonth((m) => addMonths(m, -1))}
                        aria-label={tCommon("previousMonth")}
                        className="rounded-lg p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMonth(() => {
                            const n = new Date();
                            return new Date(n.getFullYear(), n.getMonth(), 1);
                          })
                        }
                        className="whitespace-nowrap rounded-lg px-1.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        {tCommon("thisMonth")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMonth((m) => addMonths(m, 1))}
                        aria-label={tCommon("nextMonth")}
                        className="rounded-lg p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          )}

          {view === "notifications" ? (
            <NotificationsView
              hasPartner={hasPartner}
              onUnreadChange={setUnreadCount}
              onWhatsNewSeen={() => setWhatsNewUnseen(false)}
              onOpenNotification={openNotification}
            />
          ) : accountType === "shared" && !hasPartner ? (
            <div className="card-inset p-6 text-center space-y-4">
              <p className="text-base text-gray-700 dark:text-gray-300">
                {tInvite("sharedEmpty")}
              </p>
              <button
                type="button"
                onClick={handleInvite}
                className="bg-blue-500 hover:bg-blue-600 active:bg-blue-700 text-white font-semibold rounded-xl px-4 py-3 transition-colors"
              >
                {tInvite("sharedEmptyCta")}
              </button>
            </div>
          ) : loading &&
          view !== "dashboard" &&
          view !== "subscriptions" &&
          view !== "settings" ? (
            <div className="h-64 w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
          ) : view === "calendar" ? (
            <CalendarView
              month={month}
              scope={scope}
              enabledCountries={enabledCountries}
              transactions={transactions}
              pendingOccurrences={pendingOccurrences}
              onDayClick={openModal}
              onPendingClick={openSubscriptionFromPending}
            />
          ) : view === "list" ? (
            <ListView
              key={listKey}
              scope={scope}
              accountType={accountType}
              month={month}
              period={listRangeMode}
              onPeriodChange={setListRangeMode}
              presets={presets}
              transactions={listPeriod ? chartListTxs : transactions}
              pendingOccurrences={listPeriod ? [] : pendingOccurrences}
              refreshKey={version}
              onEditTransaction={openEdit}
              onAddTransaction={() => openModal(new Date())}
              onDeleted={bumpVersion}
              onPendingClick={openSubscriptionFromPending}
              initialCategoryFilter={listCategoryFilter}
              initialSubCategoryFilter={listSubCategoryFilter}
              initialTypeFilter={tourListTab ?? undefined}
              fromExpenseChart={fromExpenseChart}
              onBackToDashboard={() => {
                setView("dashboard");
                setFromExpenseChart(false);
                setScrollToExpense(true);
              }}
            />
          ) : view === "subscriptions" ? (
            <SubscriptionsView
              scope={scope}
              enabledCountries={enabledCountries}
              defaultCurrency={defaultUserCurrency}
              accountType={accountType}
              hasPartner={hasPartner}
              month={month}
              version={version}
              presets={presets}
              userEmail={currentUser.email}
              focusSubscriptionId={subscriptionFocusId}
              focusCancelAction={subscriptionCancelAction}
              draft={subscriptionQueue[0] ?? null}
              onDraftDone={() => setSubscriptionQueue((q) => q.slice(1))}
              onFocusHandled={() => {
                setSubscriptionFocusId(null);
                setSubscriptionCancelAction(false);
              }}
              onChanged={bumpVersion}
              onPresetsChange={setPresets}
            />
          ) : view === "stocks" ? (
            <StocksView
              accountType={accountType}
              ledgerScope={scope}
              enabledCountries={enabledCountries}
              defaultCurrency={defaultUserCurrency}
              version={version}
              onChanged={bumpVersion}
              onOpenStockTrade={openStockTradeModal}
            />
          ) : view === "import" ? (
            <ImportView
              scope={scope}
              accountType={accountType}
              presets={presets}
              month={month}
              onChanged={bumpVersion}
              onSubscriptions={(drafts) => void offerSubscriptions(drafts)}
              onOpenTransaction={openEdit}
            />
          ) : view === "settings" ? (
            <SettingsView
              onChanged={bumpVersion}
              onInvite={handleInvite}
              onLogout={handleLogout}
              onUnlinked={handleInviteUnlinked}
              partner={partner}
              accountType={accountType}
              scope={scope}
              tab={settingsTab}
              onTabChange={handleSettingsTabChange}
              tutorialProgress={tutorialProgress}
              tutorialOpenSignal={tutorialOpenSignal}
              onStartTour={handleStartTour}
              onResetTutorialProgress={handleResetTutorialProgress}
            />
          ) : (
            <DashboardView
              month={month}
              version={version}
              scope={scope}
              accountType={accountType}
              transactions={transactions}
              onChanged={bumpVersion}
              onOpenSettings={() => {
                setSettingsTab("dashboard");
                setView("settings");
              }}
              onNavigateToList={(cat, subCat, fromChart, period) => {
                setListCategoryFilter(cat);
                setListSubCategoryFilter(subCat || "all");
                setFromExpenseChart(!!fromChart);
                setChartListTxs([]);
                setListPeriod(fromChart ? period ?? null : null);
                setListRangeMode("month");
                setView("list");
              }}
            />
          )}
          </PullToRefresh>
        </main>
      </div>

      {/* Hidden Camera Input for Direct Receipt Capture */}
      <input
        type="file"
        ref={cameraInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept="image/*"
        capture="environment"
      />

      {scanQueueOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-queue-title"
          className="fixed inset-0 z-120 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => {
            if (!aiParsing) {
              setScanQueueOpen(false);
            }
          }}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-gray-900 rounded-t-sheet sm:rounded-sheet shadow-xl p-5 space-y-4 max-h-[88dvh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="scan-queue-title" className="text-lg font-bold text-gray-900 dark:text-white">
                  {tScan("title")}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {tScan("description", { count: scanQueue.length, max: MAX_SCAN_FILES })}
                </p>
              </div>
              <button
                type="button"
                disabled={aiParsing}
                onClick={() => setScanQueueOpen(false)}
                aria-label={tCommon("close")}
                className="inline-flex min-h-11 min-w-11 -m-3 items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {scanQueue.length > 0 ? (
              <ul className="grid grid-cols-4 gap-2">
                {scanQueue.map((q) => (
                  <li key={q.id} className="relative aspect-square">
                    {q.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={q.previewUrl}
                        alt=""
                        className="h-full w-full rounded-lg object-cover border border-gray-200 dark:border-gray-700"
                      />
                    ) : (
                      <div className="h-full w-full rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-xs font-bold text-gray-500 dark:text-gray-400">
                        PDF
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={aiParsing}
                      onClick={() => removeScanQueued(q.id)}
                      aria-label={tScan("remove")}
                      className="absolute -top-1.5 -right-1.5 rounded-full bg-gray-900/80 text-white p-0.5 after:absolute after:-inset-2"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">{tScan("empty")}</p>
            )}

            {scanRestored > 0 && (
              <p className="text-xs text-blue-600 dark:text-blue-400">
                {tScan("restored", { count: scanRestored })}
              </p>
            )}
            {scanQueueError && (
              <p className="text-xs text-red-500" role="alert">{scanQueueError}</p>
            )}
            {recentScans.length > 0 && !aiParsing && (
              <button
                type="button"
                onClick={addRecentScans}
                disabled={scanQueue.length >= MAX_SCAN_FILES}
                className="w-full rounded-xl border border-dashed border-gray-300 dark:border-gray-600 py-2 text-xs font-semibold text-gray-600 dark:text-gray-300 disabled:opacity-50"
              >
                {tScan("addRecent", { count: recentScans.length, days: DONE_KEEP_DAYS })}
              </button>
            )}

            <input
              ref={scanMoreInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => enqueueScanFiles(e.target.files)}
            />

            <div className="flex gap-2">
              <button
                type="button"
                disabled={aiParsing || scanQueue.length >= MAX_SCAN_FILES}
                onClick={() => scanMoreInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 py-2.5 text-sm font-semibold text-gray-800 dark:text-gray-100 disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4" />
                {tScan("add")}
              </button>
              <button
                type="button"
                disabled={aiParsing || scanQueue.length === 0}
                onClick={() => void startScanQueueAnalysis()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-500 hover:bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {aiParsing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {aiParsing ? tScan("analyzing") : tScan("start")}
              </button>
            </div>
            {scanQueue.length > 0 && !aiParsing && (
              <button
                type="button"
                onClick={() => clearScanQueue()}
                className="w-full inline-flex items-center justify-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-red-500 dark:hover:text-red-500"
              >
                <Trash2 className="h-3 w-3" />
                {tScan("clear")}
              </button>
            )}
          </div>
        </div>
      )}

      <AppUpdateWatcher />
      <TourProvider
        ref={tourRef}
        setup={tourSetup}
        context={tourContext}
        onComplete={handleTourComplete}
        onReturn={handleTourReturn}
        onBeforeStepSetup={handleBeforeStepSetup}
        onActiveChange={handleTourActiveChange}
      />

      {/* Floating Buttons Group — hidden on stocks/subscriptions (view-specific FAB) */}
      {view !== "stocks" && view !== "subscriptions" && (
        <FloatingActionStack
          key={view} // a new view starts again in the default corner
          onCamera={() => {
            if (aiParsing) {
              setScanQueueOpen(true);
            } else {
              cameraInputRef.current?.click();
            }
          }}
          onAdd={() => openModal(new Date())}
          cameraLabel={tNav("scanReceipt")}
          addLabel={tNav("addTransaction")}
          CameraIcon={Camera}
          AddIcon={Plus}
        />
      )}
      {aiParsing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-card p-6 shadow-2xl flex flex-col items-center space-y-4 max-w-xs text-center border border-gray-100 dark:border-gray-700">
            <Loader2 className="h-10 w-10 animate-spin text-blue-500" />
            <div>
              <p className="text-sm font-bold text-gray-900 dark:text-white">{tScan("loadingTitle")}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{tScan("loadingBody")}</p>
            </div>
            <ScanProgressBar percent={scanPercent} />
          </div>
        </div>
      )}

      {isGlassNav && (
        <div
          aria-hidden="true"
          className="glass-bottom-edge pointer-events-none fixed inset-x-0 bottom-0 z-30 h-16 md:hidden"
        />
      )}

      {isGlassNav ? (
        <nav
          data-tour="nav"
          className="glass-nav-pill md:hidden fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-pill p-1"
        >
          <div data-glass-host="" role="tablist" className="relative isolate grid grid-cols-5 items-stretch">
            <GlassLens value={view} />
            {MOBILE_NAV.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour={navItemTourId(item.id)}
                  onClick={() => openView(item.id)}
                  aria-current={active ? "page" : undefined}
                  role="tab"
                  aria-selected={active}
                  className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-pill px-0.5 py-1.5 text-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    active
                      ? "font-semibold text-blue-600 dark:text-blue-300 in-data-glass-traveling:text-gray-600 dark:in-data-glass-traveling:text-gray-400"
                      : "font-medium text-gray-600 dark:text-gray-400"
                  }`}
                >
                  {/* Opaque on purpose: the lens drops alpha, so a 20% blue would turn solid and hide the label. */}
                  {active && (
                    <span
                      aria-hidden="true"
                      data-glass-highlight=""
                      className="absolute inset-0 rounded-full bg-blue-50 dark:bg-[#1f3450] in-data-glass-moving:opacity-0"
                    />
                  )}
                  <item.icon className="relative z-20 h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="relative z-20 max-w-full truncate whitespace-nowrap leading-4">
                    {tNav(item.mobileLabelKey ?? item.labelKey)}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : (
        <nav
          data-tour="nav"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 glass-bar border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-5">
            {MOBILE_NAV.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour={navItemTourId(item.id)}
                  onClick={() => openView(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`pressable flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    active
                      ? "font-semibold text-blue-600 dark:text-blue-300"
                      : "font-medium text-gray-600 dark:text-gray-400"
                  }`}
                >
                  <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="max-w-full truncate whitespace-nowrap leading-4">
                    {tNav(item.mobileLabelKey ?? item.labelKey)}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {subscriptionOffer.length > 0 && (
        <SubscriptionOffer
          count={subscriptionOffer.length}
          onStart={startSubscriptionDrafts}
          onDismiss={() => setSubscriptionOffer([])}
        />
      )}

      {showTutorialOffer && (
        <TutorialOfferCard
          onStart={handleOfferStart}
          onDismiss={handleOfferDismiss}
        />
      )}

      {modalDate && presets && (
        <TransactionModal
          key={
            tourSampleExpenseOpen
              ? "tour-sample-expense"
              : refundExpense
                ? `refund-${refundExpense.id}`
                : settleExpense?.id ??
                  (stockTradeInitial
                    ? `stock-${stockTradeInitial.side}-${stockTradeInitial.accountId ?? "any"}`
                    : expenseReturnDraft
                      ? `return-${returnDraftNonce}`
                      : "entry")
          }
          settleExpense={settleExpense}
          refundExpense={refundExpense}
          stockTrade={stockTradeInitial}
          onStartSettle={startSettle}
          onStartRefund={startRefund}
          initialDraft={expenseReturnDraft}
          initialEntryType={tourEntryType}
          initialMoveKind={tourMoveKind}
          currency={modalCurrency}
          taxPercent={taxPercent}
          ledgerScope={scope}
          enabledCountries={enabledCountries}
          accountType={accountType}
          hasPartner={hasPartner}
          parsedTransactions={parsedData}
          allowCurrencyPick={
            scope === "ALL" &&
            !editingTransaction &&
            !stockTradeInitial &&
            enabledCountries.length > 1
          }
          onCurrencyChange={setModalCurrency}
          presets={presets}
          defaultDate={modalDate}
          onDateChange={setModalDate}
          dayTransactions={modalDayTransactions}
          dayPendingOccurrences={modalDayPending}
          editingTransaction={editingTransaction}
          onClose={closeModal}
          onSaved={handleSaved}
          onSubscriptionEntry={(draft) => void offerSubscriptions([draft])}
          onSwitchToRecurring={handleSwitchToRecurring}
          onSelectTransaction={openEdit}
          onSelectPendingOccurrence={openSubscriptionFromPending}
          onSkipPendingOccurrence={handleSkipPendingOccurrence}
          onPresetsChange={setPresets}
        />
      )}

      {directSubscriptionDraft && presets && (
        <SubscriptionRegisterModal
          currency={directSubscriptionDraft.currency}
          accountType={directSubscriptionDraft.accountType}
          hasPartner={hasPartner}
          presets={presets}
          draft={directSubscriptionDraft}
          userEmail={currentUser.email}
          onClose={() => {
            setDirectSubscriptionDraft(null);
            setExpenseReturnDraft(null);
          }}
          onBack={expenseReturnDraft ? handleBackFromSubscription : undefined}
          onSaved={() => {
            setDirectSubscriptionDraft(null);
            setExpenseReturnDraft(null);
            bumpVersion();
          }}
          onPresetsChange={setPresets}
        />
      )}

      {inviteOpen && (
        <InviteModal
          isGuest={currentUser.is_guest}
          onClose={() => setInviteOpen(false)}
          onLinked={handleInviteLinked}
          onUnlinked={handleInviteUnlinked}
        />
      )}

      <Toaster />
    </div>
  );
}
