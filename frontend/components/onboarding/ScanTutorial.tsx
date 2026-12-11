"use client";

import { Camera, ChevronDown, ChevronLeft, ShieldCheck } from "lucide-react";

import InfoTip from "@/components/InfoTip";

import {
  ONBOARDING_CARD_CLASS,
  ONBOARDING_ITEM_CARD_CLASS,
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
  defaultSpend: string;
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
  backLabel: string;
  startLabel: string;
  onBack: () => void;
  onStart: () => void;
}

const FIELD_BOX =
  "flex min-h-9 items-center rounded-control border border-gray-200 bg-white px-2.5 text-xs text-gray-900 dark:border-white/[0.14] dark:bg-gray-900/60 dark:text-white";

function Field({ label, i, children }: { label: string; i: number; children: React.ReactNode }) {
  return (
    <div data-i={i} className="scan-tut-result space-y-1">
      <p className="text-[11px] text-gray-500 dark:text-gray-400">{label}</p>
      <div className={FIELD_BOX}>{children}</div>
    </div>
  );
}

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
  backLabel,
  startLabel,
  onBack,
  onStart,
}: Props) {
  return (
    <section className="space-y-3">
      <div className={`${ONBOARDING_CARD_CLASS} space-y-4`}>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {title}
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">{body}</p>
        </div>

        <div
          aria-hidden="true"
          className="space-y-2 rounded-card bg-gray-50 p-3 dark:bg-white/5"
        >
          <div className="relative mx-auto w-full max-w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white p-2.5 shadow-xs dark:border-white/15 dark:bg-gray-900">
            <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-gray-200 dark:bg-white/15" />
            <p className="mb-1.5 px-1 text-[11px] font-bold text-gray-900 dark:text-white">
              OO Bank
            </p>
            <div className="space-y-1.5">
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
            <div className="scan-tut-beam pointer-events-none absolute inset-x-0 top-0 h-8 -translate-y-full bg-linear-to-b from-transparent to-blue-500/40" />
            <div className="scan-tut-flash pointer-events-none absolute inset-0 bg-white" />
            <Camera
              className="absolute right-2 top-2 h-3.5 w-3.5 text-gray-400"
              aria-hidden="true"
            />
          </div>

          <ChevronDown
            className="scan-tut-arrow mx-auto h-5 w-5 text-blue-500"
            aria-hidden="true"
          />

          <div className={`${ONBOARDING_ITEM_CARD_CLASS} mx-auto w-full max-w-sm space-y-2.5`}>
            <Field label={labels.name} i={0}>
              Everyday Chequing
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={labels.kind} i={1}>
                {kindLabel}
              </Field>
              <Field label={labels.currency} i={1}>
                CAD
              </Field>
            </div>
            <Field label={labels.institution} i={2}>
              OO Bank
            </Field>
            <Field label={labels.accountNumber} i={3}>
              <span className="tabular-nums">•••• 4821</span>
            </Field>
            <Field label={labels.balance} i={4}>
              <span className="tabular-nums">$1,250.00</span>
            </Field>
            <div
              data-i={5}
              className="scan-tut-result flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300"
            >
              <span className="h-3.5 w-3.5 rounded-sm border border-gray-300 dark:border-white/30" />
              {labels.defaultSpend}
            </div>
          </div>
        </div>

        <ol className="grid grid-cols-3 gap-2 text-center text-xs font-medium text-gray-700 dark:text-gray-300">
          {steps.map((label, i) => (
            <li key={label} data-i={i} className="scan-tut-step space-y-1">
              <span className="mx-auto flex h-6 w-6 items-center justify-center rounded-full bg-blue-500 text-xs font-bold text-white">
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

      <div className="flex items-center gap-2 pt-1">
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
