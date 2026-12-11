"use client";

import { ArrowUpRight, Camera, Check, ChevronDown, Loader2, SkipForward, Trash2, X, Plus, ImagePlus, Play, RotateCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { formatTaxPercent } from "@/lib/canada-tax";

import AccountButtonPicker from "@/components/AccountButtonPicker";
import AccountRegisterModal from "@/components/AccountRegisterModal";
import ScanProgressBar from "@/components/ScanProgressBar";
import AccountSelect, { ACCOUNT_NONE } from "@/components/AccountSelect";
import AddableSelect from "@/components/AddableSelect";
import CategoryButtonFlow, { type CategoryButtonFlowHandle } from "@/components/CategoryButtonFlow";
import CategorySelect from "@/components/CategorySelect";
import DayPicker from "@/components/DayPicker";
import InstitutionSelect from "@/components/InstitutionSelect";
import MerchantSelect, { type MerchantSelectHandle } from "@/components/MerchantSelect";
import { hasCachedCategoryPickerMode, useCategoryPickerMode } from "@/lib/category-picker-mode";
import { merchantLabel, realMerchant } from "@/lib/merchant";
import { useAccountDefaults } from "@/lib/useAccountDefaults";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { cn } from "@/lib/utils";
import SettlementExpenseSelect, {
  type SettlementExpenseSelectHandle,
} from "@/components/SettlementExpenseSelect";
import SubCategorySelect from "@/components/SubCategorySelect";
import Dropdown from "@/components/ui/dropdown";
import Segmented from "@/components/ui/segmented";
import SwipeableRow from "@/components/SwipeableRow";
import {
  AccountType,
  CategoryPresets,
  Currency,
  LedgerScope,
  EXPENSE_CATEGORY_INVESTMENT,
  FinancialAccount,
  INCOME_CATEGORY_SETTLEMENT,
  SUB_CATEGORY_SETTLEMENT,
  SUB_CATEGORY_REFUND,
  TRANSFER_CATEGORY,
  TRANSFER_SUB_CARD_REPAYMENT,
  TRANSFER_SUB_ACCOUNT_TRANSFER,
  TRANSFER_SUB_SHARED_FUNDING,
  TRANSFER_SUB_SHARED_WITHDRAWAL,
  SettleableExpense,
  NewTransaction,
  SubscriptionOccurrence,
  Transaction,
  TransactionType,
  addCustomCategory,
  addCustomSubCategory,
  addInstitution,
  accountLabel,
  categoriesForType,
  createCrossSettlement,
  createTransaction,
  linkOCRLogTransaction,
  deleteTransaction,
  fetchAccounts,
  fetchInstitutionSuggestions,
  fetchMerchantSuggestions,
  fetchSettleableExpenses,
  effectiveExpenseAmount,
  resolveAccountCountry,
  resolveDefaultAccountId,
  setAccountDefault,
  formatAmount,
  formatAmountInput,
  amountToInput,
  parseAmountInput,
  hasSettlement,
  isNonCashflowTransaction,
  isSettlementTransaction,
  pairedTransferLedgers,
  normalizeTransferCategory,
  normalizeTransferSubCategory,
  subCategoriesFor,
  subscriptionScheduleAmountClass,
  updateTransaction,
  searchStocks,
  fetchExchangeRate,
  fetchStockHoldings,
  StockHolding,
  ExchangeRate,
  ParsedTransaction,
  TransactionItem,
  parseReceiptsOrStatements,
  parseReceiptItems,
  fetchAllMerchants,
  fetchUserSettings,
  lookupMerchant,
  ExpenseReturnDraft,
  SubscriptionDraft,
} from "@/lib/api";
import {
  canonicalizeCategory,
  canonicalizeSubCategory,
  categoryI18nKey,
  isSubscriptionEntry,
  subCategoryI18nKey,
  translateCategory,
  translateSubCategory,
} from "@/lib/category-i18n";
import { showToast } from "@/components/ui/toast";
import { dayKey, parseDate, scanDate } from "@/lib/date";
import { isApiError, translateError } from "@/lib/errors";
import { onEntryTypeSignal, onMoveKindSignal } from "@/lib/tour/signals";
import type { TourEntryType, TourMoveKind } from "@/lib/tour/steps";
import { translateSubscriptionSource } from "@/lib/subscription-i18n";
import type { BankCountry } from "@/lib/banks";
import {
  COUNTRIES,
  countryForCurrency,
  currenciesForCountries,
  currencyFlag,
  isCountryCurrency,
} from "@/lib/locale-countries";

const STOCK_BUY_SUB = canonicalizeSubCategory("Stock purchase");
const STOCK_SELL_CATEGORY = canonicalizeCategory("Finance / other");
const STOCK_SELL_SUB = canonicalizeSubCategory("Stock sale proceeds");

const TIP_SUB_CATEGORIES = new Set(["외식/배달", "카페/간식"]);
const NO_SPIN =
  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";
const ITEM_GRID =
  "grid grid-cols-[minmax(6.5rem,2fr)_minmax(5.5rem,1.5fr)_minmax(3.5rem,0.8fr)_minmax(5.5rem,1.2fr)_minmax(4.5rem,1fr)_minmax(4.5rem,1fr)_2rem] gap-2";

type QueueDraft = ParsedTransaction;
type QueueStatus = "saved" | "skipped" | undefined;

/** Next tab that is neither saved nor skipped, searching forward from `from` and wrapping; -1 when all are done. */
function nextOpenTab(status: QueueStatus[], total: number, from: number): number {
  for (let step = 1; step <= total; step++) {
    const i = (from + step) % total;
    if (!status[i]) return i;
  }
  return -1;
}

interface Props {
  currency: Currency;
  /** Sales tax percent of the province chosen in Settings. */
  taxPercent?: number;
  ledgerScope?: LedgerScope;
  enabledCountries?: BankCountry[];
  accountType?: AccountType;
  /** Personal ↔ shared transfers need a linked partner. */
  hasPartner?: boolean;
  /** Receipts scanned from the queue sheet; more than one opens as tabs. */
  parsedTransactions?: ParsedTransaction[] | null;
  /** Open on the Settle tab with this expense already picked. */
  settleExpense?: Transaction | null;
  /** Open in focused Refund mode for this expense. */
  refundExpense?: Transaction | null;
  /** Open directly in dedicated stock Buy / Sell mode (from StocksView). */
  stockTrade?: { side: "buy" | "sell"; accountId?: string } | null;
  /** Editing an expense: close this and start settling it. */
  onStartSettle?: (tx: Transaction) => void;
  /** Editing an expense: close this and start refunding it. */
  onStartRefund?: (tx: Transaction) => void;
  allowCurrencyPick?: boolean;
  onCurrencyChange?: (currency: Currency) => void;
  presets: CategoryPresets;
  defaultDate: Date;
  onDateChange: (date: Date) => void;
  dayTransactions: Transaction[];
  dayPendingOccurrences?: SubscriptionOccurrence[];
  editingTransaction?: Transaction | null;
  onClose: () => void;
  onSaved: () => void;
  /** Restored expense draft when returning from SubscriptionRegisterModal via Back. */
  initialDraft?: ExpenseReturnDraft | null;
  /** Optional entry type set by an active tutorial step when opening the form. */
  initialEntryType?: TourEntryType | null;
  /** Optional Settle/Move kind set by an active tutorial step when opening the form. */
  initialMoveKind?: TourMoveKind | null;
  /** A new entry that repeats (culture > subscription), so it can also become a subscription. */
  onSubscriptionEntry?: (draft: SubscriptionDraft) => void;
  /** Switch to SubscriptionRegisterModal in-place without saving an expense, storing a return draft. */
  onSwitchToRecurring?: (
    subDraft: SubscriptionDraft,
    returnDraft: ExpenseReturnDraft
  ) => void;
  onSelectTransaction?: (tx: Transaction) => void;
  onSelectPendingOccurrence?: (occ: SubscriptionOccurrence) => void;
  onSkipPendingOccurrence?: (occ: SubscriptionOccurrence) => void;
  onPresetsChange: (presets: CategoryPresets) => void;
}

function convertCurrency(
  amount: number,
  from: Currency,
  to: Currency,
  rate: ExchangeRate | null
): number {
  if (from === to) return amount;
  if (!rate) return amount;

  const key = `${from.toLowerCase()}_${to.toLowerCase()}`;
  if (key === "usd_krw" && rate.usd_krw) return amount * rate.usd_krw;
  if (key === "krw_usd" && rate.krw_usd) return amount * rate.krw_usd;
  if (key === "usd_cad" && rate.usd_cad) return amount * rate.usd_cad;
  if (key === "cad_usd" && rate.cad_usd) return amount * rate.cad_usd;
  if (key === "cad_krw") return amount * rate.cad_krw;
  if (key === "krw_cad") return amount * rate.krw_cad;

  // Cross rate conversion fallback
  if (from === "USD" && to === "KRW" && rate.usd_cad) {
    return amount * rate.usd_cad * rate.cad_krw;
  }
  if (from === "KRW" && to === "USD" && rate.krw_cad && rate.cad_usd) {
    return amount * rate.krw_cad * rate.cad_usd;
  }
  return amount;
}

/** Move/Settle kind buttons: account move, card repayment (its sub-category name) and settlement. */
const MOVE_KIND_SETTLEMENT = "settlement";
const MOVE_KIND_ACCOUNT = "move";
const TOUR_SAMPLE_EXPENSE_ID = "__tour_sample_expense__";
const LAST_MOVE_KIND_KEY = "pairpocket.lastMoveKind";
const VALID_MOVE_KINDS = new Set([
  MOVE_KIND_ACCOUNT,
  TRANSFER_SUB_CARD_REPAYMENT,
  MOVE_KIND_SETTLEMENT,
]);

function readLastMoveKind(): string {
  if (typeof window === "undefined") return MOVE_KIND_ACCOUNT;
  try {
    const stored = window.localStorage.getItem(LAST_MOVE_KIND_KEY);
    return stored && VALID_MOVE_KINDS.has(stored) ? stored : MOVE_KIND_ACCOUNT;
  } catch {
    return MOVE_KIND_ACCOUNT;
  }
}

function saveLastMoveKind(kind: string): void {
  if (typeof window === "undefined" || !VALID_MOVE_KINDS.has(kind)) return;
  try {
    window.localStorage.setItem(LAST_MOVE_KIND_KEY, kind);
  } catch {
    // Storage may be unavailable in private browsing modes.
  }
}

/** Big amount: shrinks by length so a long number never overflows (never below 28px, above the iOS zoom limit). */
function amountFontPx(length: number, focused: boolean): number {
  const max = focused ? 40 : 52;
  return Math.max(28, Math.min(max, Math.floor(240 / (Math.max(length, 1) * 0.6))));
}

export default function TransactionModal({
  currency,
  taxPercent = 13,
  ledgerScope = "ALL",
  enabledCountries,
  accountType = "personal",
  hasPartner = false,
  parsedTransactions = null,
  settleExpense = null,
  refundExpense = null,
  stockTrade = null,
  onStartSettle,
  onStartRefund,
  allowCurrencyPick = false,
  onCurrencyChange,
  presets,
  defaultDate,
  onDateChange,
  dayTransactions,
  dayPendingOccurrences = [],
  editingTransaction = null,
  initialDraft = null,
  initialEntryType = null,
  initialMoveKind = null,
  onClose,
  onSaved,
  onSubscriptionEntry,
  onSwitchToRecurring,
  onSelectTransaction,
  onSelectPendingOccurrence,
  onSkipPendingOccurrence,
  onPresetsChange,
}: Props) {
  const locale = useLocale();
  const tTx = useTranslations("transaction");
  const tAccount = useTranslations("account");
  const tLedger = useTranslations("ledger");
  const tAccountType = useTranslations("accountType");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tCategories = useTranslations("categories");
  const tSubCategories = useTranslations("subCategories");
  const tSub = useTranslations("subscriptions");
  const titleId = useId();

  const isEditing = Boolean(editingTransaction);
  // Only an existing expense with money left to settle/refund (not a transfer, settlement or stock trade).
  const canOffsetThis = Boolean(
    editingTransaction &&
      editingTransaction.type === "expense" &&
      !editingTransaction.pair_kind &&
      !editingTransaction.is_stock_trade &&
      !isNonCashflowTransaction(editingTransaction) &&
      effectiveExpenseAmount(editingTransaction) > 0
  );
  const canSettleThis = Boolean(onStartSettle && canOffsetThis);
  const canRefundThis = Boolean(onStartRefund && canOffsetThis);

  const [type, setType] = useState<TransactionType>("expense");
  /** The Settle/Move tab: settlements and transfers are picked by kind, not by category. */
  const [moveTab, setMoveTab] = useState(false);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [settlesExpenseId, setSettlesExpenseId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [institution, setInstitution] = useState("");
  const [allMerchants, setAllMerchants] = useState<string[]>([]);

  useEffect(() => {
    fetchAllMerchants(accountType).then(setAllMerchants);
  }, [accountType]);

  async function handleMerchantChange(val: string) {
    setMerchant(val);
    if (val && val.trim()) {
      const res = await lookupMerchant(val, accountType);
      if (res.found && res.category && res.sub_category) {
        setCategory(res.category);
        setSubCategory(res.sub_category);
      }
    }
  }

  // Stock trading states
  const [isStockTrade, setIsStockTrade] = useState(false);
  const [tradeType, setTradeType] = useState<"buy" | "sell">("buy");
  const [ticker, setTicker] = useState("");
  const [tickerSearch, setTickerSearch] = useState("");
  const [tickerSuggestions, setTickerSuggestions] = useState<{ ticker: string; name: string }[]>([]);
  const [shares, setShares] = useState("");
  const [price, setPrice] = useState("");
  const [fee, setFee] = useState("");
  const [stockName, setStockName] = useState("");
  const [txCurrency, setTxCurrency] = useState<Currency>(currency);
  const [transactionCurrency, setTransactionCurrency] = useState<Currency>(currency);
  const [exchangeRate, setExchangeRate] = useState<ExchangeRate | null>(null);
  const { defaults: accountDefaults, setDefaults: setAccountDefaults } =
    useAccountDefaults(accountType);
  const [merchantHints, setMerchantHints] = useState<string[]>([]);
  const [institutionOptions, setInstitutionOptions] = useState<string[]>([]);
  const [settleableExpenses, setSettleableExpenses] = useState<SettleableExpense[]>(
    []
  );
  // Settling from the other ledger's account (personal ↔ shared).
  const [payAccounts, setPayAccounts] = useState<FinancialAccount[]>([]);
  const [payFromId, setPayFromId] = useState("");
  const [settlementSourceChosen, setSettlementSourceChosen] = useState(
    Boolean(editingTransaction || settleExpense)
  );
  const settlementExpenseRef = useRef<SettlementExpenseSelectHandle>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [sharedAccounts, setSharedAccounts] = useState<FinancialAccount[]>([]);
  const [personalAccounts, setPersonalAccounts] = useState<FinancialAccount[]>(
    []
  );
  const [ownedHoldings, setOwnedHoldings] = useState<StockHolding[]>([]);
  const [selectedHoldingId, setSelectedHoldingId] = useState("");
  const [accountId, setAccountId] = useState(ACCOUNT_NONE);
  const [counterAccountId, setCounterAccountId] = useState(ACCOUNT_NONE);
  const [showAccountRegister, setShowAccountRegister] = useState(false);
  const [accountRegisterTarget, setAccountRegisterTarget] = useState<
    "primary" | "counter"
  >("primary");
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [dualAccountsLoading, setDualAccountsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // The date text the scan read when it looked wrong ("" if none); saving waits until it is checked.
  const [dateCheck, setDateCheck] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<"scanRefund" | "scanBlank" | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydratedEditId, setHydratedEditId] = useState<string | null>(null);
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [showItems, setShowItems] = useState(false);
  const [subtotal, setSubtotal] = useState("");
  const [taxAmount, setTaxAmount] = useState("");
  type QueuedScanImage = {
    id: string;
    file: File;
    previewUrl: string;
  };

  const MAX_IMAGES = 15;
  const [scanQueue, setScanQueue] = useState<QueuedScanImage[]>([]);
  const [scannedFile, setScannedFile] = useState<File | null>(null);
  const [dragOverModal, setDragOverModal] = useState(false);
  const dragDepthRef = useRef(0);
  const pressStartedOnBackdrop = useRef(false);
  const totalDerivedRef = useRef(false);
  const [tipPercent, setTipPercent] = useState("");
  const [tipAmount, setTipAmount] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanPercent, setScanPercent] = useState(0);
  const [duplicatesDismissed, setDuplicatesDismissed] = useState(false);
  const [scanHint, setScanHint] = useState<string | null>(null);
  // Scan failures are shown in the scan card, not in the form's error line.
  const [scanError, setScanError] = useState<string | null>(null);
  // One draft per scanned receipt; edits are written back when leaving a tab.
  const [parsedQueue, setParsedQueue] = useState<QueueDraft[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [queueStatus, setQueueStatus] = useState<QueueStatus[]>([]);
  const [scanRetryCount, setScanRetryCount] = useState(0);
  const [isTaxChecked, setIsTaxChecked] = useState(true);
  const amountRowRef = useRef<HTMLDivElement>(null);
  // Phones: the sheet never moves on open. When the amount is tapped, the sheet scrolls so the
  // amount row sits at the top (scan panel scrolled out) once the keyboard has resized the view.
  function scrollAmountToTop() {
    if (typeof document !== "undefined" && document.querySelector("[data-tour-overlay]")) {
      return;
    }
    const dialog = dialogRef.current;
    const row = amountRowRef.current;
    if (!dialog || !row || !window.matchMedia("(max-width: 639px)").matches) return;
    const place = () => {
      const offset =
        row.getBoundingClientRect().top - dialog.getBoundingClientRect().top + dialog.scrollTop;
      dialog.scrollTo({ top: Math.max(0, offset - 8), behavior: "auto" });
    };
    requestAnimationFrame(place);
    // iOS resizes the visual viewport as the keyboard opens; place once more after that, then stop.
    const vv = window.visualViewport;
    if (!vv) return;
    const done = () => {
      vv.removeEventListener("resize", onResize);
      clearTimeout(timer);
    };
    const onResize = () => {
      place();
      done();
    };
    const timer = setTimeout(done, 700);
    vv.addEventListener("resize", onResize);
  }
  // Opened from an expense's "Settle this": start on the Settle tab with that expense picked.
  useEffect(() => {
    if (!settleExpense) return;
    setMoveTab(true);
    setType("income");
    setCategory(INCOME_CATEGORY_SETTLEMENT);
    setSubCategory(SUB_CATEGORY_SETTLEMENT);
    setSettlesExpenseId(settleExpense.id);
    setSettlementSourceChosen(true);
    setAmount(amountToInput(effectiveExpenseAmount(settleExpense), settleExpense.currency));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opened from an expense's "Refund": start in focused Refund mode for that expense.
  useEffect(() => {
    if (!refundExpense) return;
    setMoveTab(false);
    setType("income");
    setCategory(INCOME_CATEGORY_SETTLEMENT);
    setSubCategory(SUB_CATEGORY_REFUND);
    setSettlesExpenseId(refundExpense.id);
    setAmount(amountToInput(effectiveExpenseAmount(refundExpense), refundExpense.currency));
    setMerchant(realMerchant(refundExpense.merchant));
    setAccountId(refundExpense.account_id || ACCOUNT_NONE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restored when clicking Back in SubscriptionRegisterModal: keep everything typed.
  useEffect(() => {
    if (!initialDraft) return;
    setType("expense");
    setMoveTab(false);
    setAmount(initialDraft.amount);
    setMerchant(initialDraft.merchant);
    setNote(initialDraft.note);
    setCategory(initialDraft.category);
    setSubCategory(initialDraft.subCategory);
    if (initialDraft.accountId && initialDraft.accountId !== ACCOUNT_NONE) {
      setAccountId(initialDraft.accountId);
    }
    setSubtotal(initialDraft.subtotal);
    setTaxAmount(initialDraft.taxAmount);
    setTipPercent(initialDraft.tipPercent);
    setTipAmount(initialDraft.tipAmount);
    setItems(initialDraft.items);
    if (initialDraft.items.length > 0) setShowItems(true);
    setIsTaxChecked(initialDraft.isTaxChecked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opened from StocksView "+ Buy / Sell": start directly in stock trade mode.
  useEffect(() => {
    if (!stockTrade) return;
    const side = stockTrade.side;
    setMoveTab(false);
    setIsStockTrade(true);
    setTradeType(side);
    if (side === "sell") {
      setType("income");
      setCategory(STOCK_SELL_CATEGORY);
      setSubCategory(STOCK_SELL_SUB);
    } else {
      setType("expense");
      setCategory(EXPENSE_CATEGORY_INVESTMENT);
      setSubCategory(STOCK_BUY_SUB);
    }
    if (stockTrade.accountId) {
      setAccountId(stockTrade.accountId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Manual entry opens with the cursor in the amount. Opening with scanned data (or editing) does
  // not, so a filled form is reviewed first. On phones the amount's onFocus scrolls it into view.
  useEffect(() => {
    if (editingTransaction || parsedTransactions || settleExpense || refundExpense || initialDraft || stockTrade) return;
    amountInputRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const amountId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const categoryPickerMode = useCategoryPickerMode();
  const useCategoryButtons = categoryPickerMode === "buttons" && !moveTab;
  const useAccountButtons = categoryPickerMode === "buttons";
  const merchantSelectRef = useRef<MerchantSelectHandle>(null);
  const categoryFlowRef = useRef<CategoryButtonFlowHandle>(null);
  const afterCategoryRef = useRef<HTMLDivElement>(null);
  const submitRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasCachedCategoryPickerMode()) {
      fetchUserSettings().catch(() => {});
    }
  }, []);

  const handleMerchantComplete = useCallback(() => {
    merchantSelectRef.current?.closeAndBlur();
    requestAnimationFrame(() => {
      categoryFlowRef.current?.scrollToMajor();
    });
  }, []);

  const handleSubCategoryFlowSelected = useCallback(() => {
    requestAnimationFrame(() => {
      const behavior: ScrollBehavior = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches
        ? "auto"
        : "smooth";
      const target =
        afterCategoryRef.current && afterCategoryRef.current.offsetHeight > 140
          ? afterCategoryRef.current
          : submitRowRef.current ?? afterCategoryRef.current;
      target?.scrollIntoView({ behavior, block: "nearest" });
    });
  }, []);
  const [amountFocused, setAmountFocused] = useState(false);
  const [modalDragY, setModalDragY] = useState(0);
  const dragYRef = useRef(0);
  const touchStartY = useRef<number | null>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const [itemsScanning, setItemsScanning] = useState(false);
  const itemsScanInputRef = useRef<HTMLInputElement>(null);

  const defaultUnit = tTx("defaultItemUnit");
  const [availableUnits, setAvailableUnits] = useState<string[]>(() =>
    Array.from(
      new Set([
        defaultUnit,
        "g",
        "kg",
        "ml",
        "L",
        "lb",
        "pack",
        "ea",
      ])
    )
  );

  function handleAddCustomUnit(itemIdx: number) {
    const input = window.prompt(tTx("addUnitPrompt"));
    if (!input) return;
    const trimmed = input.trim();
    if (!trimmed) return;
    if (!availableUnits.includes(trimmed)) {
      setAvailableUnits((prev) => [...prev, trimmed]);
    }
    const newItems = [...items];
    newItems[itemIdx] = { ...newItems[itemIdx], unit: trimmed };
    setItems(newItems);
  }

  function clearScanQueue() {
    setScanError(null);
    setScanQueue((prev) => {
      prev.forEach((q) => {
        if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
      });
      return [];
    });
  }

  function addScanQueueFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    setError(null);
    const list = Array.from(fileList as FileList | File[]);
    const valid = list.filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf"
    );
    if (!valid.length) {
      setError(tTx("scanUnsupportedFile"));
      return;
    }

    setScanQueue((prev) => {
      const room = MAX_IMAGES - prev.length;
      if (room <= 0) {
        setError(tTx("scanMaxFiles", { max: MAX_IMAGES }));
        return prev;
      }
      const accepted = valid.slice(0, room);
      if (valid.length > room) {
        setError(tTx("scanMaxFiles", { max: MAX_IMAGES }));
      }
      const next = accepted.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : "",
      }));
      return [...prev, ...next];
    });

    if (scanInputRef.current) scanInputRef.current.value = "";
  }

  // Desktop: pasting an image from the clipboard fills the scan card.
  const addScanFilesRef = useRef(addScanQueueFiles);
  addScanFilesRef.current = addScanQueueFiles;
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const images = Array.from(e.clipboardData?.items ?? [])
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f !== null);
      if (images.length === 0 || moveTab) return;
      e.preventDefault();
      addScanFilesRef.current(images);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [moveTab]);

  function removeQueuedScan(id: string) {
    setScanQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target && target.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
    setError(null);
  }

  async function startBatchModalScan(isRetry = false) {
    if (scanning || scanQueue.length === 0) return;
    const nextRetry = isRetry ? scanRetryCount + 1 : 0;
    setScanRetryCount(nextRetry);

    setScanning(true);
    setScanHint(
      nextRetry >= 2
        ? tTx("scanningRetry")
        : tTx("scanning")
    );
    setError(null);
    setScanError(null);
    const files = scanQueue.map((q) => q.file);
    try {
      setScanPercent(0);
      setDuplicatesDismissed(false);
      const results = await parseReceiptsOrStatements(files, {
        flowType: type,
        retryCount: nextRetry,
        onProgress: setScanPercent,
      });
      const flat: ParsedTransaction[] = [];
      for (const r of results as Array<ParsedTransaction & { transactions?: ParsedTransaction[] }>) {
        if (Array.isArray((r as { transactions?: ParsedTransaction[] }).transactions)) {
          for (const tx of (r as { transactions: ParsedTransaction[] }).transactions) {
            flat.push({ ...tx, file_name: r.file_name, log_id: r.log_id, items: tx.items || [] });
          }
        } else if (r?.date != null) {
          flat.push(r);
        }
      }
      if (flat.length === 0) {
        setScanHint(null);
        setScanError(tTx("scanEmpty"));
        return;
      }
      setScannedFile(files[0] || null);
      setParsedQueue(flat);
      setQueueIndex(0);
      setQueueStatus([]);
      applyParsedTransaction(flat[0]);
      // Files that failed (for example over the hourly limit) are dropped from the results.
      if (results.length < files.length) {
        setScanError(tTx("scanSomeFailed", { failed: files.length - results.length }));
      }
      setScanHint(
        flat.length > 1
          ? tTx("scanQueueFound", { count: flat.length })
          : nextRetry >= 2
          ? tTx("scanHighAccuracyDone")
          : tTx("scanFilled")
      );
    } catch (err: unknown) {
      setScanHint(null);
      setScanError(translateError(err, tErrors, "aiFailed"));
    } finally {
      setScanning(false);
    }
  }

  async function handleItemsScan(file: File) {
    setItemsScanning(true);
    setError(null);
    try {
      setScannedFile(file);
      const extracted = await parseReceiptItems(file);
      if (extracted && extracted.length > 0) {
        setItems(extracted);
        setShowItems(true);
      } else {
        setError(tTx("itemsScanEmpty"));
      }
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? translateError(err, tErrors, "aiFailed")
          : err instanceof Error
          ? err.message
          : tTx("itemsScanFailed")
      );
    } finally {
      setItemsScanning(false);
      if (itemsScanInputRef.current) itemsScanInputRef.current.value = "";
    }
  }

  async function handleReParseItemsFromExisting() {
    if (!scannedFile) return;
    setItemsScanning(true);
    setError(null);
    try {
      const extracted = await parseReceiptItems(scannedFile);
      if (extracted && extracted.length > 0) {
        setItems(extracted);
        setShowItems(true);
      } else {
        setError(tTx("itemsRescanEmpty"));
      }
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? translateError(err, tErrors, "aiFailed")
          : err instanceof Error
          ? err.message
          : tTx("itemsScanFailed")
      );
    } finally {
      setItemsScanning(false);
    }
  }

  const dateStr = dayKey(defaultDate);

  const editingLedgerTransfer = Boolean(
    isEditing &&
      editingTransaction &&
      normalizeTransferCategory(editingTransaction.category) === TRANSFER_CATEGORY &&
      pairedTransferLedgers(editingTransaction.sub_category || "")
  );

  const categoryOptions = useMemo(() => {
    const base = categoriesForType(presets, type).filter(
      (c) => c !== TRANSFER_CATEGORY && c !== INCOME_CATEGORY_SETTLEMENT
    );
    if (
      isEditing &&
      category &&
      !base.includes(category) &&
      category !== TRANSFER_CATEGORY &&
      category !== INCOME_CATEGORY_SETTLEMENT
    ) {
      return [...base, category];
    }
    return base;
  }, [presets, type, isEditing, category]);

  const subCategoryOptions = useMemo(() => {
    if (!category) return [];
    const base = subCategoriesFor(presets, type, category);
    if (isEditing && subCategory && !base.includes(subCategory)) {
      return [...base, subCategory];
    }
    return base;
  }, [presets, type, category, isEditing, subCategory]);

  const moveKindOptions = [
    { value: MOVE_KIND_ACCOUNT, label: tTx("moveKindTransfer") },
    { value: TRANSFER_SUB_CARD_REPAYMENT, label: tTx("moveKindCard") },
    { value: MOVE_KIND_SETTLEMENT, label: tTx("moveKindSettlement") },
  ];

  const isInvestment =
    type === "expense" && category === EXPENSE_CATEGORY_INVESTMENT;

  const isSettlement =
    type === "income" &&
    category === INCOME_CATEGORY_SETTLEMENT &&
    subCategory === SUB_CATEGORY_SETTLEMENT;

  const isRefund =
    Boolean(refundExpense) ||
    (type === "income" &&
      category === INCOME_CATEGORY_SETTLEMENT &&
      subCategory === SUB_CATEGORY_REFUND);

  const moveKind =
    category === TRANSFER_CATEGORY
      ? normalizeTransferSubCategory(subCategory) === TRANSFER_SUB_CARD_REPAYMENT
        ? TRANSFER_SUB_CARD_REPAYMENT
        : MOVE_KIND_ACCOUNT
      : isSettlement
        ? MOVE_KIND_SETTLEMENT
        : "";

  const normalizedSub = normalizeTransferSubCategory(subCategory);
  // (sending ledger, receiving ledger) for personal ↔ shared transfers.
  const ledgerPair =
    category === TRANSFER_CATEGORY ? pairedTransferLedgers(normalizedSub) : null;
  const isLedgerTransfer = ledgerPair !== null;
  const otherLedger: AccountType = accountType === "personal" ? "shared" : "personal";
  const isCardRepayment =
    type === "expense" &&
    category === TRANSFER_CATEGORY &&
    subCategory === TRANSFER_SUB_CARD_REPAYMENT;
  // From/to account UI for internal moves + ledger transfers.
  const isTransfer =
    (type === "expense" && category === TRANSFER_CATEGORY) ||
    (type === "income" && isLedgerTransfer);
  const isAccountMove = isTransfer && !isCardRepayment;
  // Unified personal + shared selection when partner is linked and not editing a locked cross-ledger leg.
  const isUnifiedAccountTransfer =
    isAccountMove && hasPartner && !editingLedgerTransfer;
  const isTransferCategory =
    category === TRANSFER_CATEGORY && (type === "expense" || isLedgerTransfer);
  // account_id is always in this ledger; on the receiving side it is the
  // "to" account and counter_account_id is the "from" account.
  const fromIsPrimary = !isLedgerTransfer || type === "expense";

  const isStockBuy = type === "expense" && category === "투자/저축" && subCategory === "주식 매수";
  const isStockSell = type === "income" && category === "금융/기타" && subCategory === "주식 판매수익";
  const isStock = isStockBuy || isStockSell;
  const isStockMode = Boolean(stockTrade) || Boolean(editingTransaction?.is_stock_trade) || isStock;

  const stockAccountFilter = useCallback(
    (acc: FinancialAccount) => {
      if (acc.kind !== "investment") return false;
      if (ledgerScope === "ALL") return true;
      const want = countryForCurrency(ledgerScope);
      const accCountry = resolveAccountCountry(acc);
      if (accCountry && want) return accCountry === want;
      return acc.currency === ledgerScope;
    },
    [ledgerScope]
  );

  const TAX_EXEMPT_SUB_CATEGORIES = useMemo(
    () =>
      new Set([
        "월세/모기지",
        "대중교통",
        "경조사비",
        "주식 매수",
        "FHSA 납입",
        "TFSA 납입",
        "저축성 예금",
        "세금",
        "학비/등록금",
        "카드 이자",
        "수수료/연회비",
        "카드 대금 결제",
        "계좌 이체",
        "투자 계좌 이체",
        "공용 계좌 입금",
        "개인 계좌로 인출",
      ]),
    []
  );

  const isTaxExemptCategory =
    category === "투자/저축" ||
    category === "세금" ||
    categoryI18nKey(category) === "financeTax" ||
    category === TRANSFER_CATEGORY ||
    subCategoryI18nKey(subCategory) === "insurance" ||
    TAX_EXEMPT_SUB_CATEGORIES.has(subCategory);

  const showTax =
    type === "expense" &&
    !moveTab &&
    !isRefund &&
    transactionCurrency !== "KRW" &&
    !isTaxExemptCategory;

  const ALL_TIP_SUB_CATEGORIES = useMemo(
    () => new Set(["외식/배달", "카페/간식", "택시/우버", "미용/뷰티"]),
    []
  );

  const showTip =
    type === "expense" &&
    !isRefund &&
    transactionCurrency !== "KRW" &&
    ALL_TIP_SUB_CATEGORIES.has(subCategory) &&
    !isTransferCategory;

  const HST_RATE = taxPercent / 100;
  // The scan row stays one line until it is tapped or files arrive (picker, paste, drop).
  const scanShown = !isEditing && !moveTab && !isStockMode && !isRefund;
  const isIncomeSource = type === "income" && !moveTab && !isRefund;
  const amountLabel = isRefund
    ? tTx("refundAmountLabel")
    : isStockMode
    ? isStockSell
      ? tTx("stockTotalSell")
      : tTx("stockTotalBuy")
    : moveTab
    ? tTx("totalMove")
    : type === "income"
    ? tTx("totalIncome")
    : tTx("totalExpense");


  // Groceries mix taxed and untaxed items, so the tax is typed from the
  // receipt instead of being estimated at the flat rate.
  const isMixedTaxCategory = subCategory === "식재료/장보기";

  // Subtotal, Tax and Tip stay behind the summary line unless they need hand edits.
  const breakdownOpen =
    showBreakdown || (showTax && isMixedTaxCategory) || (showTip && parseAmountInput(tipAmount) > 0);

  function round2(val: number): number {
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  // The Total is the anchor: once the user has entered it (or it was loaded),
  // Subtotal and Tax are only a breakdown of it and never move it. The Total
  // is derived from Subtotal only when it was empty to begin with.
  function handleSubtotalChange(raw: string, taxChecked = isTaxChecked) {
    const formatted = formatAmountInput(raw, transactionCurrency);
    setSubtotal(formatted);
    const sub = parseAmountInput(formatted);
    if (!showTax || sub <= 0) return;

    const tot = parseAmountInput(amount);
    if (taxChecked && tot > 0 && !totalDerivedRef.current) {
      const tax = round2(tot - sub - parseAmountInput(tipAmount));
      if (tax >= 0) {
        setTaxAmount(amountToInput(tax, transactionCurrency));
        return;
      }
    }

    let tax: number;
    if (!taxChecked) {
      tax = 0;
      setTaxAmount(amountToInput(tax, transactionCurrency));
    } else if (isMixedTaxCategory) {
      tax = parseAmountInput(taxAmount);
    } else {
      tax = round2(sub * HST_RATE);
      setTaxAmount(amountToInput(tax, transactionCurrency));
    }
    const preTip = sub + tax;
    const pct = parseFloat(tipPercent) || 0;
    let tip = parseAmountInput(tipAmount) || 0;
    if (pct > 0) {
      tip = round2(preTip * (pct / 100));
      setTipAmount(amountToInput(tip, transactionCurrency));
    }
    totalDerivedRef.current = true;
    setAmount(amountToInput(round2(preTip + tip), transactionCurrency));
  }

  function handleTaxChange(raw: string) {
    const formatted = formatAmountInput(raw, transactionCurrency);
    setTaxAmount(formatted);
    const tax = parseAmountInput(formatted);
    const sub = parseAmountInput(subtotal);
    const tip = parseAmountInput(tipAmount);
    const tot = parseAmountInput(amount);
    if (tot > 0 && !totalDerivedRef.current) {
      const nextSub = Math.max(0, round2(tot - tax - tip));
      setSubtotal(amountToInput(nextSub, transactionCurrency));
    } else if (sub > 0) {
      setAmount(amountToInput(round2(sub + tax + tip), transactionCurrency));
    }
  }

  function handleTipPercentChange(pctStr: string) {
    const cleanPct = pctStr.replace(/[^\d.]/g, "");
    setTipPercent(cleanPct);
    const pct = parseFloat(cleanPct) || 0;
    const sub = parseAmountInput(subtotal);
    const tax = parseAmountInput(taxAmount);
    const preTip = sub + tax;
    if (preTip > 0 && pct > 0) {
      const tip = round2(preTip * (pct / 100));
      setTipAmount(amountToInput(tip, transactionCurrency));
      setAmount(amountToInput(round2(preTip + tip), transactionCurrency));
    } else if (pct === 0) {
      setTipAmount("");
      setAmount(amountToInput(round2(preTip), transactionCurrency));
    }
  }

  function handleTipAmountChange(raw: string) {
    const formatted = formatAmountInput(raw, transactionCurrency);
    setTipAmount(formatted);
    const tip = parseAmountInput(formatted);
    const sub = parseAmountInput(subtotal);
    const tax = parseAmountInput(taxAmount);
    const preTip = sub + tax;
    if (preTip > 0) {
      const pct = round2((tip / preTip) * 100);
      setTipPercent(pct > 0 ? String(pct) : "");
      setAmount(amountToInput(round2(preTip + tip), transactionCurrency));
    }
  }

  function handleTotalChange(raw: string, taxChecked = isTaxChecked) {
    const formatted = formatAmountInput(raw, transactionCurrency);
    setAmount(formatted);
    totalDerivedRef.current = false;
    if (!showTax) return;
    const tot = parseAmountInput(formatted);
    if (tot <= 0) {
      setSubtotal("");
      if (!isMixedTaxCategory) setTaxAmount("");
      return;
    }
    const pct = parseFloat(tipPercent) || 0;
    let preTip: number;
    if (pct > 0) {
      preTip = round2(tot / (1 + pct / 100));
      setTipAmount(amountToInput(round2(tot - preTip), transactionCurrency));
    } else {
      preTip = Math.max(0, round2(tot - parseAmountInput(tipAmount)));
    }
    if (taxChecked && isMixedTaxCategory) {
      const typedTax = parseAmountInput(taxAmount);
      setSubtotal(amountToInput(Math.max(0, round2(preTip - typedTax)), transactionCurrency));
      return;
    }
    const sub = taxChecked ? round2(preTip / (1 + HST_RATE)) : preTip;
    const tax = round2(preTip - sub);
    setSubtotal(amountToInput(sub, transactionCurrency));
    setTaxAmount(amountToInput(tax, transactionCurrency));
  }

  // Filter owned holdings by active ledger scope and selected brokerage account
  const visibleHoldings = useMemo(() => {
    return ownedHoldings.filter((h) => {
      // 1. If account is selected, show holdings under that account
      if (accountId && accountId !== ACCOUNT_NONE) {
        return h.account_id === accountId;
      }
      // 2. Otherwise, check if the holding's brokerage matches the current scope
      if (ledgerScope === "ALL") return true;
      const acc = accounts.find((a) => a.id === h.account_id);
      return acc ? stockAccountFilter(acc) : true;
    });
  }, [ownedHoldings, accountId, ledgerScope, accounts, stockAccountFilter]);

  const currentCurrency = isStock ? transactionCurrency : currency;

  // Autocomplete ticker search effect
  useEffect(() => {
    if (!tickerSearch || tickerSearch.trim().length < 1) {
      setTickerSuggestions([]);
      return;
    }
    if (tickerSearch.toUpperCase() === ticker.toUpperCase()) {
      return;
    }
    const timer = setTimeout(() => {
      searchStocks(tickerSearch).then((list) => {
        setTickerSuggestions(list.map(s => ({ ticker: s.ticker, name: s.name })));
      }).catch(err => console.error("Search error", err));
    }, 400);
    return () => clearTimeout(timer);
  }, [tickerSearch, ticker]);

  // Amount auto-calculator effect
  useEffect(() => {
    if (isStock) {
      const s = parseFloat(shares);
      const p = parseFloat(price);
      if (!isNaN(s) && !isNaN(p)) {
        const tradeTotal = s * p;
        const converted = convertCurrency(tradeTotal, txCurrency, transactionCurrency, exchangeRate);
        setAmount(amountToInput(converted, transactionCurrency));
      }
    }
  }, [isStock, shares, price, txCurrency, transactionCurrency, exchangeRate]);

  const selectedSettleable = settleableExpenses.find(
    (e) => e.id === settlesExpenseId
  );
  const refundTarget = refundExpense
    ? {
        merchant: refundExpense.merchant,
        date: refundExpense.date,
        amount: refundExpense.amount,
        currency: refundExpense.currency,
        category: refundExpense.category,
        sub_category: refundExpense.sub_category,
        remaining: effectiveExpenseAmount(refundExpense),
      }
    : isRefund && editingTransaction
      ? {
          merchant:
            selectedSettleable?.merchant ??
            editingTransaction.origin?.merchant ??
            editingTransaction.merchant,
          date:
            selectedSettleable?.date ??
            editingTransaction.origin?.date ??
            editingTransaction.date,
          amount:
            selectedSettleable?.amount ??
            editingTransaction.origin?.amount ??
            editingTransaction.amount,
          currency:
            editingTransaction.origin?.currency ?? editingTransaction.currency,
          category:
            selectedSettleable?.category ??
            editingTransaction.origin?.category ??
            "",
          sub_category:
            selectedSettleable?.sub_category ??
            editingTransaction.origin?.sub_category ??
            "",
          remaining:
            selectedSettleable?.remaining_amount ??
            editingTransaction.origin?.amount ??
            editingTransaction.amount,
        }
      : null;
  // The expense is in the other ledger: the money goes there from an account here.
  const settlesOtherLedger =
    !isEditing &&
    selectedSettleable?.account_type !== undefined &&
    selectedSettleable.account_type !== accountType;

  const ledgerAccounts: Record<AccountType, FinancialAccount[]> = {
    personal: personalAccounts,
    shared: sharedAccounts,
  };
  const unifiedTransferAccounts = useMemo(() => {
    const primaryList =
      accountType === "personal" ? personalAccounts : sharedAccounts;
    const secondaryList =
      accountType === "personal" ? sharedAccounts : personalAccounts;
    const seen = new Set<string>();
    const merged: FinancialAccount[] = [];
    for (const acc of [...primaryList, ...secondaryList]) {
      if (!seen.has(acc.id)) {
        seen.add(acc.id);
        merged.push(acc);
      }
    }
    return merged;
  }, [accountType, personalAccounts, sharedAccounts]);

  const transferFromAccounts = isUnifiedAccountTransfer
    ? unifiedTransferAccounts
    : ledgerPair
      ? ledgerAccounts[ledgerPair[0]]
      : accounts;
  const transferToAccounts = isUnifiedAccountTransfer
    ? unifiedTransferAccounts
    : ledgerPair
      ? ledgerAccounts[ledgerPair[1]]
      : accounts;

  const effectiveFromId = fromIsPrimary ? accountId : counterAccountId;
  const effectiveToId = fromIsPrimary ? counterAccountId : accountId;
  const transferCurrency = editingTransaction?.currency ?? currency;

  const fromAccountFilter = (acc: FinancialAccount) =>
    !acc.is_liability && acc.currency === transferCurrency;
  const toAccountFilter = (acc: FinancialAccount) => {
    if (isCardRepayment) {
      return acc.is_liability && acc.currency === transferCurrency;
    }
    return !acc.is_liability && acc.currency === transferCurrency;
  };

  const selectedFromAccount =
    transferFromAccounts.find((a) => a.id === effectiveFromId) ?? null;
  const selectedToAccount =
    transferToAccounts.find((a) => a.id === effectiveToId) ?? null;

  useEffect(() => {
    fetchExchangeRate()
      .then(setExchangeRate)
      .catch((err) => console.error("Failed to fetch exchange rate in modal", err));
  }, []);

  useEffect(() => {
    fetchStockHoldings(accountType)
      .then(setOwnedHoldings)
      .catch((err) => console.error("Failed to fetch holdings in modal", err));
  }, [accountType]);

  useEscapeKey(handleClose);

  useEffect(() => {
    let active = true;
    setAccountsLoading(true);
    const filterCurrency =
      ledgerScope === "ALL" || isStockMode ? undefined : (ledgerScope as Currency);
    fetchAccounts({ currency: filterCurrency, accountType })
      .then((list) => {
        if (!active) return;
        setAccounts(list);
      })
      .catch(() => {
        if (active) setAccounts([]);
      })
      .finally(() => {
        if (active) setAccountsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ledgerScope, accountType, isStockMode]);

  useEffect(() => {
    if (!isLedgerTransfer && !isUnifiedAccountTransfer) {
      setSharedAccounts([]);
      setPersonalAccounts([]);
      setDualAccountsLoading(false);
      return;
    }
    let active = true;
    setDualAccountsLoading(true);
    const filterCurrency = transferCurrency;
    Promise.all([
      fetchAccounts({ currency: filterCurrency, accountType: "shared" }),
      fetchAccounts({ currency: filterCurrency, accountType: "personal" }),
    ])
      .then(([shared, personal]) => {
        if (!active) return;
        setSharedAccounts(shared);
        setPersonalAccounts(personal);
      })
      .catch(() => {
        if (!active) return;
        setSharedAccounts([]);
        setPersonalAccounts([]);
      })
      .finally(() => {
        if (active) setDualAccountsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isLedgerTransfer, isUnifiedAccountTransfer, transferCurrency]);

  // Hydrate form when opening an existing transaction for edit.
  // Reset to blank create form when editingTransaction is cleared.
  useEffect(() => {
    if (!editingTransaction) {
      if (hydratedEditId !== null) {
        setType("expense");
        setMoveTab(false);
        setAmount("");
        setCategory("");
        setSubCategory("");
        setSettlesExpenseId("");
        setSettlementSourceChosen(false);
        setMerchant("");
        setNote("");
        setInstitution("");
        setAccountId(ACCOUNT_NONE);
        setCounterAccountId(ACCOUNT_NONE);
        setIsStockTrade(false);
        setTradeType("buy");
        setTicker("");
        setTickerSearch("");
        setShares("");
        setPrice("");
        setFee("");
        setStockName("");
        setTxCurrency(currency);
        setItems([]);
        setShowItems(false);
        setSubtotal("");
        setTaxAmount("");
        setTipPercent("");
        setTipAmount("");
        totalDerivedRef.current = false;
        setError(null);
        setScanNotice(null);
        setHydratedEditId(null);
      }
      return;
    }
    if (hydratedEditId === editingTransaction.id) return;

    const tx = editingTransaction;
    setType(tx.type);
    setMoveTab(
      normalizeTransferCategory(tx.category) === TRANSFER_CATEGORY ||
        isSettlementTransaction(tx)
    );
    setAmount(amountToInput(tx.amount, tx.currency));
    setCategory(normalizeTransferCategory(tx.category));
    setSubCategory(normalizeTransferSubCategory(tx.sub_category || ""));
    setSettlesExpenseId(tx.settles_expense_id || "");
    setSettlementSourceChosen(true);
    setMerchant(realMerchant(tx.merchant));
    setNote(tx.note || "");
    setInstitution(tx.institution || "");
    setAccountId(tx.account_id || ACCOUNT_NONE);
    setCounterAccountId(tx.counter_account_id || ACCOUNT_NONE);
    setIsStockTrade(tx.is_stock_trade || false);
    setTradeType(tx.trade_type || "buy");
    setTicker(tx.ticker || "");
    setTickerSearch(tx.ticker || "");
    setShares(tx.shares ? tx.shares.toString() : "");
    setPrice(tx.price ? tx.price.toString() : "");
    setFee(tx.fee ? tx.fee.toString() : "");
    setTxCurrency(tx.currency);
    setTransactionCurrency(tx.currency);
    setItems(tx.items || []);
    setShowItems((tx.items || []).length > 0);
    setSubtotal(
      tx.subtotal != null && tx.subtotal > 0
        ? amountToInput(tx.subtotal, tx.currency)
        : ""
    );
    setTaxAmount(
      tx.tax_amount != null && tx.tax_amount > 0
        ? amountToInput(tx.tax_amount, tx.currency)
        : ""
    );
    setTipPercent(
      tx.tip_percent != null && tx.tip_percent > 0
        ? String(tx.tip_percent)
        : ""
    );
    setTipAmount(
      tx.tip_amount != null && tx.tip_amount > 0
        ? amountToInput(tx.tip_amount, tx.currency)
        : ""
    );
    setError(null);
    setHydratedEditId(tx.id);
  }, [editingTransaction, hydratedEditId, currency]);

  // Hydrate selected holding when editing an existing stock sell transaction.
  useEffect(() => {
    if (!editingTransaction || !isStockSell || selectedHoldingId) return;
    if (!ownedHoldings.length || !editingTransaction.ticker) return;
    const targetTicker = editingTransaction.ticker.toUpperCase();
    const match = ownedHoldings.find(
      (h) =>
        h.ticker.toUpperCase() === targetTicker &&
        (!editingTransaction.account_id || h.account_id === editingTransaction.account_id)
    );
    if (match) setSelectedHoldingId(match.id);
  }, [editingTransaction, isStockSell, ownedHoldings, selectedHoldingId]);

  const applyParsedTransaction = useCallback(
    (parsed: ParsedTransaction) => {
      const txCurr = parsed.currency || transactionCurrency || currency;
      const totAmount = parsed.amount || 0;
      setAmount(totAmount > 0 ? amountToInput(totAmount, txCurr) : "");
      setMerchant(parsed.merchant || "");
      setNote(parsed.note || "");
      setTxCurrency(txCurr);
      setCategory(parsed.category || "");
      setSubCategory(parsed.sub_category || "");
      setItems(parsed.items || []);
      setShowItems((parsed.items || []).length > 0);

      const parsedSub = parsed.subtotal;
      const parsedTax = parsed.tax_amount;
      const parsedTipAmt = parsed.tip_amount;
      const parsedTipPct = parsed.tip_percent;

      // A cross-checked scan shows only what was read: no tax worked out from a rate.
      const checked = parsed.blank_fields;
      setScanNotice(
        parsed.is_refund
          ? "scanRefund"
          : checked?.some((f) => f !== "date")
            ? "scanBlank"
            : null
      );

      if (checked) {
        setShowBreakdown(true);
        setSubtotal(parsedSub != null && parsedSub > 0 ? amountToInput(parsedSub, txCurr) : "");
        setTaxAmount(parsedTax != null ? amountToInput(parsedTax, txCurr) : "");
        setTipAmount(parsedTipAmt != null && parsedTipAmt > 0 ? amountToInput(parsedTipAmt, txCurr) : "");
        setTipPercent(parsedTipPct != null && parsedTipPct > 0 ? String(parsedTipPct) : "");
      } else if (parsedSub != null && parsedSub > 0) {
        setShowBreakdown(true);
        setSubtotal(amountToInput(parsedSub, txCurr));
        setTaxAmount(
          parsedTax != null && parsedTax >= 0
            ? amountToInput(parsedTax, txCurr)
            : amountToInput(round2(parsedSub * HST_RATE), txCurr)
        );
        setTipAmount(
          parsedTipAmt != null && parsedTipAmt > 0
            ? amountToInput(parsedTipAmt, txCurr)
            : ""
        );
        setTipPercent(
          parsedTipPct != null && parsedTipPct > 0
            ? String(parsedTipPct)
            : ""
        );
      } else if (totAmount > 0 && txCurr !== "KRW") {
        if (parsedTax === 0) {
          setTaxAmount(amountToInput(0, txCurr));
          setSubtotal(amountToInput(totAmount, txCurr));
          setTipAmount("");
          setTipPercent("");
        } else {
          // Auto-calculate Subtotal, Tax (and Tip if tip_percent is provided) from parsed Total Amount
          const tipPctNum = parsedTipPct || 0;
          const tipRate = tipPctNum > 0 ? tipPctNum / 100 : 0;
          const preTip = round2(totAmount / (1 + tipRate));
          const sub = round2(preTip / (1 + HST_RATE));
          const tax = round2(preTip - sub);
          const tip = round2(totAmount - preTip);

          setSubtotal(amountToInput(sub, txCurr));
          setTaxAmount(amountToInput(tax, txCurr));
          setTipAmount(
            parsedTipAmt != null && parsedTipAmt > 0
              ? amountToInput(parsedTipAmt, txCurr)
              : tip > 0
              ? amountToInput(tip, txCurr)
              : ""
          );
          setTipPercent(tipPctNum > 0 ? String(tipPctNum) : "");
        }
      } else {
        setSubtotal("");
        setTaxAmount("");
        setTipAmount("");
        setTipPercent("");
      }

      const scanned = scanDate(parsed.date);
      onDateChange(scanned.date);
      setDateCheck(scanned.adjusted ? (parsed.date ?? "") : null);
    },
    [transactionCurrency, currency, onDateChange, HST_RATE]
  );

  // Load each scan result list once, so a later re-render does not reset the tabs.
  const loadedScanRef = useRef<ParsedTransaction[] | null>(null);
  useEffect(() => {
    if (!parsedTransactions?.length || loadedScanRef.current === parsedTransactions) return;
    loadedScanRef.current = parsedTransactions;
    setDuplicatesDismissed(false);
    setParsedQueue(parsedTransactions);
    setQueueIndex(0);
    setQueueStatus([]);
    applyParsedTransaction(parsedTransactions[0]);
  }, [parsedTransactions, applyParsedTransaction]);

  // Several scanned receipts: each tab is saved or skipped on its own, and the modal stays open
  // until every tab is handled (the parent closes it on onSaved).
  const inQueue = parsedQueue.length > 1 && !editingTransaction;
  const queueSavedCount = queueStatus.filter((s) => s === "saved").length;
  const queueOpenCount = parsedQueue.length - queueStatus.filter(Boolean).length;
  const currentTabSaved = inQueue && queueStatus[queueIndex] === "saved";
  const openDuplicates = inQueue
    ? parsedQueue.flatMap((d, i) => (d.possible_duplicate && !queueStatus[i] ? [i] : []))
    : [];

  function formDraft(base: QueueDraft): QueueDraft {
    return {
      ...base,
      amount: parseAmountInput(amount) || 0,
      merchant,
      currency: txCurrency,
      category,
      sub_category: subCategory,
      items,
      subtotal: parseAmountInput(subtotal) || null,
      tax_amount: taxAmount === "" ? null : parseAmountInput(taxAmount),
      tip_amount: parseAmountInput(tipAmount) || null,
      tip_percent: Number(tipPercent) || null,
      date: dateStr,
      note,
    };
  }

  function goToTab(index: number) {
    if (index === queueIndex) return;
    const queue = parsedQueue.map((d, i) => (i === queueIndex ? formDraft(d) : d));
    setParsedQueue(queue);
    setQueueIndex(index);
    applyParsedTransaction(queue[index]);
    setNote(queue[index].note ?? "");
    setError(null);
  }

  function closeQueue(status: QueueStatus[]) {
    clearScanQueue();
    setScannedFile(null);
    setParsedQueue([]);
    setQueueStatus([]);
    if (status.includes("saved")) onSaved();
    else onClose();
  }

  function finishQueueStep(mark: QueueStatus) {
    const status = [...queueStatus];
    status[queueIndex] = mark;
    setQueueStatus(status);
    const next = nextOpenTab(status, parsedQueue.length, queueIndex);
    if (next < 0) closeQueue(status);
    else goToTab(next);
  }

  function handleClose() {
    if (!inQueue || queueSavedCount === 0) {
      onClose();
      return;
    }
    if (
      queueOpenCount > 0 &&
      !window.confirm(tTx("scanCloseConfirm", { saved: queueSavedCount, left: queueOpenCount }))
    ) {
      return;
    }
    // Saved receipts stay saved; onSaved refreshes the lists.
    onSaved();
  }
  const closeRef = useRef(handleClose);
  useEffect(() => {
    closeRef.current = handleClose;
  });

  async function handleModalScan(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setScanning(true);
    setScanHint(null);
    setError(null);
    try {
      setScanPercent(0);
      const results = await parseReceiptsOrStatements(Array.from(files), {
        flowType: type,
        onProgress: setScanPercent,
      });
      const flat: ParsedTransaction[] = [];
      for (const r of results as Array<ParsedTransaction & { transactions?: ParsedTransaction[] }>) {
        if (Array.isArray((r as { transactions?: ParsedTransaction[] }).transactions)) {
          for (const tx of (r as { transactions: ParsedTransaction[] }).transactions) {
            flat.push({ ...tx, file_name: r.file_name, log_id: r.log_id, items: tx.items || [] });
          }
        } else if (r?.date != null) {
          flat.push(r);
        }
      }
      const parsed = flat[0];
      if (!parsed) {
        setError(tTx("scanEmpty"));
        return;
      }
      setParsedQueue([parsed]);
      setQueueIndex(0);
      applyParsedTransaction(parsed);
      setScanHint(tTx("scanFilled"));
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? translateError(err, tErrors, "aiFailed")
          : err instanceof Error
          ? err.message
          : tTx("scanFailed")
      );
    } finally {
      setScanning(false);
      if (scanInputRef.current) scanInputRef.current.value = "";
    }
  }

  // Defaults load asynchronously; never override an account the user chose
  // (or just created) for the current type / currency.
  const accountContextKey = isStockMode
    ? `stock|${currency}`
    : `${type}|${currency}|${isStock}|${isTransfer}`;
  const manualAccountPickRef = useRef<string | null>(
    stockTrade?.accountId
      ? `stock|${currency}`
      : initialDraft?.accountId && initialDraft.accountId !== ACCOUNT_NONE
        ? `expense|${initialDraft.currency}|false|false`
        : null
  );
  const pickAccount = useCallback(
    (id: string) => {
      manualAccountPickRef.current = accountContextKey;
      setAccountId(id);
    },
    [accountContextKey]
  );

  useEffect(() => {
    if (isEditing || isTransfer || isRefund) return;
    if (manualAccountPickRef.current === accountContextKey) return;
    if (isStock) {
      const investmentAccounts = accounts.filter(stockAccountFilter);
      const preferred =
        resolveDefaultAccountId(
          accountDefaults,
          currency,
          "stock",
          investmentAccounts
        ) || investmentAccounts[0]?.id || "";
      const selected = investmentAccounts.find((a) => a.id === preferred);
      setAccountId(preferred || ACCOUNT_NONE);
      if (selected) {
        setInstitution(selected.institution || selected.name);
        setTransactionCurrency(selected.currency);
      }
    } else {
      setAccountId(
        resolveDefaultAccountId(
          accountDefaults,
          currency,
          type === "income" ? "income" : "expense",
          accounts
        )
      );
    }
  }, [
    type,
    accounts,
    accountDefaults,
    isTransfer,
    isEditing,
    isRefund,
    isStock,
    currency,
    accountContextKey,
    stockAccountFilter,
  ]);

  // Keep institution and settlement currency aligned with a preselected brokerage account.
  useEffect(() => {
    if (!isStockMode || !accountId || accountId === ACCOUNT_NONE) return;
    const selected = accounts.find((a) => a.id === accountId);
    if (!selected) return;
    if (!institution) {
      setInstitution(selected.institution || selected.name);
    }
    if (!isEditing) {
      setTransactionCurrency(selected.currency);
    }
  }, [isStockMode, accountId, accounts, institution, isEditing]);

  useEffect(() => {
    // Never wipe transfer accounts while editing — keep the saved from/to cards.
    if (isEditing) return;
    if (!isTransfer) {
      setCounterAccountId(ACCOUNT_NONE);
      return;
    }
    setAccountId((prev) => {
      const stillValid = transferFromAccounts.some(
        (a) => a.id === prev && !a.is_liability
      );
      if (stillValid) return prev;
      const preferred = resolveDefaultAccountId(
        accountDefaults,
        currency,
        "transfer",
        accounts
      );
      return preferred || ACCOUNT_NONE;
    });
    setCounterAccountId((prev) => {
      if (!prev) return ACCOUNT_NONE;
      const stillValid = transferToAccounts.some((a) =>
        isCardRepayment
          ? a.is_liability && a.id === prev
          : !a.is_liability && a.id === prev
      );
      return stillValid ? prev : ACCOUNT_NONE;
    });
  }, [
    isTransfer,
    isCardRepayment,
    accounts,
    transferFromAccounts,
    transferToAccounts,
    accountDefaults,
    currency,
    isEditing,
  ]);

  useEffect(() => {
    if (!isTransfer || isEditing) return;
    setCounterAccountId(ACCOUNT_NONE);
  }, [subCategory, isTransfer, isEditing]);

  // Re-apply saved transfer accounts once the account list finishes loading.
  useEffect(() => {
    if (!editingTransaction || accountsLoading || dualAccountsLoading) return;
    const cat = normalizeTransferCategory(editingTransaction.category);
    if (cat !== TRANSFER_CATEGORY && editingTransaction.kind !== "transfer") {
      return;
    }
    setAccountId(editingTransaction.account_id || ACCOUNT_NONE);
    setCounterAccountId(editingTransaction.counter_account_id || ACCOUNT_NONE);
  }, [
    editingTransaction,
    accountsLoading,
    dualAccountsLoading,
    accounts,
    sharedAccounts,
    personalAccounts,
  ]);

  useEffect(() => {
    if (!category || !subCategory || isTransfer || isSettlement || isRefund) {
      setMerchantHints([]);
      return;
    }
    let active = true;
    fetchMerchantSuggestions(category, currency, subCategory, accountType).then((list) => {
      if (active) setMerchantHints(list);
    });
    return () => {
      active = false;
    };
  }, [category, subCategory, currency, accountType, isTransfer, isSettlement, isRefund]);

  useEffect(() => {
    if (!isInvestment) {
      setInstitutionOptions([]);
      return;
    }
    let active = true;
    fetchInstitutionSuggestions(currency, subCategory || undefined).then(
      (list) => {
        if (active) setInstitutionOptions(list);
      }
    );
    return () => {
      active = false;
    };
  }, [isInvestment, subCategory, currency]);

  useEffect(() => {
    if (!isSettlement && !isRefund) {
      setSettleableExpenses([]);
      // Not on the first render of "Settle this" / "Refund", which seeds the picked expense in an effect.
      if (!isEditing && !settleExpense && !refundExpense) setSettlesExpenseId("");
      return;
    }
    if (isRefund && !isEditing) {
      return;
    }
    let active = true;
    // A new settlement may pick an expense from either ledger; an existing one (or refund) keeps its own.
    const ledgers: AccountType[] =
      isEditing || isRefund || !hasPartner ? [accountType] : [accountType, otherLedger];
    Promise.all(
      ledgers.map((ledger) =>
        fetchSettleableExpenses(currency, editingTransaction?.id, ledger).then(
          (list) => list.map((exp) => ({ ...exp, account_type: ledger }))
        )
      )
    ).then((lists) => {
      if (active) setSettleableExpenses(lists.flat());
    });
    return () => {
      active = false;
    };
  }, [
    isSettlement,
    isRefund,
    currency,
    accountType,
    otherLedger,
    hasPartner,
    isEditing,
    editingTransaction?.id,
    settleExpense,
    refundExpense,
  ]);

  useEffect(() => {
    if (!isSettlement || isEditing || !hasPartner) {
      setPayAccounts([]);
      setPayFromId("");
      return;
    }
    let active = true;
    fetchAccounts({ currency, accountType: otherLedger })
      .then((list) => {
        if (active) {
          setPayAccounts(
            list.filter((a) => a.is_active && !a.is_liability && a.kind !== "investment")
          );
        }
      })
      .catch(() => {
        if (active) setPayAccounts([]);
      });
    return () => {
      active = false;
    };
  }, [isSettlement, isEditing, hasPartner, currency, otherLedger]);

  // Show cents once the user leaves a field ("1" becomes "1.00"); KRW stays whole and empty stays empty.
  function formatOnBlur(value: string, set: (v: string) => void) {
    if (transactionCurrency === "KRW" || !/\d/.test(value)) return;
    set(amountToInput(parseAmountInput(value), transactionCurrency));
  }

  function handleTaxToggle(checked: boolean) {
    setIsTaxChecked(checked);
    if (!checked) {
      setTaxAmount(amountToInput(0, transactionCurrency));
      const tot = parseAmountInput(amount);
      if (tot > 0) {
        const preTip = Math.max(0, round2(tot - parseAmountInput(tipAmount)));
        setSubtotal(amountToInput(preTip, transactionCurrency));
      }
    } else if (parseAmountInput(amount) > 0) {
      handleTotalChange(amount, true);
    } else if (parseAmountInput(subtotal) > 0) {
      handleSubtotalChange(subtotal, true);
    }
  }

  function handleStockSideChange(side: "buy" | "sell") {
    setMoveTab(false);
    setIsStockTrade(true);
    setTradeType(side);
    setError(null);
    if (side === "sell") {
      setType("income");
      setCategory(STOCK_SELL_CATEGORY);
      setSubCategory(STOCK_SELL_SUB);
    } else {
      setType("expense");
      setCategory(EXPENSE_CATEGORY_INVESTMENT);
      setSubCategory(STOCK_BUY_SUB);
      setSelectedHoldingId("");
    }
  }

  function handleTypeChange(next: TransactionType, move = false) {
    setMoveTab(move);
    setSettlesExpenseId("");
    setSettlementSourceChosen(false);
    setMerchant("");
    setInstitution("");
    setError(null);
    if (move) {
      const remembered = readLastMoveKind();
      if (remembered === MOVE_KIND_SETTLEMENT) {
        setType("income");
        setCategory(INCOME_CATEGORY_SETTLEMENT);
        setSubCategory(SUB_CATEGORY_SETTLEMENT);
      } else {
        setType("expense");
        setCategory(TRANSFER_CATEGORY);
        setSubCategory(
          remembered === MOVE_KIND_ACCOUNT ? TRANSFER_SUB_ACCOUNT_TRANSFER : remembered
        );
      }
      if (!isEditing) setCounterAccountId(ACCOUNT_NONE);
      return;
    }
    setType(next);
    setCategory("");
    setSubCategory("");
  }

  // Apply a tour's requested entry type or Settle/Move kind on open or while open.
  const applyTourEntryType = useEffectEvent((entryType: TourEntryType) => {
    if (isEditing || isRefund || isStockMode) return;
    if (entryType === "move") handleTypeChange("expense", true);
    else handleTypeChange(entryType, false);
  });

  const applyTourMoveKind = useEffectEvent((kind: TourMoveKind) => {
    if (isEditing || isRefund || isStockMode) return;
    setMoveTab(true);
    setSettlesExpenseId("");
    setSettlementSourceChosen(false);
    setMerchantHints([]);
    setInstitution("");
    if (kind === "settlement") {
      setType("income");
      setCategory(INCOME_CATEGORY_SETTLEMENT);
      setSubCategory(SUB_CATEGORY_SETTLEMENT);
    } else {
      setType("expense");
      setCategory(TRANSFER_CATEGORY);
      setSubCategory(
        kind === "card"
          ? TRANSFER_SUB_CARD_REPAYMENT
          : TRANSFER_SUB_ACCOUNT_TRANSFER
      );
    }
    if (!isEditing) setCounterAccountId(ACCOUNT_NONE);
    setError(null);
  });

  useEffect(() => {
    let frame = 0;
    if (initialEntryType || initialMoveKind) {
      frame = window.requestAnimationFrame(() => {
        if (initialMoveKind) applyTourMoveKind(initialMoveKind);
        else if (initialEntryType) applyTourEntryType(initialEntryType);
      });
    }
    const offEntry = onEntryTypeSignal((entryType) =>
      applyTourEntryType(entryType)
    );
    const offMove = onMoveKindSignal((kind) => applyTourMoveKind(kind));
    return () => {
      window.cancelAnimationFrame(frame);
      offEntry();
      offMove();
    };
  }, [initialEntryType, initialMoveKind]);

  function handleSwitchToRecurring() {
    const numericAmount = parseAmountInput(amount);
    const draftName = merchant.trim() || note.trim();
    const subDraft: SubscriptionDraft = {
      name: draftName,
      amount: Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 0,
      currency: currentCurrency,
      accountType,
      accountId: accountId && accountId !== ACCOUNT_NONE ? accountId : null,
      category,
      subCategory,
      date: dateStr,
      subType: isSubscriptionEntry(category, subCategory) ? "subscription" : "fixed",
      alreadyLogged: false,
    };
    const returnDraft: ExpenseReturnDraft = {
      amount,
      merchant,
      note,
      category,
      subCategory,
      accountId,
      currency: currentCurrency,
      accountType,
      date: dateStr,
      subtotal,
      taxAmount,
      tipPercent,
      tipAmount,
      items,
      isTaxChecked,
    };
    onSwitchToRecurring?.(subDraft, returnDraft);
  }

  function handleSettleableChange(id: string) {
    const picked = settleableExpenses.find((e) => e.id === id);
    if (picked?.account_type !== selectedSettleable?.account_type) setPayFromId("");
    setSettlesExpenseId(id);
    if (id) {
      requestAnimationFrame(() => {
        amountInputRef.current?.focus();
      });
    }
  }

  function handleSettlementSourcePick(nextId: string) {
    setSettlementSourceChosen(true);
    setPayFromId(nextId);
    if (!settlesExpenseId) {
      settlementExpenseRef.current?.open();
    }
  }

  function handleMoveKindChange(next: string) {
    if (next === moveKind) return;
    saveLastMoveKind(next);
    setSettlesExpenseId("");
    setSettlementSourceChosen(false);
    setMerchantHints([]);
    setInstitution("");
    if (next === MOVE_KIND_SETTLEMENT) {
      setType("income");
      setCategory(INCOME_CATEGORY_SETTLEMENT);
      setSubCategory(SUB_CATEGORY_SETTLEMENT);
    } else {
      setType("expense");
      setCategory(TRANSFER_CATEGORY);
      setSubCategory(next === MOVE_KIND_ACCOUNT ? TRANSFER_SUB_ACCOUNT_TRANSFER : next);
    }
    // Keep saved transfer accounts when editing; only clear on create.
    if (!isEditing) setCounterAccountId(ACCOUNT_NONE);
    setError(null);
  }

  function handleCategoryChange(next: string) {
    setCategory(next);
    setSubCategory("");
    setSettlesExpenseId("");
    setMerchantHints([]);
    setInstitution("");
    // Keep saved transfer accounts when editing; only clear on create.
    if (!isEditing) setCounterAccountId(ACCOUNT_NONE);
    setError(null);
  }

  function handleSubCategoryChange(next: string) {
    setSubCategory(next);
    setSettlesExpenseId("");
    if (category === TRANSFER_CATEGORY && !isEditing) {
      setCounterAccountId(ACCOUNT_NONE);
    }
    setError(null);
  }

  async function handleAddMerchant(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!allMerchants.includes(trimmed)) {
      setAllMerchants((prev) => [trimmed, ...prev]);
    }
    await handleMerchantChange(trimmed);
  }

  async function handleAddCategory(name: string) {
    const updated = await addCustomCategory(type, name);
    onPresetsChange(updated);
  }

  async function handleAddSubCategory(name: string) {
    const updated = await addCustomSubCategory(type, category, name);
    onPresetsChange(updated);
  }

  async function handleAddInstitution(name: string) {
    const saved = await addInstitution(name);
    const fromApi = await fetchInstitutionSuggestions(
      currency,
      subCategory || undefined
    );
    const merged = [...new Set([...saved, ...fromApi])];
    setInstitutionOptions(merged);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (editingTransaction?.id === TOUR_SAMPLE_EXPENSE_ID) return;
    if (currentTabSaved) return;
    if (dateCheck !== null) {
      setError(tTx("dateCheckRequired"));
      return;
    }

    const numericAmount = parseAmountInput(amount);
    if (!numericAmount || numericAmount <= 0) {
      setError(tErrors("invalidAmount"));
      return;
    }
    if (!category) {
      setError(tErrors("categoryRequired"));
      return;
    }
    if (!subCategory) {
      setError(tErrors("subCategoryRequired"));
      return;
    }
    if (isStock) {
      if (!(ticker.trim() || tickerSearch.trim())) {
        setError(tErrors("stockTickerRequired"));
        return;
      }
      const numShares = parseFloat(shares);
      if (isNaN(numShares) || numShares <= 0) {
        setError(tErrors("stockSharesInvalid"));
        return;
      }
      const numPrice = parseFloat(price);
      if (isNaN(numPrice) || numPrice <= 0) {
        setError(tErrors("stockPriceInvalid"));
        return;
      }
    }
    if (isInvestment && !institution.trim()) {
      setError(tErrors("institutionRequired"));
      return;
    }
    if ((isSettlement || isRefund) && !settlesExpenseId) {
      setError(tErrors("settlementExpenseRequired"));
      return;
    }
    if (isTransfer) {
      if (!accountId) {
        setError(tErrors("fromAccountRequired"));
        return;
      }
      if (!counterAccountId) {
        setError(tErrors("toAccountRequired"));
        return;
      }
      if (accountId === counterAccountId) {
        setError(tErrors("accountsMustDiffer"));
        return;
      }
    }
    if (
      isSettlement &&
      selectedSettleable &&
      numericAmount > selectedSettleable.remaining_amount + 0.001
    ) {
      setError(
        tErrors("settlementExceedsRemaining", {
          amount: formatAmount(selectedSettleable.remaining_amount, currency),
        })
      );
      return;
    }
    if (
      isRefund &&
      refundTarget &&
      numericAmount > refundTarget.remaining + 0.001
    ) {
      setError(
        tErrors("refundExceedsRemaining", {
          amount: formatAmount(refundTarget.remaining, currentCurrency),
        })
      );
      return;
    }

    if (isSettlement && settlesOtherLedger) {
      if (!accountId) {
        setError(tErrors("fromAccountRequired"));
        return;
      }
      if (!payFromId) {
        setError(tErrors("toAccountRequired"));
        return;
      }
    } else if (isSettlement && payFromId && !accountId) {
      setError(tErrors("settlementReceiveAccountRequired"));
      return;
    }

    const transferFallbackMerchant = translateCategory(
      TRANSFER_CATEGORY,
      tCategories
    );
    const transferMerchant =
      selectedFromAccount && selectedToAccount
        ? `${accountLabel(selectedFromAccount)} → ${accountLabel(selectedToAccount)}`
        : transferFallbackMerchant;

    let resolvedAccountType: AccountType = accountType;
    let resolvedSubCategory = normalizeTransferSubCategory(subCategory);
    let resolvedKind: "normal" | "transfer" =
      isTransfer && !isLedgerTransfer ? "transfer" : "normal";

    if (isUnifiedAccountTransfer && selectedFromAccount && selectedToAccount) {
      const fromLedger = selectedFromAccount.account_type;
      const toLedger = selectedToAccount.account_type;
      resolvedAccountType = fromLedger;
      if (fromLedger === toLedger) {
        resolvedSubCategory = TRANSFER_SUB_ACCOUNT_TRANSFER;
        resolvedKind = "transfer";
      } else if (fromLedger === "personal" && toLedger === "shared") {
        resolvedSubCategory = TRANSFER_SUB_SHARED_FUNDING;
        resolvedKind = "normal";
      } else {
        resolvedSubCategory = TRANSFER_SUB_SHARED_WITHDRAWAL;
        resolvedKind = "normal";
      }
    }

    let finalInstitution = institution.trim();
    if ((isInvestment || isStock) && !finalInstitution && accountId) {
      const selected = accounts.find((a) => a.id === accountId);
      if (selected) {
        finalInstitution = (selected.institution || selected.name).trim();
      }
    }

    const finalTicker = isStock ? (ticker.trim() || tickerSearch.trim()) : "";
    if (isStock && !finalTicker) {
      setError(tErrors("stockSymbolRequired"));
      return;
    }

    let finalMerchant = merchant.trim();
    if (isStock && !finalMerchant && finalTicker) {
      finalMerchant = `${stockName || finalTicker} (${finalTicker.toUpperCase()})`;
    }

    const payload: NewTransaction = {
      date: `${dateStr}T00:00:00`,
      amount: numericAmount,
      currency: currentCurrency,
      type,
      account_type: resolvedAccountType,
      category,
      sub_category: resolvedSubCategory,
      merchant: isTransfer
        ? transferMerchant
        : isRefund
          ? finalMerchant || realMerchant(refundTarget?.merchant ?? "")
          : finalMerchant,
      institution: (isInvestment || isStock) ? finalInstitution : null,
      settles_expense_id: isSettlement || isRefund ? settlesExpenseId : null,
      account_id: accountId || null,
      counter_account_id: isTransfer ? counterAccountId || null : null,
      kind: resolvedKind,
      is_stock_trade: isStock,
      trade_type: isStock ? (isStockBuy ? "buy" : "sell") : undefined,
      ticker: isStock ? finalTicker.toUpperCase() : undefined,
      shares: isStock ? parseFloat(shares) : undefined,
      price: isStock ? parseFloat(price) : undefined,
      items: !moveTab && !isRefund && items && items.length > 0
        ? items.map((it) => ({
            ...it,
            quantity: typeof it.quantity === "number" ? it.quantity : parseFloat(String(it.quantity)) || 1,
            unit_price: typeof it.unit_price === "number" ? it.unit_price : parseFloat(String(it.unit_price)) || 0,
            total_price: typeof it.total_price === "number" ? it.total_price : parseFloat(String(it.total_price)) || 0,
          }))
        : undefined,
      subtotal: showTax && subtotal ? parseAmountInput(subtotal) || null : null,
      tax_amount: showTax && taxAmount ? parseAmountInput(taxAmount) || null : null,
      tip_percent: showTip && tipPercent
        ? parseFloat(tipPercent) || null
        : null,
      tip_amount: showTip && tipAmount
        ? parseAmountInput(tipAmount)
        : null,
      note: note.trim() || undefined,
    };

    setSubmitting(true);
    try {
      if (editingTransaction) {
        await updateTransaction(editingTransaction.id, payload);
      } else if (isSettlement && payFromId) {
        await createCrossSettlement({
          expense_id: settlesExpenseId,
          amount: numericAmount,
          date: payload.date,
          // In the other ledger's expense case the account here pays and the other one receives.
          receive_account_id: settlesOtherLedger ? payFromId : accountId,
          pay_account_id: settlesOtherLedger ? accountId : payFromId,
          note: payload.note ?? undefined,
        });
      } else {
        const saved = await createTransaction(payload);
        const scanLogId = parsedQueue[queueIndex]?.log_id;
        // Marks the scan as saved in scan history; the transaction is already saved if this fails.
        if (scanLogId) linkOCRLogTransaction(scanLogId, saved.id).catch(() => {});
        if (
          type === "expense" &&
          !isStock &&
          isSubscriptionEntry(category, subCategory) &&
          (finalMerchant || note.trim())
        ) {
          onSubscriptionEntry?.({
            name: finalMerchant || note.trim(),
            amount: numericAmount,
            currency: currentCurrency,
            accountType,
            accountId: accountId || null,
            category,
            subCategory,
            date: dateStr,
            subType: "subscription",
            alreadyLogged: true,
          });
        }
      }

      const savedDate = parseDate(dateStr);
      // defaultDate is the picked date itself, so compare with the current month instead.
      const now = new Date();
      let otherMonth = false;
      if (
        savedDate.getMonth() !== now.getMonth() ||
        savedDate.getFullYear() !== now.getFullYear()
      ) {
        otherMonth = true;
      }
      showToast({
        kind: "success",
        title: tTx(editingTransaction ? "toastUpdated" : "toastSaved"),
        lines: [
          [dateStr, formatAmount(numericAmount, currentCurrency), payload.merchant]
            .filter(Boolean)
            .join(" · "),
          ...(otherMonth ? [tTx("savedOtherMonth")] : []),
        ],
      });

      if (inQueue) {
        // Stay open for the next receipt; the parent closes the modal on onSaved.
        finishQueueStep("saved");
      } else {
        clearScanQueue();
        setScannedFile(null);
        setParsedQueue([]);
        onSaved();
      }
    } catch (err) {
      const message = translateError(
        err,
        tErrors,
        editingTransaction ? "updateTransaction" : "saveTransaction"
      );
      setError(message);
      showToast({
        kind: "error",
        title: tTx("toastFailed"),
        lines: [message],
        action: {
          label: tTx("toastRetry"),
          onClick: () => formRef.current?.requestSubmit(),
        },
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editingTransaction || editingTransaction.id === TOUR_SAMPLE_EXPENSE_ID) return;
    const ok = window.confirm(tTx("deleteConfirm"));
    if (!ok) return;

    setDeleting(true);
    setError(null);
    try {
      await deleteTransaction(editingTransaction.id);
      showToast({ kind: "success", title: tTx("toastDeleted") });
      onSaved();
    } catch (err) {
      const message = translateError(err, tErrors, "deleteTransaction");
      setError(message);
      showToast({ kind: "error", title: tTx("toastDeleteFailed"), lines: [message] });
    } finally {
      setDeleting(false);
    }
  }

  const segmentBase =
    "flex-1 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors";

  // A pair settlement moves money between asset accounts; an outside refund may also land on a card.
  const settlementEligibleAccounts = (assetsOnly: boolean) =>
    accounts.filter(
      (a) =>
        a.is_active &&
        a.currency === currency &&
        (!assetsOnly || (!a.is_liability && a.kind !== "investment"))
    );
  const settlementAccountOptions = (assetsOnly: boolean) =>
    settlementEligibleAccounts(assetsOnly).map((a) => ({
      value: a.id,
      label: accountLabel(a),
    }));

  const settlementField = isSettlement && (
    <div>
      <div data-tour="settle-expense">
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {tTx("settlementExpense")}
        </label>
        <SettlementExpenseSelect
          ref={settlementExpenseRef}
          options={settleableExpenses}
          value={settlesExpenseId}
          onChange={handleSettleableChange}
          currency={currency}
          ledgers={isEditing || !hasPartner ? undefined : [accountType, otherLedger]}
          defaultLedger={accountType}
        />
        {selectedSettleable && (
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
            {tTx("settlementAfter", {
              merchant: merchantLabel(
                selectedSettleable,
                tCategories,
                tSubCategories,
                tCommon("unspecified")
              ),
            })}{" "}
            <span className="font-semibold text-red-500">
              {formatAmount(
                Math.max(
                  selectedSettleable.remaining_amount - (parseAmountInput(amount) || 0),
                  0
                ),
                currency
              )}
            </span>
          </p>
        )}
      </div>
      <div data-tour="settle-accounts">
      {settlesOtherLedger ? (
        <>
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {tTx("settlementPaidFrom")}
            </label>
            {useAccountButtons ? (
              <AccountButtonPicker
                accounts={settlementEligibleAccounts(true)}
                value={accountId}
                onChange={pickAccount}
                disabled={accountsLoading}
                allowNone={false}
                ariaLabel={tTx("settlementPaidFrom")}
              />
            ) : (
              <Dropdown
                value={accountId}
                onChange={pickAccount}
                ariaLabel={tTx("settlementPaidFrom")}
                placeholder={tTx("selectFromAccount")}
                options={settlementAccountOptions(true)}
              />
            )}
          </div>
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {tTx("settlementReceiveIn", { ledger: tAccountType(otherLedger) })}
            </label>
            {useAccountButtons ? (
              <AccountButtonPicker
                accounts={payAccounts}
                value={payFromId}
                onChange={setPayFromId}
                disabled={accountsLoading}
                allowNone={false}
                ariaLabel={tTx("settlementReceiveIn", { ledger: tAccountType(otherLedger) })}
              />
            ) : (
              <Dropdown
                value={payFromId}
                onChange={setPayFromId}
                ariaLabel={tTx("settlementReceiveIn", { ledger: tAccountType(otherLedger) })}
                placeholder={tTx("settlementSelectReceiveAccount")}
                options={payAccounts.map((a) => ({ value: a.id, label: accountLabel(a) }))}
              />
            )}
            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
              {tTx("settlementOtherLedgerHint", { ledger: tAccountType(otherLedger) })}
            </p>
          </div>
        </>
      ) : (
        <>
          {!isEditing && hasPartner && payAccounts.length > 0 && (
            <div className="mt-3">
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {tTx("settlementPaidFrom")}
              </label>
              {useAccountButtons ? (
                <AccountButtonPicker
                  accounts={payAccounts}
                  value={settlementSourceChosen ? payFromId : "__unselected__"}
                  onChange={handleSettlementSourcePick}
                  disabled={accountsLoading}
                  allowNone={true}
                  noneLabel={tTx("settlementPaidExternalShort")}
                  showLedgerBadge={true}
                  ariaLabel={tTx("settlementPaidFrom")}
                />
              ) : (
                <Dropdown
                  value={payFromId}
                  onChange={handleSettlementSourcePick}
                  ariaLabel={tTx("settlementPaidFrom")}
                  options={[
                    { value: "", label: tTx("settlementPaidExternal") },
                    ...payAccounts.map((a) => ({
                      value: a.id,
                      label: `${tTx(
                        otherLedger === "personal"
                          ? "settlementPaidFromPersonal"
                          : "settlementPaidFromShared"
                      )} · ${accountLabel(a)}`,
                    })),
                  ]}
                />
              )}
              {payFromId && (
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                  {tTx("settlementPaidHint", { ledger: tAccountType(otherLedger) })}
                </p>
              )}
            </div>
          )}
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
              {tTx("settlementReceiveAccount")}
            </label>
            {useAccountButtons ? (
              <AccountButtonPicker
                accounts={settlementEligibleAccounts(Boolean(payFromId))}
                value={accountId}
                onChange={pickAccount}
                disabled={accountsLoading}
                allowNone={false}
                ariaLabel={tTx("settlementReceiveAccount")}
              />
            ) : (
              <Dropdown
                value={accountId}
                onChange={pickAccount}
                ariaLabel={tTx("settlementReceiveAccount")}
                placeholder={tTx("settlementSelectReceiveAccount")}
                options={settlementAccountOptions(Boolean(payFromId))}
              />
            )}
          </div>
        </>
      )}
      </div>
    </div>
  );

  const merchantField = isSettlement ? (
    <div data-tour="settle-counterparty">
      <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
        {tTx("settlementCounterparty")}
      </label>
      <input
        value={merchant}
        onChange={(e) => setMerchant(e.target.value)}
        placeholder={tTx("settlementCounterpartyPlaceholder")}
        className="input-field"
      />
    </div>
  ) : (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
        {tTx("note")}
      </label>
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={tTx("notePlaceholder")}
        className="input-field text-base sm:text-sm"
      />
    </div>
  );

  const institutionField = isInvestment && (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
        {tTx("institution")}
      </label>
      <InstitutionSelect
        options={institutionOptions}
        value={institution}
        onChange={setInstitution}
        onAdd={handleAddInstitution}
        disabled={!subCategory}
      />
    </div>
  );

  const showTransferLedgerBadge = isUnifiedAccountTransfer || editingLedgerTransfer;
  const transferAccountsBusy = accountsLoading || dualAccountsLoading || !subCategory;

  const handleTransferFromChange = (nextId: string) => {
    if (fromIsPrimary) {
      pickAccount(nextId);
      if (!isCardRepayment && nextId && nextId === counterAccountId) {
        setCounterAccountId(ACCOUNT_NONE);
      }
    } else {
      setCounterAccountId(nextId);
      if (!isCardRepayment && nextId && nextId === accountId) {
        pickAccount(ACCOUNT_NONE);
      }
    }
  };

  const transferFromLabel =
    !isUnifiedAccountTransfer && ledgerPair
      ? tTx(ledgerPair[0] === "personal" ? "transferFromPersonal" : "transferFromShared")
      : tTx("fromAccount");

  const transferToLabel = isCardRepayment
    ? tTx("repayCard")
    : !isUnifiedAccountTransfer && ledgerPair
      ? tTx(ledgerPair[1] === "personal" ? "transferToPersonal" : "transferToShared")
      : tTx("toAccount");

  const transferFields = isTransfer && (
    <div data-tour="move-accounts" className="space-y-3">
      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {transferFromLabel}
        </label>
        {useAccountButtons ? (
          <AccountButtonPicker
            accounts={transferFromAccounts}
            value={effectiveFromId}
            onChange={handleTransferFromChange}
            onRegister={() => {
              setAccountRegisterTarget(fromIsPrimary ? "primary" : "counter");
              setShowAccountRegister(true);
            }}
            disabled={transferAccountsBusy}
            allowNone={false}
            filterAccounts={fromAccountFilter}
            showLedgerBadge={showTransferLedgerBadge}
            ariaLabel={transferFromLabel}
          />
        ) : (
          <AccountSelect
            accounts={transferFromAccounts}
            value={effectiveFromId}
            onChange={handleTransferFromChange}
            onRegister={() => {
              setAccountRegisterTarget(fromIsPrimary ? "primary" : "counter");
              setShowAccountRegister(true);
            }}
            disabled={transferAccountsBusy}
            allowNone={false}
            placeholder={tTx("selectFromAccount")}
            variant="field"
            filterAccounts={fromAccountFilter}
            showLedgerBadge={showTransferLedgerBadge}
          />
        )}
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {transferToLabel}
        </label>
        {useAccountButtons ? (
          <AccountButtonPicker
            accounts={transferToAccounts}
            value={effectiveToId}
            onChange={fromIsPrimary ? setCounterAccountId : pickAccount}
            onRegister={() => {
              setAccountRegisterTarget(fromIsPrimary ? "counter" : "primary");
              setShowAccountRegister(true);
            }}
            disabled={transferAccountsBusy}
            allowNone={false}
            filterAccounts={toAccountFilter}
            disabledIds={
              !isCardRepayment && effectiveFromId ? [effectiveFromId] : undefined
            }
            showLedgerBadge={showTransferLedgerBadge}
            ariaLabel={transferToLabel}
          />
        ) : (
          <AccountSelect
            accounts={transferToAccounts}
            value={effectiveToId}
            onChange={fromIsPrimary ? setCounterAccountId : pickAccount}
            onRegister={() => {
              setAccountRegisterTarget(fromIsPrimary ? "counter" : "primary");
              setShowAccountRegister(true);
            }}
            disabled={transferAccountsBusy}
            allowNone={false}
            placeholder={
              isCardRepayment
                ? tTx("selectCard")
                : tTx("selectToAccount")
            }
            variant="field"
            filterAccounts={toAccountFilter}
            disabledIds={
              !isCardRepayment && effectiveFromId ? [effectiveFromId] : undefined
            }
            showLedgerBadge={showTransferLedgerBadge}
          />
        )}
      </div>
      {isAccountMove &&
      showTransferLedgerBadge &&
      selectedFromAccount &&
      selectedToAccount ? (
        <div
          className={cn(
            "rounded-control px-3 py-2 text-xs font-medium",
            selectedFromAccount.account_type !== selectedToAccount.account_type
              ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-200"
              : "bg-gray-50 text-gray-600 dark:bg-gray-800/80 dark:text-gray-300"
          )}
        >
          {selectedFromAccount.account_type !== selectedToAccount.account_type
            ? tTx("transferSummaryCrossLedger", {
                from: tAccount(
                  selectedFromAccount.account_type === "personal"
                    ? "ledgerPersonal"
                    : "ledgerShared"
                ),
                to: tAccount(
                  selectedToAccount.account_type === "personal"
                    ? "ledgerPersonal"
                    : "ledgerShared"
                ),
              })
            : tTx("transferSummarySameLedger", {
                from: tAccount(
                  selectedFromAccount.account_type === "personal"
                    ? "ledgerPersonal"
                    : "ledgerShared"
                ),
                to: tAccount(
                  selectedToAccount.account_type === "personal"
                    ? "ledgerPersonal"
                    : "ledgerShared"
                ),
              })}
        </div>
      ) : (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {ledgerPair
            ? tTx(
                ledgerPair[0] === "personal"
                  ? "transferNoteSharedFunding"
                  : "transferNoteSharedWithdrawal"
              )
            : tTx("transferNote")}
        </p>
      )}
    </div>
  );

  const stockHoldingOptions = useMemo(
    () =>
      visibleHoldings.map((h) => {
        const acc = accounts.find((a) => a.id === h.account_id);
        const accName = acc ? (acc.nickname || acc.name) : tTx("unknownAccount");
        return {
          value: h.id,
          label: tTx("stockHoldingOption", {
            account: accName,
            name: h.name,
            ticker: h.ticker,
            shares: h.shares,
          }),
        };
      }),
    [visibleHoldings, accounts, tTx]
  );

  const stockCurrencyOptions = useMemo(
    () => [
      { value: "CAD", label: "CAD" },
      { value: "USD", label: "USD" },
      { value: "KRW", label: "KRW" },
    ],
    []
  );

  const stockFields = isStock && (
    <div className="space-y-4">
      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {tTx("stockAccountLabel")}
        </label>
        {useAccountButtons ? (
          <AccountButtonPicker
            accounts={accounts}
            value={accountId}
            onChange={(val) => {
              pickAccount(val);
              const selected = accounts.find((a) => a.id === val);
              if (selected) {
                setInstitution(selected.institution || selected.name);
                setTransactionCurrency(selected.currency);
              }
            }}
            onRegister={() => {
              setAccountRegisterTarget("primary");
              setShowAccountRegister(true);
            }}
            disabled={accountsLoading || !subCategory}
            allowNone={false}
            filterAccounts={stockAccountFilter}
            ariaLabel={tTx("stockAccountLabel")}
          />
        ) : (
          <AccountSelect
            accounts={accounts}
            value={accountId}
            onChange={(val) => {
              pickAccount(val);
              const selected = accounts.find((a) => a.id === val);
              if (selected) {
                setInstitution(selected.institution || selected.name);
                setTransactionCurrency(selected.currency);
              }
            }}
            onRegister={() => {
              setAccountRegisterTarget("primary");
              setShowAccountRegister(true);
            }}
            disabled={accountsLoading || !subCategory}
            allowNone={false}
            placeholder={tTx("stockAccountPlaceholder")}
            variant="field"
            filterAccounts={stockAccountFilter}
          />
        )}
        {accountId && accountId !== ACCOUNT_NONE && (
          <label className="flex items-center gap-1.5 mt-2 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={
                accountDefaults?.slots.some(
                  (s) =>
                    s.currency === currency &&
                    s.role === "brokerage" &&
                    s.status === "set" &&
                    s.account_id === accountId
                ) ?? false
              }
              disabled={!isCountryCurrency(currency)}
              onChange={async (e) => {
                if (!isCountryCurrency(currency)) return;
                try {
                  setAccountDefaults(
                    await setAccountDefault(
                      accountType,
                      currency,
                      "brokerage",
                      e.target.checked ? accountId : null
                    )
                  );
                } catch {
                  setError(tTx("defaultSaveFailed"));
                }
              }}
              className="rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            {countryForCurrency(currency) === "KR"
              ? tTx("setDefaultStockAccountKR")
              : tTx("setDefaultStockAccountCA")}
          </label>
        )}
      </div>

      {isStockSell ? (
        <div className="relative">
          <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
            {tTx("stockSelectHoldingLabel")}
          </label>
          <Dropdown
            value={selectedHoldingId}
            options={stockHoldingOptions}
            onChange={(val) => {
              setSelectedHoldingId(val);
              const h = ownedHoldings.find((x) => x.id === val);
              if (h) {
                setTicker(h.ticker);
                setStockName(h.name);
                setTickerSearch(h.ticker);
                setMerchant(`${h.name} (${h.ticker})`);
                pickAccount(h.account_id);
                const acc = accounts.find((a) => a.id === h.account_id);
                if (acc) {
                  setInstitution(acc.institution || acc.name);
                  setTransactionCurrency(acc.currency);
                }
                setTxCurrency(h.currency as Currency);
              } else {
                setTicker("");
                setStockName("");
                setTickerSearch("");
                setMerchant("");
              }
            }}
            ariaLabel={tTx("stockSelectHoldingLabel")}
            placeholder={
              stockHoldingOptions.length > 0
                ? tTx("stockSelectHoldingPlaceholder")
                : ticker
                  ? ticker
                  : tTx("stockNoHoldings")
            }
            disabled={stockHoldingOptions.length === 0}
          />
          {selectedHoldingId && (() => {
            const h = ownedHoldings.find((x) => x.id === selectedHoldingId);
            if (!h) return null;
            return (
              <div className="mt-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold bg-blue-50 dark:bg-blue-950/30 px-3 py-1.5 rounded-control flex items-center justify-between">
                <span>{tTx("stockHoldingShares", { shares: h.shares })}</span>
                <span>{tTx("stockHoldingAvgPrice", { price: formatAmount(h.avg_price, h.currency as Currency) })}</span>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="relative">
          <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
            {tTx("stockSearchLabel")}
          </label>
          <input
            type="text"
            value={tickerSearch}
            onChange={(e) => {
              setTickerSearch(e.target.value);
              setTicker(e.target.value.trim().toUpperCase());
            }}
            className="w-full rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900 px-3.5 py-2.5 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:border-blue-500 focus:outline-hidden dark:text-white"
            placeholder={tTx("stockSearchPlaceholder")}
            required
          />
          {tickerSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 z-50 mt-1 max-h-48 overflow-y-auto rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900 p-1 shadow-lg">
              {tickerSuggestions.map((s) => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => {
                    setTicker(s.ticker);
                    setStockName(s.name);
                    setTickerSearch(s.ticker);
                    setMerchant(`${s.name} (${s.ticker})`);
                    setTickerSuggestions([]);

                    // Auto-infer currency based on ticker suffix
                    if (s.ticker.endsWith(".KS") || s.ticker.endsWith(".KQ")) {
                      setTxCurrency("KRW");
                    } else if (
                      s.ticker.endsWith(".TO") ||
                      s.ticker.endsWith(".NE") ||
                      s.ticker.endsWith(".V")
                    ) {
                      setTxCurrency("CAD");
                    } else {
                      setTxCurrency("USD");
                    }
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 rounded-control-sm transition-colors flex items-center justify-between"
                >
                  <span className="font-semibold text-gray-800 dark:text-gray-200">{s.ticker}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[200px]">{s.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {tTx("stockCurrencyLabel")}
        </label>
        <div className="flex rounded-control-sm bg-gray-100 dark:bg-gray-800 p-0.5 max-w-48">
          {(["USD", "CAD", "KRW"] as Currency[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setTxCurrency(c)}
              className={`flex-1 rounded-md py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                txCurrency === c
                  ? "bg-white dark:bg-gray-700 shadow-xs text-gray-900 dark:text-white"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
            {tTx("stockSharesLabel")}
          </label>
          <input
            type="number"
            step="any"
            value={shares}
            onChange={(e) => setShares(e.target.value)}
            className="w-full rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900 px-3.5 py-2.5 text-base sm:text-sm focus:border-blue-500 focus:outline-hidden dark:text-white"
            placeholder="0"
            required
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
            {tTx("stockUnitPriceLabel", {
              unit: txCurrency === "KRW" ? tTx("currencyWon") : txCurrency === "CAD" ? "C$" : "$",
            })}
          </label>
          <input
            type="number"
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-900 px-3.5 py-2.5 text-base sm:text-sm focus:border-blue-500 focus:outline-hidden dark:text-white"
            placeholder="0.00"
            required
          />
        </div>
      </div>
    </div>
  );

  const refundEligibleAccounts = accounts.filter(
    (a) => a.is_active && a.currency === currentCurrency
  );

  const refundFields = isRefund && (
    <div className="space-y-3">
      {refundTarget && (
        <div className="rounded-card-sm border border-teal-200/80 dark:border-teal-500/25 bg-teal-50/50 dark:bg-teal-950/25 px-3.5 py-2.5 space-y-1.5 text-xs">
          <p className="font-semibold text-teal-700 dark:text-teal-300">
            {tTx("refundTargetLabel")}
          </p>
          <p className="flex items-baseline justify-between gap-3 text-gray-900 dark:text-white">
            <span className="min-w-0 truncate font-semibold">
              {merchantLabel(
                refundTarget,
                tCategories,
                tSubCategories,
                tCommon("unspecified")
              )}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums font-semibold">
              {formatAmount(refundTarget.amount, refundTarget.currency)}
            </span>
          </p>
          <p className="text-gray-500 dark:text-gray-400 truncate">
            {new Intl.DateTimeFormat(locale, {
              year: "numeric",
              month: "numeric",
              day: "numeric",
            }).format(parseDate(refundTarget.date))}
            {refundTarget.category && (
              <>
                {" · "}
                {translateCategory(refundTarget.category, tCategories)}
                {refundTarget.sub_category
                  ? ` › ${translateSubCategory(
                      refundTarget.sub_category,
                      tSubCategories
                    )}`
                  : ""}
              </>
            )}
          </p>
          <div className="flex items-baseline justify-between gap-3 border-t border-teal-200/70 dark:border-teal-500/20 pt-1.5">
            <span className="text-gray-600 dark:text-gray-300">
              {tTx("refundAfter")}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums font-bold text-teal-700 dark:text-teal-300">
              {formatAmount(
                Math.max(refundTarget.remaining - (parseAmountInput(amount) || 0), 0),
                refundTarget.currency
              )}
            </span>
          </div>
        </div>
      )}
      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {tTx("refundAccount")}
        </label>
        {useAccountButtons ? (
          <AccountButtonPicker
            accounts={refundEligibleAccounts}
            value={accountId}
            onChange={pickAccount}
            disabled={accountsLoading}
            allowNone={true}
            ariaLabel={tTx("refundAccount")}
          />
        ) : (
          <Dropdown
            value={accountId}
            onChange={pickAccount}
            ariaLabel={tTx("refundAccount")}
            placeholder={tTx("refundAccountPlaceholder")}
            options={[
              { value: ACCOUNT_NONE, label: tAccount("noneCash") },
              ...refundEligibleAccounts.map((a) => ({
                value: a.id,
                label: accountLabel(a),
              })),
            ]}
          />
        )}
      </div>
    </div>
  );

  const primaryAccountButtonField =
    useAccountButtons && !moveTab && !isTransfer && !isStock && !isSettlement && !isRefund && (
      <div>
        <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
          {tTx("paymentAccount")}
        </label>
        <AccountButtonPicker
          accounts={accounts}
          value={accountId}
          onChange={pickAccount}
          onRegister={() => {
            setAccountRegisterTarget("primary");
            setShowAccountRegister(true);
          }}
          disabled={accountsLoading}
          allowNone={true}
          ariaLabel={tTx("paymentAccount")}
        />
      </div>
    );

  const detailFields = () => {
    if (isTransfer) {
      // Internal transfers are named after their accounts, so only the note is offered.
      return (
        <>
          {transferFields}
          {merchantField}
        </>
      );
    }
    if (isStock) {
      return (
        <>
          {stockFields}
          {merchantField}
        </>
      );
    }
    if (isInvestment) {
      return (
        <>
          {institutionField}
          {merchantField}
        </>
      );
    }
    if (isRefund) {
      return (
        <>
          {refundFields}
          {merchantField}
        </>
      );
    }
    if (isSettlement) {
      return (
        <>
          {settlementField}
          {!payFromId && !settlesOtherLedger && merchantField}
        </>
      );
    }
    return merchantField;
  };

  const isDraggingModal = useRef(false);
  const dragStartY = useRef(0);

  const startDrag = (clientY: number) => {
    isDraggingModal.current = true;
    dragStartY.current = clientY;
  };

  const updateDrag = (clientY: number) => {
    if (!isDraggingModal.current) return;
    const deltaY = clientY - dragStartY.current;
    dragYRef.current = Math.max(0, deltaY);
    if (deltaY > 0) {
      setModalDragY(deltaY);
    } else {
      setModalDragY(0);
    }
  };

  const finishDrag = () => {
    if (!isDraggingModal.current) return;
    isDraggingModal.current = false;
    // Decide outside the state updater: closing may ask for confirmation.
    const shouldClose = dragYRef.current > 60;
    dragYRef.current = 0;
    setModalDragY(0);
    // The mouseup listener is bound once, so read the latest close handler from a ref.
    if (shouldClose) closeRef.current();
  };

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (isDraggingModal.current) {
        updateDrag(e.clientY);
      }
    }
    function onMouseUp() {
      if (isDraggingModal.current) {
        finishDrag();
      }
    }
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-100 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4"
      // Close only when the press also started on the backdrop, so dragging a
      // text selection out of an input does not dismiss the form.
      onMouseDown={(e) => {
        pressStartedOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressStartedOnBackdrop.current && e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full sm:max-w-md bg-white dark:bg-gray-900 rounded-t-sheet sm:rounded-sheet shadow-xl p-4 sm:p-5 max-h-[92dvh] overflow-auto select-none"
        style={{
          transform: modalDragY > 0 ? `translateY(${modalDragY}px)` : undefined,
          transition: modalDragY === 0 ? "transform 0.2s ease-out" : "none",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle pill at top for drag-down-to-close (Mouse & Touch) */}
        <div
          onMouseDown={(e) => startDrag(e.clientY)}
          onTouchStart={(e) => startDrag(e.touches[0].clientY)}
          onTouchMove={(e) => updateDrag(e.touches[0].clientY)}
          onTouchEnd={() => finishDrag()}
          className="w-full py-1.5 -mt-1 flex items-center justify-center cursor-grab active:cursor-grabbing select-none touch-none group"
          title={tTx("dragToClose")}
        >
          <div className="w-12 h-1.5 bg-gray-300 dark:bg-gray-700 rounded-full group-hover:bg-gray-400 dark:group-hover:bg-gray-600 transition-colors" />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 id={titleId} className="shrink-0 text-lg sm:text-xl font-bold tracking-tight whitespace-nowrap">
                {isRefund
                  ? isEditing
                    ? tTx("refundEditTitle")
                    : tTx("refundTitle")
                  : isStockMode
                    ? isEditing
                      ? tTx("stockTradeEditTitle")
                      : tTx("stockTradeTitle")
                    : isEditing
                      ? tTx("edit")
                      : tTx("new")}
              </h2>
              <p className="min-w-0 text-sm text-gray-500 dark:text-gray-400 truncate">
                {(!enabledCountries || enabledCountries.length > 1) &&
                  countryForCurrency(currency) && (
                    <>
                      {countryForCurrency(currency) === "KR"
                        ? tLedger("koreaLedgerShort")
                        : tLedger("canadaLedgerShort")}{" "}
                      ·{" "}
                    </>
                  )}
                {currency}
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={tCommon("close")}
              className="-m-3 shrink-0 p-3 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {!isRefund &&
            (allowCurrencyPick ||
              (!useAccountButtons && !isTransfer && !isStock && !isSettlement)) && (
            <div className="flex items-center gap-2 min-w-0">
              {allowCurrencyPick && onCurrencyChange && (
                <div className="flex shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800 p-0.5">
                  {currenciesForCountries(
                    enabledCountries?.length
                      ? enabledCountries
                      : COUNTRIES.map((c) => c.code)
                  ).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onCurrencyChange(c)}
                      className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                        currency === c
                          ? "bg-white dark:bg-gray-700 shadow-xs text-gray-900 dark:text-white"
                          : "text-gray-500 dark:text-gray-400"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
              {!useAccountButtons && !isTransfer && !isStock && !isSettlement && (
                <div className="min-w-0 flex-1">
                  <AccountSelect
                    accounts={accounts}
                    value={accountId}
                    onChange={pickAccount}
                    onRegister={() => {
                      setAccountRegisterTarget("primary");
                      setShowAccountRegister(true);
                    }}
                    disabled={accountsLoading}
                    triggerClassName="w-full flex items-center justify-between gap-2 rounded-lg bg-gray-100 dark:bg-gray-800 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {scanNotice && !isEditing && (
          <p
            role="alert"
            className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {tTx(scanNotice)}
          </p>
        )}

        {dateCheck !== null && (
          <div
            role="alert"
            className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span className="min-w-0">
              {dateCheck
                ? tTx("dateCheckRead", { read: dateCheck })
                : tTx("dateCheckMissing")}
            </span>
            <button
              type="button"
              onClick={() => setDateCheck(null)}
              className="shrink-0 whitespace-nowrap font-semibold underline"
            >
              {tTx("dateCheckOk")}
            </button>
          </div>
        )}

        <div className="mt-2">
          <DayPicker
            value={defaultDate}
            onChange={(d) => {
              setDateCheck(null);
              onDateChange(d);
            }}
            locale={locale}
          />
        </div>

        {!isRefund && !isStockMode && dayPendingOccurrences.length > 0 && (
          <ul className="mt-2 card-inset divide-y divide-gray-100 dark:divide-gray-700 max-h-28 overflow-auto">
            {dayPendingOccurrences.map((occ) => {
              const tone = subscriptionScheduleAmountClass(occ.due_date);
              return (
              <li key={occ.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectPendingOccurrence?.(occ)}
                  className="flex flex-1 items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800/80 transition-colors min-w-0"
                >
                  <span className={`text-sm truncate ${tone}`}>
                    {occ.subscription_name || tSub("defaultName")}
                    {translateSubscriptionSource(occ.subscription_billing_cycle, tSub) && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-normal">
                        {" "}
                        {translateSubscriptionSource(occ.subscription_billing_cycle, tSub)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`shrink-0 text-sm font-semibold whitespace-nowrap ${tone}`}
                  >
                    {formatAmount(occ.amount, occ.currency)}
                  </span>
                </button>
                {onSkipPendingOccurrence && occ.status === "pending" && (
                  <button
                    type="button"
                    onClick={() => onSkipPendingOccurrence(occ)}
                    title={tSub("skipPayment")}
                    aria-label={tSub("skipPayment")}
                    className="shrink-0 mr-2 rounded-lg p-1.5 text-gray-500 dark:text-gray-400 hover:text-amber-600 dark:hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
            })}
          </ul>
        )}

        {!isRefund && !isStockMode && dayTransactions.length > 0 && (
          <ul className="mt-2 card-inset divide-y divide-gray-100 dark:divide-gray-700 max-h-28 overflow-y-auto">
            {dayTransactions.map((tx) => {
              const settled = hasSettlement(tx);
              const nonCashflow = isNonCashflowTransaction(tx);
              const isSubscription = Boolean(tx.subscription_id);
              const displayAmt =
                tx.type === "expense"
                  ? effectiveExpenseAmount(tx)
                  : tx.amount;
              const isActive = editingTransaction?.id === tx.id;
              return (
                <li key={tx.id}>
                  <SwipeableRow
                    onDelete={async () => {
                      if (!window.confirm(tTx("deleteConfirm"))) return;
                      try {
                        await deleteTransaction(tx.id);
                        onSaved();
                      } catch (err) {
                        setError(
                          translateError(err, tErrors, "deleteTransaction")
                        );
                      }
                    }}
                    deleteLabel={tCommon("delete")}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTransaction?.(tx);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                        isActive
                          ? "bg-blue-50 dark:bg-blue-500/10"
                          : "hover:bg-gray-50 dark:hover:bg-gray-800/80"
                      }`}
                    >
                      <span
                        className={`text-sm truncate ${
                          isSubscription ? "text-red-500" : ""
                        }`}
                      >
                        {(!enabledCountries || enabledCountries.length > 1) &&
                        currencyFlag(tx.currency)
                          ? `${currencyFlag(tx.currency)} `
                          : ""}
                        {translateCategory(tx.category, tCategories)} ›{" "}
                        {tx.sub_category
                          ? translateSubCategory(
                              tx.sub_category,
                              tSubCategories
                            )
                          : tCommon("none")}
                        {realMerchant(tx.merchant) && ` · ${realMerchant(tx.merchant)}`}
                      </span>
                      <span
                        className={`shrink-0 text-sm font-semibold whitespace-nowrap ${
                          isSubscription
                            ? "text-red-500"
                            : nonCashflow
                              ? "text-gray-500 dark:text-gray-400"
                              : tx.type === "income"
                                ? "text-blue-500"
                                : "text-red-500"
                        }`}
                      >
                        {formatAmount(displayAmt, tx.currency)}
                      </span>
                    </button>
                  </SwipeableRow>
                </li>
              );
            })}
          </ul>
        )}

        <form ref={formRef} onSubmit={handleSubmit} className="mt-3 space-y-3">
          {isRefund ? null : isStockMode ? (
            <div className="flex gap-2 rounded-control bg-gray-100 dark:bg-gray-800 p-1">
              <button
                type="button"
                onClick={() => handleStockSideChange("buy")}
                className={`${segmentBase} ${
                  isStockBuy
                    ? "bg-white dark:bg-gray-700 text-red-500 shadow-xs"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {tTx("stockSideBuy")}
              </button>
              <button
                type="button"
                onClick={() => handleStockSideChange("sell")}
                className={`${segmentBase} ${
                  isStockSell
                    ? "bg-white dark:bg-gray-700 text-blue-500 dark:text-blue-400 shadow-xs"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {tTx("stockSideSell")}
              </button>
            </div>
          ) : (
            <div data-tour="entry-type" className="flex gap-2 rounded-xl bg-gray-100 dark:bg-gray-800 p-1">
              <button
                type="button"
                onClick={() => handleTypeChange("expense")}
                className={`${segmentBase} ${
                  !moveTab && type === "expense"
                    ? "bg-white dark:bg-gray-700 text-red-500 shadow-xs"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {tCommon("expense")}
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("income")}
                className={`${segmentBase} ${
                  !moveTab && type === "income"
                    ? "bg-white dark:bg-gray-700 text-blue-500 dark:text-blue-400 shadow-xs"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {tCommon("income")}
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("expense", true)}
                className={`${segmentBase} ${
                  moveTab
                    ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {tTx("typeMove")}
              </button>
            </div>
          )}


          {scanShown && (
            <div
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current += 1;
                setDragOverModal(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                if (dragDepthRef.current === 0) setDragOverModal(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current = 0;
                setDragOverModal(false);
                addScanQueueFiles(e.dataTransfer.files);
              }}
              className={`relative rounded-2xl border-2 border-dashed p-2.5 space-y-2 transition duration-150 ${
                dragOverModal
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-900/40 ring-2 ring-blue-500/30 scale-[1.01]"
                  : "border-purple-200 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/20"
              }`}
            >
              {dragOverModal && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-blue-500/10 dark:bg-blue-400/10">
                  <span className="rounded-full bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs">
                    {tTx("scanDropHere")}
                  </span>
                </div>
              )}

              <input
                ref={scanInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => addScanQueueFiles(e.target.files)}
              />

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                    {tTx("scanCardTitle")}
                  </span>
                </div>
                <span className="text-xs font-bold text-purple-600 dark:text-purple-400">
                  {tTx("scanCardCount", { count: scanQueue.length, max: MAX_IMAGES })}
                </span>
              </div>

              {scanQueue.length === 0 ? (
                <>
                  <p className="hidden sm:block text-xs text-gray-500 dark:text-gray-400 leading-tight">
                    {tTx("scanCardHint", { max: MAX_IMAGES })}
                  </p>
                  <p className="sm:hidden text-xs text-gray-500 dark:text-gray-400 leading-tight">
                    {tTx("scanCardHintShort", { max: MAX_IMAGES })}
                  </p>
                </>
              ) : (
                <ul className="grid grid-cols-5 gap-1.5 pt-1">
                  {scanQueue.map((q) => (
                    <li key={q.id} className="relative aspect-square">
                      {q.previewUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={q.previewUrl}
                          alt=""
                          className="h-full w-full rounded-lg object-cover border border-purple-200 dark:border-purple-800"
                        />
                      ) : (
                        <div className="h-full w-full rounded-lg bg-purple-100 dark:bg-purple-900/50 flex items-center justify-center text-xs font-bold text-purple-700 dark:text-purple-300">
                          PDF
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={scanning}
                        onClick={() => removeQueuedScan(q.id)}
                        className="absolute -top-1 -right-1 rounded-full bg-gray-900/80 text-white p-0.5 disabled:opacity-50"
                        aria-label={tTx("scanRemove")}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={scanning || scanQueue.length >= MAX_IMAGES}
                  onClick={() => scanInputRef.current?.click()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-100/80 dark:bg-purple-900/40 hover:bg-purple-200 dark:hover:bg-purple-800/60 text-purple-700 dark:text-purple-300 text-xs font-semibold py-2 transition-colors disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {tTx("scanAddPhoto")}
                </button>

                <button
                  type="button"
                  disabled={scanning || scanQueue.length === 0}
                  onClick={() =>
                    void startBatchModalScan(
                      parsedQueue.length > 0 || scannedFile !== null || scanError !== null
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold py-2 transition-colors disabled:opacity-50"
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {scanning
                    ? scanRetryCount >= 2
                      ? tTx("scanDeep")
                      : tTx("scanning")
                    : parsedQueue.length > 0 || scannedFile !== null || scanError !== null
                    ? tTx("scanRetry")
                    : tTx("scanStart")}
                </button>
              </div>

              {scanning && <ScanProgressBar percent={scanPercent} />}

              {scanQueue.length > 0 && !scanning && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={clearScanQueue}
                    className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-red-500 dark:hover:text-red-500"
                  >
                    <Trash2 className="h-3 w-3" />
                    {tTx("scanClear")}
                  </button>
                </div>
              )}

              {scanError ? (
                <p className="text-xs text-red-500 font-medium" role="alert">
                  {scanError}
                </p>
              ) : (
                scanHint && (
                  <p className="text-xs text-purple-600 dark:text-purple-400 font-medium">
                    {scanHint}
                  </p>
                )
              )}
            </div>
          )}

          {openDuplicates.length > 0 && !duplicatesDismissed && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <button
                type="button"
                onClick={() => goToTab(openDuplicates[0])}
                className="min-w-0 flex-1 text-left font-semibold hover:underline"
              >
                {tTx("scanDuplicatesFound", { count: openDuplicates.length })}
              </button>
              <button
                type="button"
                onClick={() => setDuplicatesDismissed(true)}
                aria-label={tTx("scanDuplicatesDismiss")}
                className="-m-1 shrink-0 rounded-lg p-1 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {inQueue && (
            <div className="space-y-2 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/80 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-bold text-purple-700 dark:text-purple-300">
                  {tTx("scanQueueProgress", {
                    total: parsedQueue.length,
                    current: queueIndex + 1,
                  })}
                </span>
                <span className="shrink-0 whitespace-nowrap text-purple-600 dark:text-purple-400">
                  {tTx("scanQueueSaved", { count: queueSavedCount })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                  {parsedQueue.map((d, i) => {
                    const st = queueStatus[i];
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => goToTab(i)}
                        aria-current={i === queueIndex ? "step" : undefined}
                        aria-label={`${i + 1}${st ? ` (${tTx(st === "saved" ? "scanTabSaved" : "scanTabSkipped")})` : ""}`}
                        className={cn(
                          "h-7 min-w-7 rounded-lg border px-1.5 font-semibold whitespace-nowrap",
                          st === "saved"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : st === "skipped"
                              ? "border-gray-200 bg-gray-100 text-gray-400 line-through dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500"
                              : d.possible_duplicate
                                ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                                : "border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300",
                          i === queueIndex && "ring-2 ring-purple-500"
                        )}
                      >
                        {st === "saved" ? <Check className="mx-auto h-3.5 w-3.5" aria-hidden /> : i + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={currentTabSaved || submitting}
                  onClick={() => finishQueueStep("skipped")}
                  className="shrink-0 whitespace-nowrap px-2 py-1 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 font-semibold disabled:opacity-40"
                >
                  {tTx("scanSkip")}
                </button>
              </div>
            </div>
          )}

          <div data-tour="entry-total" className="space-y-3">
          <div ref={amountRowRef} data-tour={isSettlement ? "settle-amount" : undefined}>
            <div className="mb-1.5 flex items-center gap-2">
              <label
                htmlFor={amountId}
                className="shrink-0 whitespace-nowrap text-xs font-medium text-gray-500 dark:text-gray-400"
              >
                {amountLabel}
              </label>
              {showTax && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowBreakdown((v) => !v)}
                    aria-expanded={breakdownOpen}
                    className="flex min-w-0 flex-1 items-center justify-end gap-0.5 text-xs tabular-nums text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  >
                    <span className="truncate">
                      {isTaxChecked
                        ? tTx("breakdownSummary", {
                            subtotal: formatAmount(parseAmountInput(subtotal), transactionCurrency),
                            tax: formatAmount(parseAmountInput(taxAmount), transactionCurrency),
                          })
                        : tTx("breakdownNoTax", {
                            subtotal: formatAmount(parseAmountInput(amount), transactionCurrency),
                          })}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${breakdownOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  {/* Negative margins keep the 44px tap area from adding row height. */}
                  <label className="-my-3 flex min-h-[44px] shrink-0 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap text-xs font-medium text-gray-500 dark:text-gray-400">
                    <input
                      type="checkbox"
                      checked={isTaxChecked}
                      onChange={(e) => handleTaxToggle(e.target.checked)}
                      className="h-4 w-4 cursor-pointer rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    {tTx("taxLabel")}
                  </label>
                </>
              )}
            </div>
            <div className="relative">
              <input
                id={amountId}
                ref={amountInputRef}
                onFocus={() => {
                  setAmountFocused(true);
                  scrollAmountToTop();
                }}
                onBlur={() => {
                  setAmountFocused(false);
                  formatOnBlur(amount, setAmount);
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    useCategoryButtons &&
                    !isTransfer &&
                    !isSettlement &&
                    !isRefund
                  ) {
                    e.preventDefault();
                    merchantSelectRef.current?.focus();
                  }
                }}
                enterKeyHint={useCategoryButtons ? "next" : undefined}
                inputMode="decimal"
                value={amount}
                onChange={(e) => handleTotalChange(e.target.value)}
                placeholder="0"
                style={{ fontSize: amountFontPx(amount.length, amountFocused) }}
                className={`input-field ${isStock ? "px-24" : "px-14"} py-0 text-center font-bold leading-none tabular-nums sm:h-20 ${
                  amountFocused ? "h-[88px]" : "h-28"
                }`}
              />
              {isStock ? (
                <div className="absolute right-2 top-1/2 -translate-y-1/2 w-19">
                  <Dropdown
                    size="sm"
                    value={transactionCurrency}
                    options={stockCurrencyOptions}
                    onChange={(val) => setTransactionCurrency(val as Currency)}
                    ariaLabel={tTx("stockAccountCurrencyLabel")}
                  />
                </div>
              ) : (
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-500 dark:text-gray-400">
                  {transactionCurrency}
                </span>
              )}
            </div>
          </div>

          {breakdownOpen && (
            <>
          {showTax && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {tTx("subtotalLabel")}
                </label>
                <input
                  inputMode="decimal"
                  value={subtotal}
                  onChange={(e) => handleSubtotalChange(e.target.value)}
                  onBlur={() => formatOnBlur(subtotal, setSubtotal)}
                  placeholder="0.00"
                  className={`input-field ${NO_SPIN}`}
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {tTx("taxLabel")}
                  </span>
                  {!isMixedTaxCategory && (
                    <span className="text-xs font-semibold tabular-nums whitespace-nowrap text-blue-600 dark:text-blue-400">
                      {formatTaxPercent(taxPercent)}%
                    </span>
                  )}
                </div>
                <input
                  inputMode="decimal"
                  value={taxAmount}
                  disabled={!isTaxChecked}
                  onChange={(e) => handleTaxChange(e.target.value)}
                  onBlur={() => formatOnBlur(taxAmount, setTaxAmount)}
                  placeholder="0.00"
                  className={`input-field ${NO_SPIN} ${!isTaxChecked ? "opacity-50 bg-gray-50 dark:bg-gray-800" : ""}`}
                />
              </div>
            </div>
          )}
          {showTip && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {tTx("tipLabel")}
                </label>
                <div className="flex items-center gap-1.5">
                  {["15", "18", "20"].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleTipPercentChange(pct)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                        tipPercent === pct
                          ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                          : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <input
                    inputMode="decimal"
                    value={tipPercent}
                    onChange={(e) => handleTipPercentChange(e.target.value)}
                    placeholder={tTx("tipPercent")}
                    className={`input-field ${NO_SPIN}`}
                  />
                </div>
                <div>
                  <input
                    inputMode="decimal"
                    value={tipAmount}
                    onChange={(e) => handleTipAmountChange(e.target.value)}
                    onBlur={() => formatOnBlur(tipAmount, setTipAmount)}
                    placeholder={tTx("tipAmount")}
                    className={`input-field ${NO_SPIN}`}
                  />
                </div>
              </div>
            </div>
          )}
            </>
          )}
          </div>

          <div data-tour="entry-fields" className="space-y-3">
          {!isTransfer && !isSettlement && !isRefund && !isStockMode && !(moveTab && !moveKind) && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {tTx(isIncomeSource ? "sourceLabel" : "merchant")}
              </label>
              <MerchantSelect
                ref={merchantSelectRef}
                options={allMerchants}
                value={merchant}
                onChange={handleMerchantChange}
                onAdd={handleAddMerchant}
                onComplete={useCategoryButtons ? handleMerchantComplete : undefined}
                enterKeyHint={useCategoryButtons ? "next" : undefined}
                disabled={false}
                placeholder={tTx(isIncomeSource ? "selectSource" : "selectMerchant")}
                addLabel={tTx(isIncomeSource ? "addSource" : "addMerchant")}
                income={isIncomeSource}
              />
            </div>
          )}

          {isRefund || isStockMode ? null : moveTab ? (
            <div className="space-y-3">
              <div data-tour="move-kind">
                <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                  {tTx("moveKind")}
                </label>
                <Segmented
                  value={moveKind}
                  options={moveKindOptions}
                  onChange={handleMoveKindChange}
                  ariaLabel={tTx("moveKind")}
                />
              </div>
            </div>
          ) : categoryPickerMode === "buttons" ? (
            <CategoryButtonFlow
              ref={categoryFlowRef}
              categories={categoryOptions}
              subCategories={subCategoryOptions}
              category={category}
              subCategory={subCategory}
              onCategoryChange={handleCategoryChange}
              onSubCategoryChange={handleSubCategoryChange}
              onAddCategory={handleAddCategory}
              onAddSubCategory={handleAddSubCategory}
              onSubCategorySelected={handleSubCategoryFlowSelected}
            />
          ) : (
            <>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {tTx("category")}
              </label>
              <CategorySelect
                categories={categoryOptions}
                value={category}
                onChange={handleCategoryChange}
                onAdd={handleAddCategory}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                {tTx("subCategory")}
              </label>
              <SubCategorySelect
                options={subCategoryOptions}
                value={subCategory}
                onChange={handleSubCategoryChange}
                onAdd={handleAddSubCategory}
                disabled={!category}
                placeholder={
                  category ? tTx("selectSubCategory") : tTx("selectSubCategoryFirst")
                }
              />
            </div>
            </>
          )}
          </div>

          <div ref={afterCategoryRef} className="scroll-mt-3 space-y-3">
            {primaryAccountButtonField}
            {detailFields()}
          </div>

          {/* Sub-items (소분류 세부항목) Expandable Section */}
          {!moveTab && !isRefund && !isStockMode && (
          <div className="border-t border-gray-100 dark:border-gray-800/80 pt-4 mt-2">
            <input
              ref={itemsScanInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleItemsScan(f);
              }}
              className="hidden"
            />
            {!showItems ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowItems(true);
                    if (items.length === 0) {
                      setItems([
                        {
                          name: "",
                          standardized_name: "",
                          quantity: 1,
                          unit: defaultUnit,
                          unit_price: 0,
                          total_price: 0,
                        },
                      ]);
                    }
                  }}
                  className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {tTx("itemsAdd")}
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!scannedFile || itemsScanning}
                    onClick={handleReParseItemsFromExisting}
                    title={tTx("itemsRescanTitle")}
                    className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-30 disabled:text-gray-300 dark:disabled:text-gray-600 disabled:hover:bg-transparent transition-colors"
                  >
                    {itemsScanning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCw className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={itemsScanning}
                    onClick={() => itemsScanInputRef.current?.click()}
                    title={tTx("itemsTakePhotoTitle")}
                    className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 transition-colors"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={itemsScanning}
                    onClick={() => itemsScanInputRef.current?.click()}
                    title={tTx("itemsPickPhotoTitle")}
                    className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 transition-colors"
                  >
                    <ImagePlus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300 shrink-0">
                    {tTx("itemsTitle")}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!scannedFile || itemsScanning}
                      onClick={handleReParseItemsFromExisting}
                      title={tTx("itemsRescanTitle")}
                      className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-30 disabled:text-gray-300 dark:disabled:text-gray-600 disabled:hover:bg-transparent transition-colors"
                    >
                      {itemsScanning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RotateCw className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={itemsScanning}
                      onClick={() => itemsScanInputRef.current?.click()}
                      title={tTx("itemsTakePhotoTitle")}
                      className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 transition-colors"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={itemsScanning}
                      onClick={() => itemsScanInputRef.current?.click()}
                      title={tTx("itemsPickPhotoTitle")}
                      className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItems([
                          ...items,
                          {
                            name: "",
                            standardized_name: "",
                            quantity: 1,
                            unit: defaultUnit,
                            unit_price: 0,
                            total_price: 0,
                          },
                        ]);
                      }}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold flex items-center gap-0.5 ml-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {tCommon("add")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowItems(false)}
                      className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 font-semibold ml-1"
                    >
                      {tTx("itemsHide")}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-gray-100 dark:border-gray-800 overflow-x-auto">
                  <div className="min-w-[620px]">
                    <div className={`${ITEM_GRID} bg-gray-50 dark:bg-gray-900/60 px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400`}>
                      <span>{tTx("itemName")}</span>
                      <span>{tTx("itemStandard")}</span>
                      <span className="text-right">{tTx("itemQty")}</span>
                      <span className="text-center">{tTx("itemUnit")}</span>
                      <span className="text-right">{tTx("itemUnitPrice")}</span>
                      <span className="text-right">{tTx("itemTotal")}</span>
                      <span />
                    </div>
                    <div className="max-h-[220px] overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                      {items.map((item, itemIdx) => {
                        const updateItem = (
                          field: keyof TransactionItem,
                          val: string | number
                        ) => {
                          const newItems = [...items];
                          const updatedItem = {
                            ...newItems[itemIdx],
                          };

                          if (field === "unit_price") {
                            const strVal = String(val);
                            updatedItem.unit_price = strVal as any;
                            const unitP = parseFloat(strVal) || 0;
                            const qty = parseFloat(String(updatedItem.quantity)) > 0 ? parseFloat(String(updatedItem.quantity)) : 1;
                            updatedItem.total_price = Number((unitP * qty).toFixed(2));
                          } else if (field === "total_price") {
                            const strVal = String(val);
                            updatedItem.total_price = strVal as any;
                            const totalP = parseFloat(strVal) || 0;
                            const qty = parseFloat(String(updatedItem.quantity)) > 0 ? parseFloat(String(updatedItem.quantity)) : 1;
                            updatedItem.unit_price = Number((totalP / qty).toFixed(2));
                          } else if (field === "quantity") {
                            const strVal = String(val);
                            updatedItem.quantity = strVal as any;
                            const qty = parseFloat(strVal) || 1;
                            const safeQty = qty > 0 ? qty : 1;
                            const uP = parseFloat(String(updatedItem.unit_price)) || 0;
                            const tP = parseFloat(String(updatedItem.total_price)) || 0;
                            if (uP > 0) {
                              updatedItem.total_price = Number((uP * safeQty).toFixed(2));
                            } else if (tP > 0) {
                              updatedItem.unit_price = Number((tP / safeQty).toFixed(2));
                            }
                          } else {
                            (updatedItem as any)[field] = val;
                          }

                          newItems[itemIdx] = updatedItem;
                          setItems(newItems);

                          const sumTotal = newItems.reduce(
                            (acc, it) => acc + (parseFloat(String(it.total_price)) || 0),
                            0
                          );
                          if (sumTotal > 0) {
                            handleTotalChange(
                              amountToInput(sumTotal, transactionCurrency)
                            );
                          }
                        };

                        return (
                          <div
                            key={itemIdx}
                            className={`${ITEM_GRID} px-2 py-1.5 items-center`}
                          >
                            <input
                              type="text"
                              placeholder={tTx("itemNamePlaceholder")}
                              value={item.name}
                              onChange={(e) =>
                                updateItem("name", e.target.value)
                              }
                              className="input-field min-h-9 py-1.5 text-base sm:text-xs"
                            />
                            <input
                              type="text"
                              placeholder={tTx("itemStandardPlaceholder")}
                              value={item.standardized_name || ""}
                              onChange={(e) =>
                                updateItem("standardized_name", e.target.value)
                              }
                              className="input-field min-h-9 py-1.5 text-base sm:text-xs"
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.quantity !== undefined && item.quantity !== null ? String(item.quantity) : ""}
                              onChange={(e) =>
                                updateItem("quantity", e.target.value)
                              }
                              className={`input-field min-h-9 py-1.5 text-base sm:text-xs text-right ${NO_SPIN}`}
                            />
                            <select
                              value={item.unit || defaultUnit}
                              onChange={(e) => {
                                if (e.target.value === "__add__") {
                                  handleAddCustomUnit(itemIdx);
                                } else {
                                  updateItem("unit", e.target.value);
                                }
                              }}
                              className="input-field min-h-9 py-1.5 px-1 text-base sm:text-xs w-full cursor-pointer bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                            >
                              {item.unit && !availableUnits.includes(item.unit) && (
                                <option key={item.unit} value={item.unit} className="text-xs py-1">
                                  {item.unit}
                                </option>
                              )}
                              {availableUnits.map((u) => (
                                <option key={u} value={u} className="text-xs py-1">
                                  {u}
                                </option>
                              ))}
                              <option value="__add__" className="text-xs font-semibold text-blue-600 dark:text-blue-400 py-1">
                                {tTx("addCustomUnit")}
                              </option>
                            </select>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.unit_price !== undefined && item.unit_price !== null ? String(item.unit_price) : ""}
                              onChange={(e) =>
                                updateItem("unit_price", e.target.value)
                              }
                              className={`input-field min-h-9 py-1.5 text-base sm:text-xs text-right ${NO_SPIN}`}
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.total_price !== undefined && item.total_price !== null ? String(item.total_price) : ""}
                              onChange={(e) =>
                                updateItem("total_price", e.target.value)
                              }
                              className={`input-field min-h-9 py-1.5 text-base sm:text-xs text-right font-semibold ${NO_SPIN}`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const newItems = items.filter(
                                  (_, idx) => idx !== itemIdx
                                );
                                setItems(newItems);
                                const sumTotal = newItems.reduce(
                                  (acc, it) => acc + it.total_price,
                                  0
                                );
                                if (sumTotal > 0) {
                                  handleTotalChange(
                                    amountToInput(sumTotal, transactionCurrency)
                                  );
                                }
                              }}
                              aria-label={tTx("itemRemove")}
                              className="text-red-500 hover:text-red-600 p-1"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {editingTransaction?.pair_kind === "settlement" && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {tTx("settlementPairNote")}
            </p>
          )}
          {editingTransaction?.pair_kind === "settlement" &&
            editingTransaction.origin && (
              <div className="rounded-xl bg-blue-50 dark:bg-blue-500/10 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-blue-600 dark:text-blue-400">
                  {tTx("settlementOriginTitle")}
                </p>
                <p className="mt-1 flex items-baseline justify-between gap-3 text-gray-900 dark:text-white">
                  <span className="min-w-0 truncate font-semibold">
                    {merchantLabel(
                      editingTransaction.origin,
                      tCategories,
                      tSubCategories,
                      tCommon("unspecified")
                    )}
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums font-semibold">
                    {formatAmount(
                      editingTransaction.origin.amount,
                      editingTransaction.origin.currency
                    )}
                  </span>
                </p>
                <p className="mt-0.5 text-gray-500 dark:text-gray-400">
                  {new Intl.DateTimeFormat(locale, {
                    year: "numeric",
                    month: "numeric",
                    day: "numeric",
                  }).format(parseDate(editingTransaction.origin.date))}
                  {hasPartner && (
                    <>
                      {" · "}
                      {tAccountType(editingTransaction.origin.account_type)}
                    </>
                  )}
                  {" · "}
                  {translateCategory(editingTransaction.origin.category, tCategories)}
                  {editingTransaction.origin.sub_category
                    ? ` › ${translateSubCategory(
                        editingTransaction.origin.sub_category,
                        tSubCategories
                      )}`
                    : ""}
                </p>
              </div>
            )}
          {error && <p className="text-sm text-red-500" role="alert">{error}</p>}

          {canSettleThis && editingTransaction && (
            <div
              data-tour="expense-settle-refund"
              className={canRefundThis ? "grid grid-cols-2 gap-2" : undefined}
            >
              <button
                type="button"
                onClick={() => {
                  if (editingTransaction.id === TOUR_SAMPLE_EXPENSE_ID) return;
                  onStartSettle?.(editingTransaction);
                }}
                className="pressable btn-raised w-full whitespace-nowrap rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-3 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200 transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/80"
              >
                {tTx("settleAction")}
              </button>
              {canRefundThis && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingTransaction.id === TOUR_SAMPLE_EXPENSE_ID) return;
                    onStartRefund?.(editingTransaction);
                  }}
                  className="pressable btn-raised w-full whitespace-nowrap rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-3 py-2.5 text-sm font-semibold text-teal-600 dark:text-teal-400 transition-colors hover:bg-teal-50/60 dark:hover:bg-teal-950/30"
                >
                  {tTx("refundAction")}
                </button>
              )}
            </div>
          )}

          {!isEditing && !moveTab && !isRefund && type === "expense" && !isStock && onSwitchToRecurring && (
            <button
              type="button"
              data-tour="entry-to-fixed"
              disabled={submitting}
              onClick={handleSwitchToRecurring}
              className="pressable btn-raised w-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-gray-200 dark:border-white/[0.14] bg-white dark:bg-gray-800 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/80 transition-colors disabled:opacity-50"
            >
              <span>{tTx("registerAsRecurring")}</span>
              <ArrowUpRight className="h-4 w-4 text-gray-400 shrink-0" aria-hidden />
            </button>
          )}

          <div ref={submitRowRef} className="flex gap-2 scroll-mb-4">
            {isEditing && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting || deleting}
                className="flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? tCommon("deleting") : tCommon("delete")}
              </button>
            )}
            <button
              type="submit"
              data-tour="entry-save"
              disabled={submitting || deleting || currentTabSaved}
              className="flex-1 btn-primary disabled:opacity-50"
            >
              {submitting
                ? tCommon("saving")
                : isEditing
                  ? tTx("editSave")
                  : isRefund
                    ? tTx("refundSave")
                    : currentTabSaved
                      ? tTx("scanTabSaved")
                      : inQueue && queueOpenCount > 1
                        ? tTx("scanSaveNext")
                        : tCommon("save")}
            </button>
          </div>
        </form>
      </div>

      {showAccountRegister && (
        <AccountRegisterModal
          currency={currency}
          accountType={
            isLedgerTransfer && accountRegisterTarget === "counter"
              ? otherLedger
              : accountType
          }
          preferredType={type}
          onClose={() => setShowAccountRegister(false)}
          onCreated={(created) => {
            const bump = (prev: FinancialAccount[]) => [...prev, created];
            setAccounts(bump);
            if (created.account_type === "shared") {
              setSharedAccounts(bump);
            } else {
              setPersonalAccounts(bump);
            }
            if (accountRegisterTarget === "counter") {
              setCounterAccountId(created.id);
            } else {
              pickAccount(created.id);
            }
            setShowAccountRegister(false);
          }}
        />
      )}
    </div>
  );
}
