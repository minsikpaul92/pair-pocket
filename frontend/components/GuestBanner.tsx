"use client";

import { useTranslations } from "next-intl";

import { loginUrl } from "@/lib/api";

/** Shown while trying the app as a guest; signing up starts an empty account. */
export default function GuestBanner() {
  const t = useTranslations("guestBanner");

  return (
    <div className="mx-auto mt-2 max-w-3xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-blue-50 px-4 py-3 dark:bg-blue-950/40">
        <p className="min-w-0 flex-1 basis-48 text-sm text-blue-900 dark:text-blue-100">
          {t("message")}
        </p>
        <button
          type="button"
          onClick={() => window.location.assign(loginUrl)}
          className="shrink-0 whitespace-nowrap rounded-xl bg-blue-500 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-600 active:bg-blue-700"
        >
          {t("signUp")}
        </button>
      </div>
    </div>
  );
}
