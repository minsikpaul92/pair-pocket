"use client";

import React, { useEffect, useState } from "react";
import {
  UploadCloud,
  FileSpreadsheet,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Trash2,
  Download,
  ChevronLeft,
  ChevronRight,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import {
  CategoryPresets,
  LedgerScope,
  AccountType,
  NewTransaction,
  createTransaction,
  downloadMyData,
  Transaction,
  FinancialAccount,
  accountLabel,
  accountPickerLabel,
  fetchAccounts,
  fetchTransactions,
  fetchTransaction,
  fetchOCRLogs,
  fetchAIUsage,
  updateOCRLogFeedback,
  OCRLog,
  SubscriptionDraft,
} from "@/lib/api";
import { translateError } from "@/lib/errors";
import {
  YearMonth,
  addYearMonths,
  buildCsv,
  compareYearMonth,
  exportFileName,
  matchesAccount,
  monthRanges,
  parseImportCsv,
} from "@/lib/csv-export";
import Dropdown from "@/components/ui/dropdown";
import Segmented from "@/components/ui/segmented";
import BankImportPanel from "@/components/BankImportPanel";
import InfoTip from "@/components/InfoTip";
import MonthPicker from "@/components/MonthPicker";
import { merchantLabel } from "@/lib/merchant";
import { useLocale, useTranslations } from "next-intl";

/** The transactions API returns at most this many rows per request. */
const API_ROW_CAP = 500;
/** Months fetched at once when exporting a range. */
const FETCH_BATCH = 6;

const toYearMonth = (d: Date): YearMonth => ({
  year: d.getFullYear(),
  month: d.getMonth() + 1,
});
const fromYearMonth = (ym: YearMonth) => new Date(ym.year, ym.month - 1, 1);

/** Excel needs a UTF-8 BOM to open Korean CSV correctly on macOS/Windows. */
const CSV_UTF8_BOM = "\uFEFF";

function downloadTextCsv(filename: string, body: string) {
  const blob = new Blob([CSV_UTF8_BOM + body], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface Props {
  scope: LedgerScope;
  accountType: AccountType;
  presets: CategoryPresets | null;
  /** Month shown in the app header; the export range starts there. */
  month: Date;
  onChanged: () => void;
  /** Saved rows that repeat, offered for registration as subscriptions. */
  onSubscriptions?: (drafts: SubscriptionDraft[]) => void;
  /** Open a saved transaction from scan history. */
  onOpenTransaction?: (tx: Transaction) => void;
}

interface EditableTransaction {
  id: string; // temp unique key
  date: string;
  amount: number;
  currency: "CAD" | "KRW" | "USD";
  merchant: string;
  category: string;
  sub_category: string;
  items: Array<{
    name: string;
    standardized_name: string;
    quantity: number;
    unit: string;
    unit_price: number;
    total_price: number;
  }>;
  expanded?: boolean;
  selected?: boolean;
  type: "income" | "expense";
  note: string;
}

export default function ImportView({
  scope,
  accountType,
  presets,
  month,
  onChanged,
  onSubscriptions,
  onOpenTransaction,
}: Props) {
  const t = useTranslations("importPage");
  const tCommon = useTranslations("common");
  const tAccountType = useTranslations("accountType");
  const tCategories = useTranslations("categories");
  const tSubCategories = useTranslations("subCategories");
  const tErrors = useTranslations("errors");
  const locale = useLocale();

  const [activeSubTab, setActiveSubTab] = useState<"csv" | "bank" | "logs">("bank");
  const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv");
  const [loading, setLoading] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // CSV Tab State
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<EditableTransaction[]>([]);
  const [exportAccounts, setExportAccounts] = useState<FinancialAccount[]>([]);
  const [exportAccountId, setExportAccountId] = useState("all");
  const [exportAllTime, setExportAllTime] = useState(false);
  const [exportFrom, setExportFrom] = useState<YearMonth>(() => toYearMonth(month));
  const [exportTo, setExportTo] = useState<YearMonth>(() => toYearMonth(month));

  // OCR Logs Tab State
  const [logs, setLogs] = useState<OCRLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [aiUsage, setAiUsage] = useState<{ used: number; limit: number } | null>(null);

  useEffect(() => {
    if (activeSubTab === "logs") {
      loadLogs();
    }
  }, [activeSubTab]);

  // The range follows the month shown in the app header.
  const headerMonthKey = `${month.getFullYear()}-${month.getMonth()}`;
  useEffect(() => {
    setExportFrom(toYearMonth(month));
    setExportTo(toYearMonth(month));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerMonthKey]);

  // Accounts offered in the export drop-down follow the top ledger and currency tabs.
  useEffect(() => {
    let cancelled = false;
    setExportAccountId("all");
    fetchAccounts({
      accountType,
      currency: scope === "ALL" ? undefined : scope,
      activeOnly: false,
    })
      .then((list) => !cancelled && setExportAccounts(list))
      .catch(() => !cancelled && setExportAccounts([]));
    return () => {
      cancelled = true;
    };
  }, [accountType, scope]);


  async function loadLogs() {
    try {
      setLoadingLogs(true);
      const [l, usage] = await Promise.all([fetchOCRLogs(), fetchAIUsage()]);
      setLogs(l);
      setAiUsage(usage);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(t("errLoadLogs"));
    } finally {
      setLoadingLogs(false);
    }
  }

  // --- CSV File Processing Handlers ---
  function handleCSVDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith(".csv")) {
      setCsvFile(file);
      parseCSV(file);
    }
  }

  function handleCSVSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file && file.name.endsWith(".csv")) {
      setCsvFile(file);
      parseCSV(file);
    }
  }

  function downloadCSVTemplate() {
    // Valid preset pairs only. Columns are matched by header name; Type and Note are optional.
    const csvContent = [
      "Date,Amount,Currency,Merchant,Category,SubCategory,Type,Note",
      `2026-01-15,12.50,CAD,Example Cafe,${tCategories("food")},${tSubCategories("cafeSnacks")},expense,`,
      `2026-01-16,45.00,CAD,Grocery Store,${tCategories("food")},${tSubCategories("groceries")},expense,Weekly shop`,
      `2026-01-17,28.00,CAD,Shoppers,${tCategories("living")},${tSubCategories("essentials")},expense,`,
      `2026-01-18,2500.00,CAD,Employer,${tCategories("salary")},${tSubCategories("salaryMain")},income,`,
    ].join("\n");

    downloadTextCsv("PairPocket_import_template.csv", csvContent);
  }

  function parseCSV(file: File) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result as string) || "";
      const stamp = Date.now();
      const rows = parseImportCsv(text, {
        merchant: "",
        category: "식비",
        subCategory: "카페/간식",
        today: new Date().toISOString().split("T")[0],
      });
      setCsvPreview(
        rows.map((row, i) => ({
          id: `csv-${stamp}-${i}`,
          date: row.date,
          amount: row.amount,
          currency: row.currency as EditableTransaction["currency"],
          merchant: row.merchant,
          category: row.category,
          sub_category: row.sub_category,
          type: row.type,
          note: row.note,
          items: [],
          selected: true,
        }))
      );
    };
    reader.readAsText(file);
  }

  async function saveCSVTransactions() {
    const toSave = csvPreview.filter((tx) => tx.selected);
    if (toSave.length === 0) {
      setErrorMsg(t("errCsvNoneSelected"));
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    let count = 0;
    try {
      for (const tx of toSave) {
        const payload: NewTransaction = {
          date: new Date(tx.date).toISOString(),
          amount: tx.amount,
          currency: tx.currency as any,
          type: tx.type,
          account_type: accountType,
          category: tx.category,
          sub_category: tx.sub_category,
          merchant: tx.merchant,
          note: tx.note || null,
          items: [],
        };
        await createTransaction(payload);
        count++;
      }
      setSuccessMsg(t("csvSaveSuccess", { count }));
      setCsvPreview([]);
      setCsvFile(null);
      onChanged();
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || t("errCsvImport"));
    } finally {
      setLoading(false);
    }
  }

  // --- Export Ledger to CSV ---
  function shiftExport(which: "from" | "to", delta: number) {
    if (which === "from") {
      const next = addYearMonths(exportFrom, delta);
      setExportFrom(next);
      if (compareYearMonth(next, exportTo) > 0) setExportTo(next);
    } else {
      const next = addYearMonths(exportTo, delta);
      setExportTo(next);
      if (compareYearMonth(next, exportFrom) < 0) setExportFrom(next);
    }
  }

  function pickExport(which: "from" | "to", d: Date) {
    const next = toYearMonth(d);
    if (which === "from") {
      setExportFrom(next);
      if (compareYearMonth(next, exportTo) > 0) setExportTo(next);
    } else {
      setExportTo(next);
      if (compareYearMonth(next, exportFrom) < 0) setExportFrom(next);
    }
  }

  const currency = scope === "ALL" ? undefined : scope;

  /** Fetch one request per calendar month so the 366 day and 500 row limits never cut the file short. */
  async function fetchMonths(from: YearMonth, to: YearMonth) {
    const ranges = monthRanges(from, to);
    const rows: Transaction[] = [];
    let capped = false;
    for (let i = 0; i < ranges.length; i += FETCH_BATCH) {
      const batch = await Promise.all(
        ranges
          .slice(i, i + FETCH_BATCH)
          .map((r) => fetchTransactions({ accountType, currency, start: r.start, end: r.end }))
      );
      for (const list of batch) {
        if (list.length >= API_ROW_CAP) capped = true;
        rows.push(...list);
      }
    }
    return { rows, capped };
  }

  /** Newest rows first; if that hits the row cap, walk back month by month until the data runs out. */
  async function fetchEverything() {
    const newest = await fetchTransactions({ accountType, currency });
    if (newest.length < API_ROW_CAP) return { rows: newest, capped: false };

    const byId = new Map(newest.map((tx) => [tx.id, tx]));
    const oldest = newest.reduce((min, tx) => (tx.date < min ? tx.date : min), newest[0].date);
    let cursor = toYearMonth(new Date(oldest));
    let capped = false;
    let emptyRun = 0;
    while (emptyRun < 12) {
      const { rows, capped: c } = await fetchMonths(cursor, cursor);
      capped = capped || c;
      rows.forEach((tx) => byId.set(tx.id, tx));
      emptyRun = rows.length === 0 ? emptyRun + 1 : 0;
      cursor = addYearMonths(cursor, -1);
    }
    return { rows: [...byId.values()], capped };
  }

  async function exportToCSV() {
    try {
      setLoading(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      const { rows, capped } = exportAllTime
        ? await fetchEverything()
        : await fetchMonths(exportFrom, exportTo);

      const txs = rows
        .filter((tx) => exportAccountId === "all" || matchesAccount(tx, exportAccountId))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (txs.length === 0) {
        setErrorMsg(t("errCsvEmptyExport"));
        return;
      }

      const names = new Map(exportAccounts.map((a) => [a.id, accountLabel(a)]));
      const csvContent = buildCsv(txs, {
        accountName: (id) => (id ? names.get(id) ?? "" : ""),
        tCategories,
        tSubCategories,
      });

      downloadTextCsv(
        exportFileName({
          accountType,
          scope,
          accountName: exportAccountId === "all" ? null : names.get(exportAccountId),
          from: exportAllTime ? null : exportFrom,
          to: exportAllTime ? null : exportTo,
        }),
        csvContent
      );
      if (capped) setErrorMsg(t("exportCapped"));
      else setSuccessMsg(t("csvExportSuccess"));
    } catch (err: any) {
      console.error(err);
      setErrorMsg(t("errCsvExport"));
    } finally {
      setLoading(false);
    }
  }

  async function handleJsonBackupExport() {
    if (exportingJson) return;
    try {
      setExportingJson(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      await downloadMyData("json");
      setSuccessMsg(t("jsonExportSuccess"));
    } catch (err: unknown) {
      setErrorMsg(translateError(err, tErrors, "exportMyData"));
    } finally {
      setExportingJson(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-20">
      {/* Title & Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-gray-150 dark:border-gray-800 pb-4 min-w-0">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white flex items-center gap-2 min-w-0">
            <Sparkles className="h-6 w-6 shrink-0 text-blue-500 animate-pulse" />
            <span className="wrap-break-word min-w-0" title={t("title")}>
              {t("title")}
            </span>
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 wrap-break-word whitespace-normal">
            {t("subtitle")}
          </p>
        </div>

        <div className="flex gap-1 rounded-xl bg-gray-100 dark:bg-gray-800/60 p-1 self-start sm:self-auto overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveSubTab("bank")}
            className={`rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              activeSubTab === "bank"
                ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {t("tabBank")}
          </button>
          <button
            onClick={() => setActiveSubTab("csv")}
            className={`rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              activeSubTab === "csv"
                ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {t("tabCsv")}
          </button>
          <button
            onClick={() => setActiveSubTab("logs")}
            className={`rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              activeSubTab === "logs"
                ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {t("tabLogs")}
          </button>
        </div>
      </div>

      {/* Alert Banner */}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800/40 p-4 text-sm text-green-700 dark:text-green-400">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800/40 p-4 text-sm text-red-700 dark:text-red-400">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* SUB TAB 2: CSV & EXPORT */}
      {activeSubTab === "csv" && (
        <div className="grid gap-6 grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))]">
          {/* CSV Import */}
          <div className="rounded-2xl border border-gray-150 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-gray-800 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-blue-500" />
                <span className="min-w-0">{t("csvImportTitle")}</span>
                <InfoTip label={t("csvImportTipLabel")}>{t("csvImportHint")}</InfoTip>
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {t("csvImportSummary")}
              </p>
              <div className="mt-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadCSVTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-250 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold px-3.5 py-2 transition"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{t("csvDownloadTemplate")}</span>
                </button>
                <InfoTip label={t("csvTemplateTipLabel")}>
                  {t("csvDownloadTemplateTooltip")}
                </InfoTip>
              </div>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleCSVDrop}
              className="rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/10 hover:border-blue-500 hover:bg-gray-50 dark:hover:bg-gray-800/20 p-8 text-center transition flex flex-col items-center justify-center min-h-[150px]"
            >
              <UploadCloud className="h-8 w-8 text-gray-500 dark:text-gray-400 mb-2" />
              <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                {csvFile ? csvFile.name : t("csvDrop")}
              </span>
              <label className="mt-3 rounded-lg bg-gray-150 hover:bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-white text-xs font-semibold px-3.5 py-2 cursor-pointer transition">
                {t("csvChoose")}
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleCSVSelect}
                  className="hidden"
                  disabled={loading}
                />
              </label>
            </div>

            {csvPreview.length > 0 && (
              <div className="space-y-3">
                <div className="max-h-[220px] overflow-y-auto border border-gray-150 dark:border-gray-800 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 dark:bg-gray-800/40 text-gray-600 dark:text-gray-300 border-b border-gray-150 dark:border-gray-800">
                      <tr>
                        <th className="p-2 w-8"></th>
                        <th className="p-2">{t("colDate")}</th>
                        <th className="p-2">{t("colMerchant")}</th>
                        <th className="p-2">{t("colAmount")}</th>
                        <th className="p-2">{t("colCategory")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 dark:divide-gray-800/50">
                      {csvPreview.map((tx, idx) => (
                        <tr key={tx.id} className="hover:bg-gray-50/50">
                          <td className="p-2">
                            <input
                              type="checkbox"
                              checked={tx.selected || false}
                              onChange={(e) => {
                                const newPrev = [...csvPreview];
                                newPrev[idx].selected = e.target.checked;
                                setCsvPreview(newPrev);
                              }}
                              className="rounded-sm text-blue-600"
                            />
                          </td>
                          <td className="p-2 tabular-nums">{tx.date}</td>
                          <td className="p-2 font-semibold">
                            {merchantLabel(tx, tCategories, tSubCategories, tCommon("unspecified"))}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {tx.currency} {tx.amount.toFixed(2)}
                          </td>
                          <td className="p-2 text-gray-500 dark:text-gray-400">{tx.category}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      setCsvPreview([]);
                      setCsvFile(null);
                    }}
                    className="rounded-lg border border-gray-250 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-semibold px-3.5 py-2"
                  >
                    {t("cancel")}
                  </button>
                  <button
                    onClick={saveCSVTransactions}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 transition flex items-center gap-1"
                  >
                    {loading && <Loader2 className="h-3 w-3 animate-spin" />}
                    {t("csvBulkSave")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Unified Export Card */}
          <div className="rounded-2xl border border-gray-150 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-5 flex flex-col">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-gray-800 dark:text-white flex items-center gap-2 min-w-0">
                  <Download className="h-5 w-5 shrink-0 text-blue-500" />
                  <span className="min-w-0 truncate">{t("exportTitle")}</span>
                  <InfoTip label={t("csvExportTipLabel")}>
                    {exportFormat === "csv" ? t("csvExportHint") : t("jsonExportHint")}
                  </InfoTip>
                </h2>
                <Segmented
                  size="sm"
                  value={exportFormat}
                  onChange={setExportFormat}
                  ariaLabel={t("exportFormatLabel")}
                  options={[
                    { value: "csv", label: t("exportFormatCsv") },
                    { value: "json", label: t("exportFormatJson") },
                  ]}
                />
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {exportFormat === "csv" ? t("csvExportSummary") : t("jsonExportSummary")}
              </p>
              {exportFormat === "csv" && (
                <p className="inline-block max-w-full rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-200 wrap-break-word">
                  {t("exportTarget", {
                    ledger: tAccountType(accountType),
                    scope: scope === "ALL" ? t("exportAll") : scope,
                  })}
                </p>
              )}
            </div>

            {exportFormat === "csv" ? (
              <>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                      {t("exportAccount")}
                    </span>
                    <Dropdown
                      value={exportAccountId}
                      onChange={setExportAccountId}
                      ariaLabel={t("exportAccount")}
                      size="sm"
                      options={[
                        { value: "all", label: t("exportAllAccounts") },
                        ...exportAccounts.map((a) => ({
                          value: a.id,
                          label:
                            scope === "ALL"
                              ? `${accountPickerLabel(a)} (${a.currency})`
                              : accountPickerLabel(a),
                        })),
                      ]}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                        {t("exportPeriod")}
                      </span>
                      <label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                        <input
                          type="checkbox"
                          checked={exportAllTime}
                          onChange={(e) => setExportAllTime(e.target.checked)}
                          className="rounded-sm text-blue-600"
                        />
                        <span className="whitespace-nowrap">{t("exportAllTime")}</span>
                      </label>
                    </div>
                    {!exportAllTime && (
                      <div className="space-y-2" role="group" aria-label={t("exportRange")}>
                        {(["from", "to"] as const).map((which) => {
                          const value = which === "from" ? exportFrom : exportTo;
                          return (
                            <div key={which} className="flex items-center gap-2">
                              <span className="w-12 shrink-0 text-xs text-gray-500 dark:text-gray-400">
                                {which === "from" ? t("exportFrom") : t("exportTo")}
                              </span>
                              <div className="flex min-w-0 flex-1 items-center justify-between rounded-xl border border-gray-250 bg-white px-1 dark:border-gray-700 dark:bg-gray-800">
                                <button
                                  type="button"
                                  aria-label={tCommon("previousMonth")}
                                  onClick={() => shiftExport(which, -1)}
                                  className="shrink-0 rounded-lg p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                                >
                                  <ChevronLeft className="h-4 w-4" />
                                </button>
                                <MonthPicker
                                  value={fromYearMonth(value)}
                                  onChange={(d) => pickExport(which, d)}
                                  locale={locale}
                                  triggerClassName="mx-0 min-w-0 truncate px-2 py-1 text-center"
                                  titleClassName="text-xs font-semibold tracking-normal whitespace-nowrap"
                                />
                                <button
                                  type="button"
                                  aria-label={tCommon("nextMonth")}
                                  onClick={() => shiftExport(which, 1)}
                                  className="shrink-0 rounded-lg p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                                >
                                  <ChevronRight className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={exportToCSV}
                  className="mt-auto w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-3 transition flex items-center justify-center gap-1.5 shadow-xs"
                  disabled={loading}
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span className="whitespace-nowrap">{t("csvDownload")}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleJsonBackupExport}
                disabled={exportingJson}
                className="mt-auto w-full rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold py-3 transition flex items-center justify-center gap-1.5 shadow-xs"
              >
                {exportingJson ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span className="whitespace-nowrap">{t("jsonDownload")}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {activeSubTab === "bank" && (
        <BankImportPanel
          scope={scope}
          accountType={accountType}
          presets={presets}
          onChanged={onChanged}
          onSubscriptions={onSubscriptions}
        />
      )}

      {/* SUB TAB 3: SCAN LOGS */}
      {activeSubTab === "logs" && (
        <div className="rounded-2xl border border-gray-150 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4">
          <div className="flex justify-between items-center border-b border-gray-100 dark:border-gray-800 pb-3">
            <div className="flex items-baseline gap-3">
              <h2 className="text-base font-bold text-gray-800 dark:text-white">{t("logsTitle")}</h2>
              {aiUsage && (
                <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                  {t("aiUsage", { used: aiUsage.used, limit: aiUsage.limit })}
                </span>
              )}
            </div>
            <button
              onClick={loadLogs}
              className="rounded-lg border border-gray-250 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 px-3 py-1.5 text-xs text-gray-700 dark:text-gray-300 font-semibold"
              disabled={loadingLogs}
            >
              {t("refresh")}
            </button>
          </div>

          {loadingLogs ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-sm text-gray-500 dark:text-gray-400 py-12 text-center italic">
              {t("logsEmpty")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-500 dark:text-gray-400">
                <thead className="bg-gray-50 dark:bg-gray-800/40 text-gray-600 dark:text-gray-300 border-b border-gray-150 dark:border-gray-800">
                  <tr>
                    <th className="p-3">{t("colUploadedAt")}</th>
                    <th className="p-3">{t("colFileName")}</th>
                    <th className="p-3">{t("colAi")}</th>
                    <th className="p-3">{t("colResult")}</th>
                    <th className="p-3">{t("colRating")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-150 dark:divide-gray-800/80">
                  {logs.map((log) => {
                    const openEntry = log.transaction_id
                      ? () => {
                          fetchTransaction(log.transaction_id!)
                            .then((tx) => onOpenTransaction?.(tx))
                            .catch(() => loadLogs());
                        }
                      : undefined;
                    return (
                    <tr
                      key={log.id}
                      onClick={openEntry}
                      className={`hover:bg-gray-50/50 ${openEntry ? "cursor-pointer" : ""}`}
                    >
                      <td className="p-3 tabular-nums text-gray-500 dark:text-gray-400">
                        {new Date(log.timestamp).toLocaleString(undefined, { timeZone: "America/Toronto" })}
                      </td>
                      <td className="p-3 font-semibold text-gray-800 dark:text-white">
                        {log.file_name}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {log.status === "failed" ? t("failed") : log.ai_used ? t("aiUsed") : t("aiNotUsed")}
                      </td>
                      <td className="p-3">
                        {log.transaction_id ? (
                          <span className="text-green-600 dark:text-green-400 font-semibold flex items-center gap-0.5 whitespace-nowrap underline underline-offset-2">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {t("saved")}
                          </span>
                        ) : log.deleted ? (
                          <span className="text-gray-500 dark:text-gray-400 font-semibold flex items-center gap-0.5 whitespace-nowrap">
                            <Trash2 className="h-3.5 w-3.5" /> {t("deleted")}
                          </span>
                        ) : log.status === "success" ? (
                          <span className="text-gray-500 dark:text-gray-400 font-semibold flex items-center gap-0.5 whitespace-nowrap">
                            <AlertCircle className="h-3.5 w-3.5" /> {t("notSaved")}
                          </span>
                        ) : (
                          <span className="text-red-500 font-semibold flex items-center gap-0.5 whitespace-nowrap" title={log.error_message || ""}>
                            <AlertCircle className="h-3.5 w-3.5" />{" "}
                            {t("failedReason", {
                              reason: t(
                                ({
                                  network: "reasonNetwork",
                                  hourLimit: "reasonHourLimit",
                                  dayLimit: "reasonDayLimit",
                                } as const)[log.error_code as "network" | "hourLimit" | "dayLimit"] ?? "reasonOther"
                              ),
                            })}
                          </span>
                        )}
                      </td>
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              const newFb = log.feedback === "thumbs_up" ? null : "thumbs_up";
                              await updateOCRLogFeedback(log.id, newFb);
                              loadLogs();
                            }}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 ${
                              log.feedback === "thumbs_up" ? "text-green-500" : "text-gray-500 dark:text-gray-400"
                            }`}
                            title={t("ratingGood")}
                          >
                            <ThumbsUp className="h-4 w-4" />
                          </button>
                          <button
                            onClick={async () => {
                              const newFb = log.feedback === "thumbs_down" ? null : "thumbs_down";
                              await updateOCRLogFeedback(log.id, newFb);
                              loadLogs();
                            }}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 ${
                              log.feedback === "thumbs_down" ? "text-red-500" : "text-gray-500 dark:text-gray-400"
                            }`}
                            title={t("ratingBad")}
                          >
                            <ThumbsDown className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
