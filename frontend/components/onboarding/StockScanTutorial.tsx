"use client";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  PiggyBank,
  ShieldCheck,
} from "lucide-react";

import InfoTip from "@/components/InfoTip";

import OnboardingFooter from "./OnboardingFooter";
import {
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
} from "./types";

// Made-up Wealthsimple-style sample, matching 2-decimal dollar formatting.
const HOLDINGS_ROWS = [
  { ticker: "AAPL", shares: "10 shares", amount: "$1,213.09 USD" },
  { ticker: "VFV", shares: "20 shares", amount: "$1,623.78 CAD" },
  { ticker: "TSLA", shares: "5 shares", amount: "$601.60 CAD" },
];

interface Labels {
  account: string;
  selectAccountPlaceholder: string;
  ticker: string;
  currency: string;
  shares: string;
  avgPrice: string;
}

interface Props {
  title: string;
  body: string;
  note: string;
  noteInfo: string;
  noteInfoLabel: string;
  step1Badge: string;
  steps: [string, string, string];
  labels: Labels;
  backLabel: string;
  startLabel: string;
  onBack: () => void;
  onStart: () => void;
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="block space-y-1 min-w-0">
      <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap truncate">
        {label}
      </span>
      {children}
    </div>
  );
}

const DOT =
  "relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white";

const DEMO_INPUT_CLASS =
  "flex h-8 w-full items-center rounded-control border border-gray-200 bg-white px-2.5 text-xs text-gray-900 dark:border-white/[0.14] dark:bg-gray-900/60 dark:text-white";
const DEMO_PICKER_CLASS =
  "btn-raised flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-control border border-gray-200 bg-white px-2.5 text-left text-xs font-semibold text-gray-800 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-100";

/** Looping 10s demo shown before Step 3 (Brokerage & Holdings). */
export default function StockScanTutorial({
  title,
  body,
  note,
  noteInfo,
  noteInfoLabel,
  step1Badge,
  steps,
  labels,
  backLabel,
  startLabel,
  onBack,
  onStart,
}: Props) {
  return (
    <section className="flex flex-1 flex-col">
      <div className="flex-1 pb-3">
        <div className="card-inset border border-gray-200/70 dark:border-white/[0.14] p-4 space-y-2.5">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              {title}
            </h2>
            <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
              {body}
            </p>
          </div>

          <div aria-hidden="true" className="relative">
            {/* Phase 1: Brokerage registered badge + dark holdings screenshot scan */}
            <div className="stock-tut-phase1 pointer-events-none absolute inset-0 flex flex-col justify-center gap-3">
              <div className="stock-tut-acct flex items-center justify-between gap-2 rounded-control border border-blue-200/80 bg-blue-50/80 px-3 py-2 dark:border-blue-400/30 dark:bg-blue-950/40">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-gray-900 dark:text-white">
                  <PiggyBank className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                  <span className="truncate">OO Invest (CAD)</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-700 dark:bg-green-900/50 dark:text-green-300">
                  <Check className="h-3 w-3 shrink-0" />
                  {step1Badge}
                </span>
              </div>

              <div className="stock-tut-shot relative mx-auto w-full max-w-64 overflow-hidden rounded-2xl border border-gray-800 bg-gray-950 p-2.5 text-white shadow-xs">
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <p className="text-xs font-bold text-white">OO Invest</p>
                  <p className="text-[10px] font-medium text-gray-400">
                    Holdings
                  </p>
                </div>
                <div className="space-y-1">
                  {HOLDINGS_ROWS.map((row) => (
                    <div
                      key={row.ticker}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.06] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">
                          {row.ticker}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {row.shares}
                        </p>
                      </div>
                      <p className="shrink-0 text-xs font-semibold tabular-nums text-white">
                        {row.amount}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="stock-tut-beam pointer-events-none absolute inset-x-0 h-10 bg-linear-to-b from-transparent to-blue-500/50" />
              </div>
            </div>

            {/* Phase 2: App holding form fills in field by field */}
            <div className="stock-tut-card rounded-card border border-gray-200/70 bg-gray-50/70 p-3 space-y-2 dark:border-white/[0.14] dark:bg-white/[0.04]">
              <FormField label={labels.account}>
                <div className={DEMO_PICKER_CLASS}>
                  <span className="grid min-w-0 flex-1 items-center">
                    <span
                      data-i={0}
                      className="stock-tut-ph col-start-1 row-start-1 truncate font-normal text-gray-400 dark:text-gray-500"
                    >
                      {labels.selectAccountPlaceholder}
                    </span>
                    <span
                      data-i={0}
                      className="stock-tut-val col-start-1 row-start-1 truncate"
                    >
                      OO Invest (CAD)
                    </span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                </div>
              </FormField>

              <FormField label={labels.ticker}>
                <div className={DEMO_INPUT_CLASS}>
                  <span data-i={1} className="stock-tut-val truncate font-medium">
                    AAPL · Apple Inc.
                  </span>
                </div>
              </FormField>

              <div className="grid grid-cols-2 gap-2">
                <FormField label={labels.currency}>
                  <div className={DEMO_PICKER_CLASS}>
                    <span data-i={2} className="stock-tut-val truncate">
                      USD
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                  </div>
                </FormField>
                <FormField label={labels.shares}>
                  <div className={`${DEMO_INPUT_CLASS} tabular-nums`}>
                    <span data-i={3} className="stock-tut-val truncate">
                      10
                    </span>
                  </div>
                </FormField>
              </div>

              <FormField label={labels.avgPrice}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-500 dark:text-gray-400">
                    $
                  </span>
                  <div className={`${DEMO_INPUT_CLASS} pl-6 tabular-nums`}>
                    <span data-i={4} className="stock-tut-val truncate">
                      121.31
                    </span>
                  </div>
                </div>
              </FormField>
            </div>
          </div>

          <ol
            aria-label={steps.join(", ")}
            className="relative grid grid-cols-3 text-center text-xs font-medium text-gray-700 dark:text-gray-300"
          >
            <span className="absolute left-[16.66%] right-[16.66%] top-3 h-0.5 -translate-y-1/2 rounded-full bg-gray-200 dark:bg-white/15">
              <span className="stock-tut-line block h-full w-full rounded-full bg-blue-500" />
            </span>
            {steps.map((label, i) => (
              <li key={label} className="space-y-1">
                <span
                  className={`mx-auto ${DOT} ${
                    i === 0
                      ? "bg-blue-500"
                      : i === 1
                        ? "stock-tut-dot2 bg-blue-500"
                        : "stock-tut-dot3 bg-blue-500"
                  }`}
                >
                  {i + 1}
                </span>
                <span className="block">{label}</span>
              </li>
            ))}
          </ol>

          <p className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-400"
              aria-hidden="true"
            />
            <span>
              {note}
              <InfoTip
                label={noteInfoLabel}
                icon="info"
                placement="above"
                className="ml-1 align-middle"
              >
                {noteInfo}
              </InfoTip>
            </span>
          </p>
        </div>
      </div>

      <OnboardingFooter>
        <button
          type="button"
          onClick={onBack}
          className={`shrink-0 ${ONBOARDING_SECONDARY_BTN_CLASS} px-3.5`}
          aria-label={backLabel}
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{backLabel}</span>
        </button>
        <button
          type="button"
          onClick={onStart}
          className={`flex-1 ${ONBOARDING_PRIMARY_BTN_CLASS}`}
        >
          {startLabel}
        </button>
      </OnboardingFooter>
    </section>
  );
}
