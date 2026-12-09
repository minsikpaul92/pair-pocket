"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { guestSignUpUrl } from "@/lib/api";
import { translateError } from "@/lib/errors";

/** Shown while trying the app as a guest; signing up keeps what was entered. */
export default function GuestBanner() {
  const t = useTranslations("guestBanner");
  const tErrors = useTranslations("errors");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignUp() {
    setBusy(true);
    setError(null);
    try {
      window.location.assign(await guestSignUpUrl());
    } catch (err) {
      setError(translateError(err, tErrors));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-2 max-w-3xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-blue-50 px-4 py-3 dark:bg-blue-950/40">
        <p className="min-w-0 flex-1 basis-48 text-sm text-blue-900 dark:text-blue-100">
          {t("message")}
        </p>
        <button
          type="button"
          onClick={handleSignUp}
          disabled={busy}
          className="shrink-0 whitespace-nowrap rounded-xl bg-blue-500 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-600 active:bg-blue-700 disabled:opacity-60"
        >
          {t("signUp")}
        </button>
        {error && (
          <p className="basis-full text-sm text-red-500" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
