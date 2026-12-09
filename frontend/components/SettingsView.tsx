"use client";

import { WHATS_NEW } from "@/lib/whats-new";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useInstallPrompt } from "@/lib/useInstallPrompt";
import React, { useState, useEffect } from "react";
import {
  Key,
  RotateCcw,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  Sparkles,
  LogOut,
  UserPlus,
  Settings,
  Users,
  CalendarDays,
  Coffee,
  Bug,
  Languages,
  Globe,
  LayoutGrid,
  Receipt,
  RefreshCw,
  Trash2,
  Unlink,
  Download,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import AccountsSettings from "@/components/AccountsSettings";
import AccountDefaultsSettings from "@/components/AccountDefaultsSettings";
import DashboardSettings from "@/components/DashboardSettings";
import LanguageSelect from "@/components/LanguageSelect";
import ThemeToggle from "@/components/ThemeToggle";
import DayPicker from "@/components/DayPicker";
import GeminiKeyGuide from "@/components/GeminiKeyGuide";
import InstallAppCard from "@/components/InstallAppCard";
import FeedbackModal from "@/components/FeedbackModal";
import TutorialSettingsCard from "@/components/tour/TutorialSettingsCard";
import type { TourStartOptions } from "@/components/tour/TourProvider";
import ExpenseRatioHiddenSettings from "@/components/ExpenseRatioHiddenSettings";
import InfoTip from "@/components/InfoTip";
import Dropdown from "@/components/ui/dropdown";
import Segmented from "@/components/ui/segmented";
import { useNavStyle, type NavStyle } from "@/lib/nav-style";
import {
  fetchUserSettings,
  saveGeminiApiKey,
  setSalesTaxProvince,
  setShareGeminiApiKey,
  unlinkPartnership,
  updateLedgerStartDate,
  updateUserSettings,
  resetUserData,
  downloadMyData,
  deleteMyAccount,
  updateActiveLocale,
  updateEnabledCountries,
  saveTutorialProgress,
  CategoryPickerMode,
  ResetScope,
  ResetAccountType,
  AccountType,
  LedgerScope,
  TutorialModuleId,
  TutorialProgress,
  UserSettings,
  PartnerSummary,
} from "@/lib/api";
import {
  normalizeTutorialProgress,
  resetCompletedModules,
} from "@/lib/tour/progress";
import {
  CANADA_PROVINCES,
  DEFAULT_SALES_TAX_PROVINCE,
  formatTaxPercent,
  isCanadaProvince,
  salesTaxPercent,
} from "@/lib/canada-tax";
import { dayKey } from "@/lib/date";
import { isApiError, translateError } from "@/lib/errors";
import { rememberUserLocale } from "@/lib/user-locale";
import type { BankCountry } from "@/lib/banks";
import {
  COUNTRIES,
  HOME_COUNTRY,
  defaultCountry,
  enabledCountriesFromSettings,
} from "@/lib/locale-countries";
import { BUY_ME_A_COFFEE_URL } from "@/lib/links";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_OPTIONS, type AppLocale } from "@/i18n/locales";

interface Props {
  onChanged: () => void;
  onInvite?: () => void;
  onLogout?: () => void;
  onUnlinked?: () => void;
  partner?: PartnerSummary | null;
  accountType: AccountType;
  scope: LedgerScope;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  tutorialProgress?: TutorialProgress;
  tutorialOpenSignal?: number;
  onStartTour?: (tourId: TutorialModuleId, options?: TourStartOptions) => void;
  onResetTutorialProgress?: () => Promise<void>;
}

export type SettingsTab =
  | "accounts"
  | "dashboard"
  | "entry"
  | "partner"
  | "app";

export const SETTINGS_TABS: SettingsTab[] = [
  "app",
  "dashboard",
  "accounts",
  "entry",
  "partner",
];

const TAB_LABEL_KEYS = {
  accounts: "tabAccounts",
  dashboard: "tabDashboard",
  entry: "tabEntry",
  partner: "tabPartner",
  app: "tabApp",
} as const;

const RESET_SCOPES: ResetScope[] = [
  "all",
  "ledger",
  "subscriptions",
  "stocks",
];

const RESET_ACCOUNT_TYPES: ResetAccountType[] = [
  "all",
  "personal",
  "shared",
];

/** Must match OnboardingWizard session keys. */
const ONBOARDING_STEP_KEY = "pairpocket_onboarding_step";
const ONBOARDING_LOCALES_KEY = "pairpocket_onboarding_locales";
const ONBOARDING_COUNTRIES_KEY = "pairpocket_onboarding_countries";
const ONBOARDING_DEFAULT_COUNTRY_KEY = "pairpocket_onboarding_default_country";
const ONBOARDING_ACCOUNTS_KEY = "pairpocket_onboarding_accounts";
const ONBOARDING_SUBS_KEY = "pairpocket_onboarding_subs";
const ONBOARDING_HOLDINGS_KEY = "pairpocket_onboarding_holdings";

function clearOnboardingSession() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(ONBOARDING_STEP_KEY);
  sessionStorage.removeItem(ONBOARDING_LOCALES_KEY);
  sessionStorage.removeItem(ONBOARDING_COUNTRIES_KEY);
  sessionStorage.removeItem(ONBOARDING_DEFAULT_COUNTRY_KEY);
  sessionStorage.removeItem(ONBOARDING_ACCOUNTS_KEY);
  sessionStorage.removeItem(ONBOARDING_SUBS_KEY);
  sessionStorage.removeItem(ONBOARDING_HOLDINGS_KEY);
}

function parseISODate(value: string | null | undefined): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** The server sends UTC without a zone mark; read it as UTC so the day is right. */
function formatConnectedDate(iso: string, locale: string): string {
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`;
  return new Date(zoned).toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function SettingsView({
  onChanged,
  onInvite,
  onLogout,
  onUnlinked,
  partner = null,
  accountType,
  scope,
  tab,
  onTabChange,
  tutorialProgress,
  tutorialOpenSignal = 0,
  onStartTour,
  onResetTutorialProgress,
}: Props) {
  const t = useTranslations("settingsPage");
  const install = useInstallPrompt();
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const tProvinces = useTranslations("provinces");
  const tErrors = useTranslations("errors");
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const [changingLanguage, setChangingLanguage] = useState(false);
  const [navStyle, setNavStyle] = useNavStyle();

  // Only the active language changes; the chosen countries stay as they are.
  async function changeLanguage(next: AppLocale) {
    if (next === locale) return;
    setChangingLanguage(true);
    rememberUserLocale(next);
    await updateActiveLocale(next).catch(() => null);
    router.replace(pathname, { locale: next });
  }

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [savingProvince, setSavingProvince] = useState(false);
  const [provinceError, setProvinceError] = useState(false);
  const salesTaxProvince = isCanadaProvince(settings?.sales_tax_province)
    ? settings.sales_tax_province
    : DEFAULT_SALES_TAX_PROVINCE;

  async function changeSalesTaxProvince(code: string) {
    if (savingProvince || code === salesTaxProvince) return;
    setSavingProvince(true);
    setProvinceError(false);
    try {
      setSettings(await setSalesTaxProvince(code));
      onChanged();
    } catch {
      setProvinceError(true);
    } finally {
      setSavingProvince(false);
    }
  }

  const [savingPickerMode, setSavingPickerMode] = useState(false);
  const [pickerModeError, setPickerModeError] = useState(false);
  const categoryPickerMode: CategoryPickerMode =
    settings?.category_picker_mode === "buttons" ? "buttons" : "dropdown";

  async function changeCategoryPickerMode(next: CategoryPickerMode) {
    if (savingPickerMode || next === categoryPickerMode) return;
    setSavingPickerMode(true);
    setPickerModeError(false);
    try {
      setSettings(await updateUserSettings({ category_picker_mode: next }));
      onChanged();
    } catch {
      setPickerModeError(true);
    } finally {
      setSavingPickerMode(false);
    }
  }

  const [savingCountries, setSavingCountries] = useState(false);
  const [countriesError, setCountriesError] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const enabledCountries = enabledCountriesFromSettings(settings);
  const currentDefaultCountry = defaultCountry(settings);

  // Turning a country off only hides its ledger; its accounts and entries stay.
  async function toggleCountry(code: BankCountry) {
    if (savingCountries || !settings || code === HOME_COUNTRY) return;
    const next = enabledCountries.includes(code)
      ? enabledCountries.filter((c) => c !== code)
      : [...enabledCountries, code];
    setSavingCountries(true);
    setCountriesError(false);
    try {
      setSettings(await updateEnabledCountries(next));
      onChanged();
    } catch {
      setCountriesError(true);
    } finally {
      setSavingCountries(false);
    }
  }

  async function changeDefaultCountry(code: BankCountry) {
    if (
      savingCountries ||
      !settings ||
      code === currentDefaultCountry ||
      !enabledCountries.includes(code)
    ) {
      return;
    }
    setSavingCountries(true);
    setCountriesError(false);
    try {
      setSettings(await updateEnabledCountries(enabledCountries, code));
      onChanged();
    } catch {
      setCountriesError(true);
    } finally {
      setSavingCountries(false);
    }
  }

  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(false);
  const [sharingKey, setSharingKey] = useState(false);
  const [savingStartDate, setSavingStartDate] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [resetScope, setResetScope] = useState<ResetScope>("all");
  const [resetAccountType, setResetAccountType] =
    useState<ResetAccountType>("personal");
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null
  );
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupSaved, setBackupSaved] = useState(false);
  const [shareBlockedMsg, setShareBlockedMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetPhrase = "Delete";
  const canConfirmReset = resetConfirmText === resetPhrase;
  const deleteAccountPhrase = t("deleteAccountPhrase");
  const canConfirmDeleteAccount =
    deleteConfirmText.trim() === deleteAccountPhrase;
  const hasPartner = Boolean(partner);
  const connected =
    Boolean(settings?.has_gemini_key) ||
    Boolean(settings?.has_effective_gemini_key);

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    try {
      setLoading(true);
      const s = await fetchUserSettings();
      setSettings(s);
      setErrorMsg(null);
    } catch (err) {
      console.error(err);
      setErrorMsg(t("loadError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveKey(e: React.FormEvent) {
    e.preventDefault();
    if (!apiKey.trim()) return;
    try {
      setSavingKey(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      const updated = await saveGeminiApiKey(apiKey.trim());
      setSettings(updated);
      setApiKey("");
      setSuccessMsg(t("saveSuccess"));
      onChanged();
    } catch (err: unknown) {
      const message = isApiError(err)
        ? translateError(err, tErrors)
        : err instanceof Error && err.message
          ? err.message
          : t("saveError");
      setErrorMsg(message);
    } finally {
      setSavingKey(false);
    }
  }

  async function handleToggleShare() {
    if (!settings || sharingKey) return;
    const turningOn = !settings.share_gemini_api_key;
    if (turningOn && !settings.partner_has_gemini_key) {
      setShareBlockedMsg(t("shareKeyBlocked"));
      window.setTimeout(() => setShareBlockedMsg(null), 3500);
      return;
    }
    try {
      setSharingKey(true);
      setShareBlockedMsg(null);
      setErrorMsg(null);
      setSuccessMsg(null);
      const updated = await setShareGeminiApiKey(turningOn);
      setSettings(updated);
      setSuccessMsg(t("shareKeySuccess"));
      onChanged();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t("shareKeyError");
      setErrorMsg(message || t("shareKeyError"));
    } finally {
      setSharingKey(false);
    }
  }

  const [unlinking, setUnlinking] = useState(false);

  async function handleUnlink() {
    if (!partner || unlinking) return;
    if (!window.confirm(t("partnerUnlinkConfirm", { name: partner.name }))) return;
    setUnlinking(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await unlinkPartnership();
      setSuccessMsg(t("partnerUnlinked"));
      onUnlinked?.();
    } catch (err) {
      setErrorMsg(translateError(err, tErrors, "unlinkPartnership"));
    } finally {
      setUnlinking(false);
    }
  }

  async function handleStartDateChange(
    next: Date,
    kind: "personal" | "shared"
  ) {
    const iso = dayKey(next);
    const current =
      kind === "shared"
        ? settings?.shared_ledger_start_date
        : settings?.ledger_start_date;
    if (iso === current) return;
    try {
      setSavingStartDate(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      const updated = await updateLedgerStartDate(iso, kind);
      setSettings(updated);
      setSuccessMsg(t("startDateSaveSuccess"));
      onChanged();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : t("startDateSaveError");
      setErrorMsg(message || t("startDateSaveError"));
    } finally {
      setSavingStartDate(false);
    }
  }

  function openResetModal() {
    setResetConfirmText("");
    setResetScope("all");
    setResetAccountType(hasPartner ? "personal" : "all");
    setResetStep(1);
    setShowResetModal(true);
  }

  useEscapeKey(closeResetModal, showResetModal);
  useEscapeKey(closeDeleteAccountModal, showDeleteAccountModal);

  function openDeleteAccountModal() {
    setDeleteConfirmText("");
    setDeleteAccountError(null);
    setBackupSaved(false);
    setShowDeleteAccountModal(true);
  }

  function closeDeleteAccountModal() {
    if (deletingAccount) return;
    setShowDeleteAccountModal(false);
    setDeleteConfirmText("");
    setDeleteAccountError(null);
  }

  async function handleDownloadBackup(inModal = false) {
    if (downloadingBackup) return;
    try {
      setDownloadingBackup(true);
      if (inModal) setDeleteAccountError(null);
      else {
        setErrorMsg(null);
        setSuccessMsg(null);
      }
      await downloadMyData("json");
      setBackupSaved(true);
      if (!inModal) setSuccessMsg(t("backupSaved"));
    } catch (err: unknown) {
      const msg = translateError(err, tErrors, "exportMyData");
      if (inModal) setDeleteAccountError(msg);
      else setErrorMsg(msg);
    } finally {
      setDownloadingBackup(false);
    }
  }

  async function handleConfirmDeleteAccount() {
    if (!canConfirmDeleteAccount || deletingAccount) return;
    try {
      setDeletingAccount(true);
      setDeleteAccountError(null);
      await deleteMyAccount();
      clearOnboardingSession();
      setShowDeleteAccountModal(false);
      setDeleteConfirmText("");
      if (onLogout) {
        onLogout();
      } else {
        window.location.assign(`/${locale}`);
      }
    } catch (err: unknown) {
      setDeleteAccountError(translateError(err, tErrors, "deleteMyAccount"));
    } finally {
      setDeletingAccount(false);
    }
  }

  function closeResetModal() {
    if (resetting) return;
    setShowResetModal(false);
    setResetConfirmText("");
    setResetStep(1);
  }

  function goToResetConfirmStep() {
    setResetConfirmText("");
    setResetStep(2);
  }

  function successMessageForScope(scope: ResetScope): string {
    switch (scope) {
      case "ledger":
        return t("resetSuccessLedger");
      case "subscriptions":
        return t("resetSuccessSubscriptions");
      case "stocks":
        return t("resetSuccessStocks");
      default:
        return t("resetSuccessAll");
    }
  }

  function scopeLabel(scope: ResetScope): string {
    switch (scope) {
      case "ledger":
        return t("resetScopeLedger");
      case "subscriptions":
        return t("resetScopeSubscriptions");
      case "stocks":
        return t("resetScopeStocks");
      default:
        return t("resetScopeAll");
    }
  }

  function accountTypeLabel(type: ResetAccountType): string {
    switch (type) {
      case "personal":
        return t("resetAccountTypePersonal");
      case "shared":
        return t("resetAccountTypeShared");
      default:
        return t("resetAccountTypeAll");
    }
  }

  async function handleConfirmReset() {
    if (!canConfirmReset || resetting) return;
    const accountType = hasPartner ? resetAccountType : "all";

    try {
      setResetting(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      await resetUserData(resetScope, accountType);
      setShowResetModal(false);
      setResetConfirmText("");

      if (resetScope === "all" && accountType === "all") {
        clearOnboardingSession();
        // Hard navigation so AppShell unmounts and onboarding starts at step 0.
        window.location.assign(`/${locale}/onboarding`);
        return;
      }

      setSuccessMsg(successMessageForScope(resetScope));
      onChanged();
      await loadSettings();
    } catch (err: unknown) {
      const message = isApiError(err)
        ? translateError(err, tErrors)
        : err instanceof Error && err.message
          ? err.message
          : t("resetError");
      setErrorMsg(message);
    } finally {
      setResetting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const tabBar = (
    <div
      data-tour="settings-tabs"
      className="flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1 dark:bg-gray-800"
    >
      {SETTINGS_TABS.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onTabChange(k)}
          className={`flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-semibold sm:px-3 sm:text-sm transition-colors ${
            tab === k
              ? "bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {t(TAB_LABEL_KEYS[k])}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      {tabBar}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800/50 p-4 text-sm text-green-700 dark:text-green-400">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 p-4 text-sm text-red-700 dark:text-red-400">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {tab === "accounts" && (
        <div data-tour="settings-accounts-section" className="space-y-6">
          <AccountsSettings
            accountType={accountType}
            scope={scope}
            defaultCountryCode={currentDefaultCountry}
            onChanged={onChanged}
          />
          <AccountDefaultsSettings
            accountType={accountType}
            scope={scope}
            hasPartner={hasPartner}
            enabledCountries={enabledCountries}
            defaultCountryCode={currentDefaultCountry}
          />
        </div>
      )}

      {tab === "dashboard" && (
        <div data-tour="settings-dashboard-section" className="space-y-6">
          <DashboardSettings
            accountType={accountType}
            scope={scope}
            enabledCountries={enabledCountries}
          />
                <ExpenseRatioHiddenSettings
                  settings={settings}
                  onSaved={(next) => {
                    setSettings(next);
                    onChanged();
                  }}
                />
        </div>
      )}

      {tab === "entry" && (
        <div data-tour="settings-entry-section" className="space-y-6">
                <section className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <LayoutGrid className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("categoryPickerTitle")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("categoryPickerHelp")}
                  </p>
                  <Segmented<CategoryPickerMode>
                    value={categoryPickerMode}
                    onChange={(next) => void changeCategoryPickerMode(next)}
                    disabled={savingPickerMode}
                    ariaLabel={t("categoryPickerTitle")}
                    options={[
                      { value: "dropdown", label: t("categoryPickerDropdown") },
                      { value: "buttons", label: t("categoryPickerButtons") },
                    ]}
                  />
                  {pickerModeError && (
                    <p className="text-xs text-red-500" role="alert">
                      {t("categoryPickerError")}
                    </p>
                  )}
                </section>
                <section className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Receipt className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("salesTaxTitle")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("salesTaxHelp")}
                  </p>
                  <Dropdown
                    value={salesTaxProvince}
                    onChange={(code) => void changeSalesTaxProvince(code)}
                    disabled={savingProvince}
                    ariaLabel={t("salesTaxTitle")}
                    options={CANADA_PROVINCES.map((p) => ({
                      value: p.code,
                      label: tProvinces(p.code),
                    }))}
                  />
                  <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {t("salesTaxRate", {
                      rate: formatTaxPercent(salesTaxPercent(salesTaxProvince)),
                    })}
                  </p>
                  {provinceError && (
                    <p className="text-xs text-red-500" role="alert">{t("salesTaxError")}</p>
                  )}
                </section>
                <section className="card-inset p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-blue-500" />
                      <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                        {t("geminiTitle")}
                      </h2>
                    </div>
                    {connected ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-50 dark:bg-green-900/30 px-2.5 py-0.5 text-xs font-semibold text-green-700 dark:text-green-400 border border-green-200/50 dark:border-green-800/50">
                        <CheckCircle2 className="h-3.5 w-3.5" /> {t("connected")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-50 dark:bg-yellow-900/30 px-2.5 py-0.5 text-xs font-semibold text-yellow-700 dark:text-yellow-400 border border-yellow-200/50 dark:border-yellow-800/50">
                        {t("notConnected")}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("geminiDescription")}
                  </p>

                  {settings?.using_partner_key && (
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {t("usingPartnerKey")}
                    </p>
                  )}
                  {settings?.partner_using_my_key && (
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {t("partnerUsingMyKey")}
                    </p>
                  )}

                  <GeminiKeyGuide
                    apiKey={apiKey}
                    onApiKeyChange={setApiKey}
                    onSaveKey={async (key) => {
                      const updated = await saveGeminiApiKey(key);
                      setSettings(updated);
                      setApiKey("");
                      onChanged();
                    }}
                  />

                  <form onSubmit={handleSaveKey} className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                        {t("apiKeyLabel")}
                      </label>
                      <div className="relative">
                        <Key className="absolute left-3 top-2.5 h-4.5 w-4.5 text-gray-500 dark:text-gray-400" />
                        <input
                          type="password"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={
                            settings?.has_gemini_key
                              ? "••••••••••••••••••••••••••••"
                              : t("apiKeyPlaceholder")
                          }
                          className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 py-2.5 pl-10 pr-3.5 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:border-blue-500 focus:outline-none dark:text-white"
                          required
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingKey || !apiKey.trim()}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-500 hover:bg-blue-600 active:bg-blue-700 disabled:bg-gray-200 dark:disabled:bg-gray-800 disabled:text-gray-400 font-semibold text-white py-2.5 text-sm transition duration-200 shadow-sm"
                    >
                      {savingKey ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {t("saving")}
                        </>
                      ) : (
                        t("saveKey")
                      )}
                    </button>
                  </form>

                  {hasPartner && settings?.has_gemini_key && (
                    <div className="space-y-2 border-t border-gray-100 dark:border-gray-800 pt-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-gray-700 dark:text-gray-200 truncate">
                            {t("shareKey")}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                            {t("shareKeyHelp")}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(settings.share_gemini_api_key)}
                          aria-label={t("shareKey")}
                          onClick={handleToggleShare}
                          disabled={sharingKey}
                          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 ${
                            settings.share_gemini_api_key
                              ? "bg-blue-500"
                              : "bg-gray-200 dark:bg-gray-700"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 left-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                              settings.share_gemini_api_key
                                ? "translate-x-5"
                                : "translate-x-0"
                            }`}
                          >
                            {sharingKey && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                            )}
                          </span>
                        </button>
                      </div>
                      {shareBlockedMsg && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
                          {shareBlockedMsg}
                        </p>
                      )}
                    </div>
                  )}
                </section>
        </div>
      )}

      {tab === "partner" && (
        <>
                {partner ? (
                  <div data-tour="settings-partner" className="space-y-6">
                    <section className="card-inset p-5 space-y-4">
                      <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                        <Users className="h-5 w-5 text-blue-500" />
                        <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                          {t("partnerTitle")}
                        </h2>
                      </div>
                      <div className="flex items-center gap-3">
                        {partner.picture ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={partner.picture}
                            alt={partner.name}
                            className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white dark:ring-gray-900"
                          />
                        ) : (
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gray-200 text-base font-bold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                            {(partner.name || "?").slice(0, 1)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                            {partner.name}
                          </p>
                          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                            {partner.email}
                          </p>
                        </div>
                      </div>
                      {partner.connected_at && (
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-gray-500 dark:text-gray-400">
                            {t("partnerConnectedSince")}
                          </span>
                          <span className="font-medium tabular-nums text-gray-900 dark:text-white">
                            {formatConnectedDate(partner.connected_at, locale)}
                          </span>
                        </div>
                      )}
                    </section>
                  <section className="card-inset p-5 space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                      <CalendarDays className="h-5 w-5 text-blue-500" />
                      <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                        {t("sharedStartDateTitle")}
                      </h2>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                      {t("sharedStartDateHelp")}
                    </p>
                    <DayPicker
                      value={parseISODate(
                        settings?.shared_ledger_start_date || settings?.ledger_start_date
                      )}
                      onChange={(next) => handleStartDateChange(next, "shared")}
                      locale={locale}
                      disabled={savingStartDate}
                    />
                  </section>
                    <section className="card-inset p-5 space-y-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white">
                          {t("partnerUnlinkInfoLabel")}
                        </span>
                        <InfoTip label={t("partnerUnlinkInfoLabel")} icon="info">
                          {t("partnerUnlinkInfo")}
                        </InfoTip>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleUnlink()}
                        disabled={unlinking}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 py-2.5 text-sm font-semibold whitespace-nowrap text-red-600 transition-colors hover:bg-red-100 active:bg-red-200 disabled:opacity-60 dark:border-red-900/30 dark:bg-red-950/20 dark:text-red-400 dark:hover:bg-red-900/30"
                      >
                        {unlinking ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Unlink className="h-4 w-4 shrink-0" />
                        )}
                        {t("partnerUnlink")}
                      </button>
                    </section>
                  </div>
                ) : (
                  <section data-tour="settings-partner" className="card-inset p-5 space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                      <Users className="h-5 w-5 text-blue-500" />
                      <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                        {t("partnerTitle")}
                      </h2>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                      {t("partnerHelp")}
                    </p>
                    {onInvite && (
                      <button
                        type="button"
                        onClick={onInvite}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-50 hover:bg-blue-100 active:bg-blue-200 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 text-blue-800 dark:text-blue-200 font-semibold py-2.5 text-sm whitespace-nowrap transition-colors border border-blue-200/80 dark:border-blue-800/50"
                      >
                        <UserPlus className="h-4 w-4 shrink-0" />
                        {t("invitePartner")}
                      </button>
                    )}
                  </section>
                )}
        </>
      )}

      {tab === "app" && (
        <>
                {onStartTour && (
                  <TutorialSettingsCard
                    progress={
                      tutorialProgress ??
                      normalizeTutorialProgress(settings?.tutorial)
                    }
                    openSignal={tutorialOpenSignal}
                    context={{
                      hasPartner,
                      enabledCountryCount: enabledCountries.length,
                    }}
                    onStartTour={onStartTour}
                    onResetProgress={async () => {
                      if (onResetTutorialProgress) {
                        await onResetTutorialProgress();
                      } else {
                        const next = resetCompletedModules(
                          normalizeTutorialProgress(settings?.tutorial)
                        );
                        setSettings(await saveTutorialProgress(next));
                      }
                      onChanged();
                    }}
                  />
                )}
                {install.ready && !install.done && <InstallAppCard install={install} />}
                <section data-tour="settings-language" className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Languages className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("languageLabel")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("languageHelp")}
                  </p>
                  <LanguageSelect
                    value={locale}
                    options={LOCALE_OPTIONS.filter((item) => !item.beta).map((item) => ({
                      code: item.code,
                      native: item.native,
                    }))}
                    onChange={(code) => void changeLanguage(code as AppLocale)}
                    disabled={changingLanguage}
                    ariaLabel={t("languageLabel")}
                  />
                </section>
                <section data-tour="settings-countries" className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Globe className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("countriesTitle")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("countriesHelp")}
                  </p>
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {COUNTRIES.map(({ code }) => {
                      const isHome = code === HOME_COUNTRY;
                      const on = isHome || enabledCountries.includes(code);
                      return (
                        <div
                          key={code}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-medium text-gray-700 dark:text-gray-200 whitespace-nowrap">
                              {t(`countryList.${code}.name`)}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {isHome
                                ? t("countryAlwaysOn")
                                : t(`countryList.${code}.hint`)}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            aria-label={t(`countryList.${code}.name`)}
                            onClick={() => void toggleCountry(code)}
                            disabled={isHome || !settings || savingCountries}
                            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 ${
                              on ? "bg-blue-500" : "bg-gray-200 dark:bg-gray-700"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                                on ? "translate-x-5" : "translate-x-0"
                              }`}
                            >
                              {savingCountries && !isHome && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                              )}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {enabledCountries.length >= 2 && (
                    <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
                            {t("defaultCountryTitle")}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {t("defaultCountryHelp")}
                          </p>
                        </div>
                        <div className="shrink-0">
                          <Segmented
                            size="sm"
                            value={currentDefaultCountry}
                            disabled={!settings || savingCountries}
                            ariaLabel={t("defaultCountryTitle")}
                            onChange={(code) => void changeDefaultCountry(code)}
                            options={enabledCountries.map((code) => ({
                              value: code,
                              label: t(`countryList.${code}.name`),
                            }))}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("countriesKeepData")}
                  </p>
                  {countriesError && (
                    <p className="text-xs text-red-500">{t("countriesError")}</p>
                  )}
                </section>
                {/* App appearance & interface style preferences */}
                <section data-tour="settings-app-prefs" className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Settings className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("preferencesTitle")}
                    </h2>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-1 md:hidden">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">
                      {t("themeLabel")}
                    </span>
                    <ThemeToggle />
                  </div>
                  <div className="space-y-2">
                    <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      {t("navStyleLabel")}
                    </span>
                    <Segmented<NavStyle>
                      value={navStyle}
                      onChange={setNavStyle}
                      ariaLabel={t("navStyleLabel")}
                      options={[
                        { value: "glass", label: t("navStyleGlass") },
                        { value: "classic", label: t("navStyleClassic") },
                      ]}
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                      {t("navStyleHelp")}
                    </p>
                  </div>
                </section>
                <section className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Coffee className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("supportTitle")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("supportDescription")}
                  </p>
                  <div className="space-y-2">
                    <a
                      href={BUY_ME_A_COFFEE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pressable w-full flex items-center justify-center gap-2 rounded-control bg-amber-50 hover:bg-amber-100 active:bg-amber-200 dark:bg-amber-950/30 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold py-2.5 px-3 text-sm transition-colors border border-amber-200/80 dark:border-amber-800/50"
                    >
                      <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{t("supportCta")}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setFeedbackOpen(true)}
                      className="pressable btn-raised w-full flex items-center justify-center gap-2 rounded-control bg-white hover:bg-gray-50 active:bg-gray-100 dark:bg-gray-800 dark:hover:bg-gray-700/80 text-gray-700 dark:text-gray-200 font-semibold py-2.5 px-3 text-sm transition-colors border border-gray-200 dark:border-white/[0.14]"
                    >
                      <Bug className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                      <span className="whitespace-nowrap">{t("bugReportCta")}</span>
                    </button>
                  </div>
                  <p className="flex justify-center gap-4 pt-1 text-xs text-gray-500 dark:text-gray-400">
                    <Link href="/terms" target="_blank" className="underline">
                      {t("termsLink")}
                    </Link>
                    <Link href="/privacy" target="_blank" className="underline">
                      {t("privacyLink")}
                    </Link>
                  </p>
                </section>
                {feedbackOpen && (
                  <FeedbackModal onClose={() => setFeedbackOpen(false)} />
                )}
                <section className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <RefreshCw className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("updateTitle")}
                    </h2>
                    <span className="ml-auto text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      v{WHATS_NEW[0].version}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("updateHelp")}
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-50 hover:bg-blue-100 active:bg-blue-200 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 text-blue-800 dark:text-blue-200 font-semibold py-2.5 text-sm whitespace-nowrap transition-colors border border-blue-200/80 dark:border-blue-800/50"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0" />
                    {t("updateCta")}
                  </button>
                </section>
                <section className="card-inset p-5 space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <CalendarDays className="h-5 w-5 text-blue-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {hasPartner ? t("personalStartDateTitle") : t("startDateTitle")}
                    </h2>
                    {savingStartDate && (
                      <Loader2 className="ml-auto h-4 w-4 animate-spin text-blue-500" />
                    )}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {hasPartner ? t("personalStartDateHelp") : t("startDateHelp")}
                  </p>
                  <DayPicker
                    value={parseISODate(settings?.ledger_start_date)}
                    onChange={(next) => handleStartDateChange(next, "personal")}
                    locale={locale}
                    disabled={savingStartDate}
                  />
                </section>
                {install.ready && install.done && <InstallAppCard install={install} />}
                <section className="card-inset p-5 space-y-4 border border-red-200/50 dark:border-red-950/30">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <RotateCcw className="h-5 w-5 text-red-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("resetTitle")}
                    </h2>
                  </div>

                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {t("resetDescription")}
                  </p>

                  <button
                    type="button"
                    onClick={openResetModal}
                    disabled={resetting}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-50 hover:bg-red-100 active:bg-red-200 dark:bg-red-950/20 dark:hover:bg-red-900/30 dark:active:bg-red-900/40 text-red-600 dark:text-red-400 font-semibold py-2.5 text-sm transition duration-200 border border-red-200 dark:border-red-900/30"
                  >
                    {t("resetButton")}
                  </button>
                </section>
                <section className="card-inset p-5 space-y-3 border border-red-200/50 dark:border-red-950/30">
                  <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                    <Trash2 className="h-5 w-5 text-red-500" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {t("deleteAccountTitle")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    {hasPartner
                      ? t("deleteAccountHelpPartner")
                      : t("deleteAccountHelp")}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadBackup(false)}
                    disabled={downloadingBackup || deletingAccount}
                    className={`w-full flex items-center justify-center gap-2 rounded-xl font-semibold py-2.5 px-3 text-sm transition-colors border disabled:opacity-60 ${
                      backupSaved
                        ? "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/50"
                        : "bg-blue-50 hover:bg-blue-100 active:bg-blue-200 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/50"
                    }`}
                  >
                    {downloadingBackup ? (
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : backupSaved ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <Download className="h-4 w-4 shrink-0" />
                    )}
                    <span className="whitespace-nowrap">
                      {backupSaved ? t("backupSaved") : t("backupDownloadButton")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={openDeleteAccountModal}
                    disabled={deletingAccount}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-50 hover:bg-red-100 active:bg-red-200 dark:bg-red-950/20 dark:hover:bg-red-900/30 dark:active:bg-red-900/40 disabled:opacity-60 text-red-600 dark:text-red-400 font-semibold py-2.5 text-sm transition duration-200 border border-red-200 dark:border-red-900/30"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap">{t("deleteAccountButton")}</span>
                  </button>
                </section>
                {onLogout && (
                  <section className="card-inset p-5">
                    <button
                      type="button"
                      onClick={onLogout}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-gray-100 hover:bg-gray-200 active:bg-gray-300 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-semibold py-2.5 text-sm whitespace-nowrap transition-colors"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      {tNav("logout")}
                    </button>
                  </section>
                )}
        </>
      )}

      {showResetModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={closeResetModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-data-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 shadow-xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {resetStep === 1 ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-2">
                    <ShieldAlert className="h-5 w-5 text-red-500" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3
                      id="reset-data-title"
                      className="text-base font-semibold text-gray-900 dark:text-white"
                    >
                      {t("resetModalTitle")}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                      {t("resetModalBody")}
                    </p>
                  </div>
                </div>

                {hasPartner && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-gray-600 dark:text-gray-400">
                      {t("resetAccountTypeLabel")}
                    </p>
                    <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1">
                      {RESET_ACCOUNT_TYPES.map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setResetAccountType(type)}
                          className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                            resetAccountType === type
                              ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white"
                              : "text-gray-500 dark:text-gray-400"
                          }`}
                        >
                          {accountTypeLabel(type)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <fieldset className="space-y-2">
                  <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">
                    {t("resetScopeLabel")}
                  </legend>
                  <div className="space-y-1.5">
                    {RESET_SCOPES.map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => setResetScope(scope)}
                        className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${
                          resetScope === scope
                            ? "border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/20"
                            : "border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                        }`}
                      >
                        <span className="text-sm text-gray-800 dark:text-gray-200 leading-snug break-words">
                          {scopeLabel(scope)}
                        </span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeResetModal}
                    disabled={resetting}
                    className="flex-1 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200"
                  >
                    {tCommon("close")}
                  </button>
                  <button
                    type="button"
                    onClick={goToResetConfirmStep}
                    className="flex-1 rounded-xl bg-red-500 hover:bg-red-600 active:bg-red-700 text-white font-semibold py-2.5 text-sm transition-colors"
                  >
                    {t("resetConfirmButton")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-2">
                    <ShieldAlert className="h-5 w-5 text-red-500" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3
                      id="reset-data-title"
                      className="text-base font-semibold text-gray-900 dark:text-white"
                    >
                      {t("resetConfirmStepTitle")}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                      {t("resetConfirmStepBody", {
                        account: hasPartner
                          ? accountTypeLabel(resetAccountType)
                          : t("resetAccountTypeAll"),
                        scope: scopeLabel(resetScope),
                      })}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="reset-confirm-input"
                    className="block text-xs font-medium text-gray-600 dark:text-gray-400"
                  >
                    {t("resetTypePrompt", { phrase: resetPhrase })}
                  </label>
                  <input
                    id="reset-confirm-input"
                    type="text"
                    autoComplete="off"
                    autoFocus
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder={resetPhrase}
                    className="w-full min-h-12 rounded-xl border border-transparent dark:border-transparent bg-gray-50 dark:bg-gray-800 px-4 py-2.5 text-base sm:text-sm text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetConfirmText("");
                      setResetStep(1);
                    }}
                    disabled={resetting}
                    className="flex-1 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200"
                  >
                    {t("resetBack")}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmReset}
                    disabled={!canConfirmReset || resetting}
                    className="flex-1 rounded-xl bg-red-500 hover:bg-red-600 active:bg-red-700 disabled:bg-gray-200 dark:disabled:bg-gray-800 disabled:text-gray-400 text-white font-semibold py-2.5 text-sm transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {resetting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t("resetting")}
                      </>
                    ) : (
                      t("resetConfirmButton")
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showDeleteAccountModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={closeDeleteAccountModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 shadow-xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-2">
                <ShieldAlert className="h-5 w-5 text-red-500" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-account-title"
                  className="text-base font-semibold text-gray-900 dark:text-white"
                >
                  {t("deleteAccountModalTitle")}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                  {hasPartner
                    ? t("deleteAccountModalBodyPartner")
                    : t("deleteAccountModalBody")}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleDownloadBackup(true)}
              disabled={downloadingBackup || deletingAccount}
              className={`w-full flex items-center justify-center gap-2 rounded-xl font-semibold py-2.5 px-3 text-xs transition-colors border disabled:opacity-60 ${
                backupSaved
                  ? "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/50"
                  : "bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/50"
              }`}
            >
              {downloadingBackup ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : backupSaved ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {backupSaved ? t("backupSaved") : t("backupDownloadButton")}
              </span>
            </button>

            <div className="space-y-2">
              <label
                htmlFor="delete-account-confirm-input"
                className="block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                {t("deleteAccountTypePrompt", { phrase: deleteAccountPhrase })}
              </label>
              <input
                id="delete-account-confirm-input"
                type="text"
                autoComplete="off"
                autoFocus
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteAccountPhrase}
                className="w-full min-h-12 rounded-xl border border-transparent dark:border-transparent bg-gray-50 dark:bg-gray-800 px-4 py-2.5 text-base sm:text-sm text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            {deleteAccountError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-600 dark:text-red-400"
              >
                {deleteAccountError}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={closeDeleteAccountModal}
                disabled={deletingAccount}
                className="flex-1 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200"
              >
                {tCommon("close")}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                disabled={!canConfirmDeleteAccount || deletingAccount}
                className={`flex-1 rounded-xl font-semibold py-2.5 text-sm transition-colors inline-flex items-center justify-center gap-2 ${
                  canConfirmDeleteAccount && !deletingAccount
                    ? "bg-red-500 hover:bg-red-600 active:bg-red-700 text-white"
                    : "bg-gray-200 dark:bg-gray-800 text-gray-500 dark:text-gray-400 cursor-not-allowed"
                }`}
              >
                {deletingAccount ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("deletingAccount")}
                  </>
                ) : (
                  t("deleteAccountConfirmButton")
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
