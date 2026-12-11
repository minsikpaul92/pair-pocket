/**
 * App update notes, newest first. Titles and descriptions live in the message
 * files under whatsNew.items.<id>.{title,description}.
 */
export interface WhatsNewEntry {
  id: string;
  version: string;
  date: string;
}

export const WHATS_NEW: WhatsNewEntry[] = [
  { id: "scanNoKeyProgress", version: "0.54.0", date: "2026-12-11" },
  { id: "darkKeepsOnLanguageSwitch", version: "0.53.3", date: "2026-12-11" },
  { id: "scanNoNote", version: "0.53.2", date: "2026-12-10" },
  { id: "glassBarsFix", version: "0.53.1", date: "2026-12-10" },
  { id: "calmerGlass", version: "0.53.0", date: "2026-12-10" },
  { id: "receiptScanNoKey", version: "0.52.0", date: "2026-12-10" },
  { id: "liquidGlassControls", version: "0.51.0", date: "2026-12-09" },
  { id: "demoFreshStart", version: "0.50.2", date: "2026-12-09" },
  { id: "iosStatusBarLayout", version: "0.50.1", date: "2026-12-09" },
  { id: "guestDemo", version: "0.50.0", date: "2026-12-09" },
  { id: "appTutorial", version: "0.49.0", date: "2026-12-06" },
  { id: "expenseRefundAndDirectCamera", version: "0.48.0", date: "2026-12-05" },
  { id: "categoryStreamlineAndStockEntry", version: "0.47.0", date: "2026-12-05" },
  { id: "unifiedTransferAndAccountButtons", version: "0.46.0", date: "2026-12-04" },
  { id: "listPeriodAndSearch", version: "0.45.0", date: "2026-12-04" },
  { id: "expenseToFixedHandoff", version: "0.44.0", date: "2026-12-04" },
  { id: "categoryButtonPicker", version: "0.43.0", date: "2026-12-03" },
  { id: "defaultCountry", version: "0.42.0", date: "2026-12-02" },
  { id: "scanHistorySaved", version: "0.41.0", date: "2026-11-30" },
  { id: "balanceKinds", version: "0.40.0", date: "2026-11-28" },
  { id: "calendarTypeCounts", version: "0.39.0", date: "2026-11-28" },
  { id: "installApp", version: "0.38.0", date: "2026-11-28" },
  { id: "settleFromExpense", version: "0.37.0", date: "2026-11-23" },
  { id: "saveToast", version: "0.36.0", date: "2026-11-23" },
  { id: "scanDateFallback", version: "0.35.2", date: "2026-11-23" },
  { id: "clearerInputBorders", version: "0.35.1", date: "2026-11-23" },
  { id: "simplerMoveForm", version: "0.35.0", date: "2026-11-23" },
  { id: "scanFinishesAllPhotos", version: "0.34.1", date: "2026-11-24" },
  { id: "settlementReceiveAccount", version: "0.34.0", date: "2026-11-24" },
  { id: "reimbursementCategory", version: "0.33.0", date: "2026-11-24" },
  { id: "chartDetailsMatchPeriod", version: "0.32.1", date: "2026-11-23" },
  { id: "settingsRework", version: "0.32.0", date: "2026-11-23" },
  { id: "lineChartCategoryDetails", version: "0.31.0", date: "2026-11-22" },
  { id: "lineChartPointDetails", version: "0.30.0", date: "2026-11-22" },
  { id: "incomeExpenseLine", version: "0.29.0", date: "2026-11-22" },
  { id: "softerCalendarLook", version: "0.28.0", date: "2026-11-22" },
  { id: "multiReceiptSave", version: "0.27.2", date: "2026-11-22" },
  { id: "fixedExpenseCancelDate", version: "0.27.1", date: "2026-11-22" },
  { id: "calendarFitsScreen", version: "0.27.0", date: "2026-11-21" },
  { id: "openInYourLanguage", version: "0.26.1", date: "2026-11-21" },
  { id: "quickAmountEntry", version: "0.26.0", date: "2026-11-21" },
  { id: "scanQueueEnglishText", version: "0.25.1", date: "2026-11-21" },
  { id: "resettlePayment", version: "0.25.0", date: "2026-11-12" },
  { id: "pullToRefresh", version: "0.24.0", date: "2026-11-08" },
  { id: "fixedExpenseEnglishText", version: "0.23.1", date: "2026-11-04" },
  { id: "countrySettings", version: "0.23.0", date: "2026-11-04" },
  { id: "easierReading", version: "0.22.0", date: "2026-11-04" },
  { id: "dashboardEnglishText", version: "0.21.1", date: "2026-11-04" },
  { id: "geminiKeyCards", version: "0.21.0", date: "2026-11-03" },
  { id: "geminiKeyGuide", version: "0.20.0", date: "2026-11-03" },
  { id: "notificationOpensEntry", version: "0.19.1", date: "2026-11-02" },
  { id: "settlementMoveTab", version: "0.19.0", date: "2026-11-02" },
  { id: "notificationHistory", version: "0.18.0", date: "2026-11-02" },
  { id: "budgetCarryChoice", version: "0.17.0", date: "2026-11-02" },
  { id: "cardRefundBalance", version: "0.16.1", date: "2026-11-02" },
  { id: "settingsTabs", version: "0.16.0", date: "2026-11-02" },
  { id: "budgetExcludesSavings", version: "0.15.1", date: "2026-11-02" },
  { id: "subscriptionFromEntry", version: "0.15.0", date: "2026-11-02" },
  { id: "importPolish", version: "0.14.0", date: "2026-11-01" },
  { id: "bankStatementImport", version: "0.13.0", date: "2026-11-01" },
  { id: "scanDrafts", version: "0.12.0", date: "2026-11-01" },
  { id: "provinceTax", version: "0.10.0", date: "2026-11-01" },
  { id: "pasteImage", version: "0.9.0", date: "2026-11-01" },
  { id: "receiptTax", version: "0.7.0", date: "2026-11-01" },
  { id: "notifications", version: "0.6.0", date: "2026-10-31" },
  { id: "languageSettings", version: "0.5.0", date: "2026-10-31" },
  { id: "crossSettlement", version: "0.4.0", date: "2026-10-31" },
  { id: "merchantFirstList", version: "0.3.0", date: "2026-10-31" },
  { id: "newDashboard", version: "0.2.0", date: "2026-10-31" },
];

const SEEN_KEY = "pairpocket.whatsNewSeen";

export function hasUnseenWhatsNew(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) !== WHATS_NEW[0].id;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, WHATS_NEW[0].id);
  } catch {
    /* storage unavailable; the dot just stays */
  }
}
