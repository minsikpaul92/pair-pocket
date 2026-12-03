"use client";

import { Repeat, X } from "lucide-react";
import { useTranslations } from "next-intl";

interface Props {
  count: number;
  onStart: () => void;
  onDismiss: () => void;
}

/** Asks whether just-saved subscription entries should also repeat from Fixed expenses. */
export default function SubscriptionOffer({ count, onStart, onDismiss }: Props) {
  const t = useTranslations("subscriptionOffer");
  return (
    <div className="fixed inset-x-4 bottom-[calc(var(--mobile-nav-clearance)+0.75rem)] z-[120] mx-auto max-w-md rounded-card border border-blue-100 bg-white p-4 shadow-xl dark:border-blue-900/50 dark:bg-gray-900 md:bottom-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control-sm bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
          <Repeat className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-gray-900 dark:text-white">
            {t("title", { count })}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t("hint")}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onStart}
              className="pressable rounded-control bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t("register")}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="pressable rounded-control bg-gray-100 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              {t("notNow")}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("notNow")}
          className="pressable shrink-0 rounded-control-sm p-1.5 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
