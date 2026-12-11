"use client";

import { Camera, ChevronLeft, ImagePlus, Play, ShieldCheck } from "lucide-react";

import InfoTip from "@/components/InfoTip";

import {
  ONBOARDING_CARD_CLASS,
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
  accountNumber: string;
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
  scanHelp: string;
  countZero: string;
  countOne: string;
  pickLabel: string;
  analyzeLabel: string;
  backLabel: string;
  startLabel: string;
  onBack: () => void;
  onStart: () => void;
}

const FIELD_BOX =
  "relative flex min-h-8 items-center rounded-control border border-gray-200 bg-white px-2 text-xs text-gray-900 dark:border-white/[0.14] dark:bg-gray-900/60 dark:text-white";

function Field({
  label,
  i,
  children,
}: {
  label: string;
  i: number;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <p className="truncate text-[10px] text-gray-500 dark:text-gray-400">
        {label}
      </p>
      <div className={FIELD_BOX}>
        <span data-i={i} className="scan-tut-val truncate">
          {children}
        </span>
      </div>
    </div>
  );
}

const DOT = "z-10 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white";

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
  scanHelp,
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
    <section className="space-y-3">
      <div className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {title}
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">{body}</p>
        </div>

        <div aria-hidden="true" className="space-y-2">
          <div className="space-y-1.5 rounded-card border border-dashed border-gray-300 p-2.5 dark:border-white/20">
            <div className="flex items-center gap-1.5">
              <Camera className="h-4 w-4 shrink-0 text-blue-500" />
              <p className="text-xs font-semibold text-gray-900 dark:text-white">
                {scanTitle}
              </p>
            </div>
            <p className="text-[11px] text-gray-600 dark:text-gray-400">
              {scanHelp}
            </p>
            <p className="relative h-4 text-[11px] font-semibold text-gray-900 dark:text-white">
              <span className="scan-tut-c0 absolute left-0">{countZero}</span>
              <span className="scan-tut-c1 absolute left-0">{countOne}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <span className="scan-tut-pick flex min-h-8 items-center justify-center gap-1 rounded-control bg-gray-100 text-xs font-medium text-gray-800 dark:bg-white/10 dark:text-gray-100">
                <ImagePlus className="h-3.5 w-3.5" />
                {pickLabel}
              </span>
              <span className="scan-tut-go flex min-h-8 items-center justify-center gap-1 rounded-control bg-blue-500 text-xs font-medium text-white">
                <Play className="h-3.5 w-3.5" />
                {analyzeLabel}
              </span>
            </div>
          </div>

          <div className="relative h-36">
            <div className="scan-tut-shot absolute inset-0 mx-auto w-full max-w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white p-2 shadow-xs dark:border-white/15 dark:bg-gray-900">
              <p className="mb-1 px-1 text-[11px] font-bold text-gray-900 dark:text-white">
                OO Bank
              </p>
              <div className="space-y-1">
                {PHONE_ROWS.map((row) => (
                  <div
                    key={row.title}
                    className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2 py-1.5 dark:bg-white/5"
                  >
                    <p className="truncate text-[11px] font-semibold text-gray-800 dark:text-gray-100">
                      {row.title}
                    </p>
                    <p className="shrink-0 text-[11px] font-semibold tabular-nums text-gray-800 dark:text-gray-100">
                      {row.amount}
                    </p>
                  </div>
                ))}
              </div>
              <div className="scan-tut-beam pointer-events-none absolute inset-x-0 h-10 bg-linear-to-b from-transparent to-blue-500/50" />
            </div>

            <div className="scan-tut-card absolute inset-0 grid grid-cols-2 content-center gap-x-2 gap-y-1.5 rounded-card border border-gray-200/70 bg-gray-50 p-2.5 dark:border-white/[0.14] dark:bg-white/5">
              <Field label={labels.name} i={0}>
                Everyday Chequing
              </Field>
              <Field label={labels.kind} i={1}>
                {kindLabel}
              </Field>
              <Field label={labels.institution} i={2}>
                OO Bank
              </Field>
              <Field label={labels.currency} i={2}>
                CAD
              </Field>
              <Field label={labels.accountNumber} i={3}>
                <span className="tabular-nums">•••• 4821</span>
              </Field>
              <Field label={labels.balance} i={4}>
                <span className="tabular-nums">$1,250.00</span>
              </Field>
            </div>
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

      <div className="flex items-center gap-2">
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
      </div>
    </section>
  );
}
