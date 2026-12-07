"use client";

import { Compass, X } from "lucide-react";
import { useTranslations } from "next-intl";

interface Props {
  onStart: () => void;
  onDismiss: () => void;
}

/** One-time non-blocking offer card shown after onboarding completes. */
export default function TutorialOfferCard({ onStart, onDismiss }: Props) {
  const t = useTranslations("tutorial.offer");

  return (
    <div
      role="region"
      aria-label={t("title")}
      className="fixed inset-x-4 bottom-[calc(var(--mobile-nav-clearance)+0.75rem)] z-[115] mx-auto max-w-md rounded-card border border-gray-200/90 bg-white p-4 shadow-xl dark:border-white/[0.14] dark:bg-gray-900 md:bottom-6"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300"
        >
          <Compass className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold tracking-tight text-gray-900 dark:text-white">
            {t("title")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
            {t("body")}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onStart}
              className="pressable inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {t("start")}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="pressable inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-gray-100 px-4 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-200 active:bg-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-white/[0.08] dark:text-gray-200 dark:hover:bg-white/[0.14]"
            >
              {t("notNow")}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("notNow")}
          title={t("notNow")}
          className="pressable -mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
