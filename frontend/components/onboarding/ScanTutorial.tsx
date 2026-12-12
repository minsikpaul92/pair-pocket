"use client";

import { Camera, ChevronDown, ChevronLeft, ImagePlus, Play, ShieldCheck } from "lucide-react";

import InfoTip from "@/components/InfoTip";

import OnboardingFooter from "./OnboardingFooter";
import {
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
} from "./types";

// Made-up sample, always English so the demo reads the same in every language.
const PHONE_ROWS = [
  { title: "Everyday Chequing", amount: "$1,250.00" },
  { title: "High Interest Savings", amount: "$8,400.00" },
  { title: "OO Visa", amount: "$230.45" },
];

interface Labels {
  name: string;
  kind: string;
  currency: string;
  institution: string;
  selectBankPlaceholder: string;
  accountNumber: string;
  accountNumberPlaceholder: string;
  balance: string;
}

interface Props {
  title: string;
  body: string;
  note: string;
  /** Longer privacy explanation behind the (i) next to the note. */
  noteInfo: string;
  noteInfoLabel: string;
  steps: [string, string, string];
  /** Same labels as the real account card, in the UI language. */
  labels: Labels;
  /** UI-language name of the account type shown as "Checking". */
  kindLabel: string;
  /** Texts of the real "fill from screenshots" box. */
  scanTitle: string;
  countZero: string;
  countOne: string;
  pickLabel: string;
  analyzeLabel: string;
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
const DEMO_DROPDOWN_CLASS =
  "btn-raised flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-control border border-gray-200 bg-white px-2.5 text-left text-xs font-semibold text-gray-800 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-100";
const DEMO_BANK_CLASS =
  "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-control border border-gray-200 bg-white px-2.5 text-left text-xs text-gray-900 dark:border-white/[0.14] dark:bg-gray-900/60 dark:text-white";

/** Short looping demo shown before a screenshot scan. Everything in it is made up. */
export default function ScanTutorial({
  title,
  body,
  note,
  noteInfo,
  noteInfoLabel,
  steps,
  labels,
  kindLabel,
  scanTitle,
  countZero,
  countOne,
  pickLabel,
  analyzeLabel,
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
          <div className="scan-tut-phase1 pointer-events-none absolute inset-0 flex flex-col justify-start gap-6 pt-1">
            <div className="space-y-1.5 rounded-card border border-dashed border-gray-300 p-2.5 dark:border-white/20">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Camera className="h-4 w-4 shrink-0 text-blue-500" />
                  <p className="truncate text-xs font-semibold text-gray-900 dark:text-white">
                    {scanTitle}
                  </p>
                </div>
                <p className="relative h-4 w-16 shrink-0 text-right text-[11px] font-semibold text-gray-900 dark:text-white">
                  <span className="scan-tut-c0 absolute right-0">{countZero}</span>
                  <span className="scan-tut-c1 absolute right-0">{countOne}</span>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="scan-tut-pick flex h-8 items-center justify-center gap-1 rounded-control bg-gray-100 text-xs font-medium text-gray-800 dark:bg-white/10 dark:text-gray-100">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {pickLabel}
                </span>
                <span className="scan-tut-go flex h-8 items-center justify-center gap-1 rounded-control bg-blue-500 text-xs font-medium text-white">
                  <Play className="h-3.5 w-3.5" />
                  {analyzeLabel}
                </span>
              </div>
            </div>

            <div className="scan-tut-shot relative mx-auto w-full max-w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white p-2 shadow-xs dark:border-white/15 dark:bg-gray-900">
              <p className="mb-1.5 px-1 text-xs font-bold text-gray-900 dark:text-white">
                OO Bank
              </p>
              <div className="space-y-1.5">
                {PHONE_ROWS.map((row) => (
                  <div
                    key={row.title}
                    className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-2 dark:bg-white/5"
                  >
                    <p className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                      {row.title}
                    </p>
                    <p className="shrink-0 text-xs font-semibold tabular-nums text-gray-800 dark:text-gray-100">
                      {row.amount}
                    </p>
                  </div>
                ))}
              </div>
              <div className="scan-tut-beam pointer-events-none absolute inset-x-0 h-10 bg-linear-to-b from-transparent to-blue-500/50" />
            </div>
          </div>

          <div className="scan-tut-card rounded-card border border-gray-200/70 bg-gray-50/70 p-3 space-y-2 dark:border-white/[0.14] dark:bg-white/[0.04]">
            <FormField label={labels.name}>
              <div className={DEMO_INPUT_CLASS}>
                <span data-i={0} className="scan-tut-val truncate">
                  Everyday Chequing
                </span>
              </div>
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <FormField label={labels.kind}>
                <div className={DEMO_DROPDOWN_CLASS}>
                  <span data-i={1} className="scan-tut-val truncate">
                    {kindLabel}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                </div>
              </FormField>
              <FormField label={labels.currency}>
                <div className={DEMO_DROPDOWN_CLASS}>
                  <span data-i={2} className="scan-tut-val truncate">
                    CAD
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                </div>
              </FormField>
            </div>

            <FormField label={labels.institution}>
              <div className={DEMO_BANK_CLASS}>
                <span className="grid min-w-0 flex-1 items-center">
                  <span
                    data-i={3}
                    className="scan-tut-ph col-start-1 row-start-1 truncate text-gray-400 dark:text-gray-500"
                  >
                    {labels.selectBankPlaceholder}
                  </span>
                  <span
                    data-i={3}
                    className="scan-tut-val col-start-1 row-start-1 truncate"
                  >
                    OO Bank
                  </span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              </div>
            </FormField>

            <FormField label={labels.accountNumber}>
              <div className={`${DEMO_INPUT_CLASS} tabular-nums`}>
                <span className="grid min-w-0 flex-1 items-center">
                  <span
                    data-i={4}
                    className="scan-tut-ph col-start-1 row-start-1 truncate text-gray-400 dark:text-gray-500"
                  >
                    {labels.accountNumberPlaceholder}
                  </span>
                  <span
                    data-i={4}
                    className="scan-tut-val col-start-1 row-start-1 truncate"
                  >
                    •••• 4821
                  </span>
                </span>
              </div>
            </FormField>

            <FormField label={labels.balance}>
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-500 dark:text-gray-400">
                  $
                </span>
                <div className={`${DEMO_INPUT_CLASS} pl-6 tabular-nums`}>
                  <span data-i={5} className="scan-tut-val truncate">
                    1,250.00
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
            <span className="scan-tut-line block h-full w-full rounded-full bg-blue-500" />
          </span>
          {steps.map((label, i) => (
            <li key={label} className="space-y-1">
              <span
                className={`mx-auto ${DOT} ${
                  i === 0
                    ? "bg-blue-500"
                    : i === 1
                      ? "scan-tut-dot2 bg-blue-500"
                      : "scan-tut-dot3 bg-blue-500"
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
