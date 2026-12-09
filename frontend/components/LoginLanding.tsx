"use client";

import { HandCoins, Users, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import LocaleToggle from "@/components/LocaleToggle";
import { Link } from "@/i18n/navigation";
import { loginUrl, startGuest } from "@/lib/api";
import { translateError } from "@/lib/errors";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

const VALUE_CARDS = [
  { key: "valueShared", Icon: Wallet },
  { key: "valuePartner", Icon: Users },
  { key: "valueSettle", Icon: HandCoins },
] as const;

export default function LoginLanding() {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [starting, setStarting] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);

  async function handleGuest() {
    setStarting(true);
    setGuestError(null);
    try {
      await startGuest(locale);
      window.location.reload();
    } catch (err) {
      setGuestError(translateError(err, tErrors));
      setStarting(false);
    }
  }

  return (
    <main className="min-h-dvh bg-gray-50 dark:bg-black">
      <header className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-200/50 dark:border-gray-800/50 sticky top-0 z-50 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-2xl px-5 py-4 flex items-center gap-2">
          <Wallet className="h-6 w-6 text-blue-500" />
          <span className="text-lg font-semibold tracking-tight">
            {tCommon("appName")}
          </span>
          <div className="ml-auto">
            <LocaleToggle forceVisible />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-5 py-8">
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
          {t("tagline")}
        </h1>
        <p className="mt-2 text-base text-gray-700 dark:text-gray-300">
          {t("description")}
        </p>

        <a
          href={loginUrl}
          className="mt-8 w-full flex items-center justify-center gap-3 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#131314] px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-200 shadow-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-900 active:bg-gray-100 dark:active:bg-gray-800"
        >
          <GoogleIcon className="h-5 w-5" />
          {t("loginWithGoogle")}
        </a>
        <button
          type="button"
          onClick={handleGuest}
          disabled={starting}
          className="mt-3 w-full rounded-xl bg-blue-500 px-4 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-600 active:bg-blue-700 disabled:opacity-60"
        >
          {starting ? t("guest.starting") : t("guest.start")}
        </button>
        <p className="mt-2 text-center text-xs text-gray-600 dark:text-gray-400">
          {t.rich("guest.note", {
            terms: (chunks) => (
              <Link href="/terms" target="_blank" className="underline">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/privacy" target="_blank" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
        {guestError && (
          <p className="mt-2 text-center text-sm text-red-500" role="alert">
            {guestError}
          </p>
        )}
        <p className="mt-3 text-center text-sm text-gray-600 dark:text-gray-400">
          {t("setupNote")}
        </p>

        <ul className="mt-8 grid gap-3">
          {VALUE_CARDS.map(({ key, Icon }) => (
            <li
              key={key}
              className="flex items-start gap-3 rounded-2xl bg-white dark:bg-gray-800 p-4 shadow-sm"
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-500" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                  {t(`${key}Title`)}
                </h2>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {t(`${key}Body`)}
                </p>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-6 text-xs text-gray-500 dark:text-gray-400">{t("currencyNote")}</p>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("googleNote")}</p>
      </div>
    </main>
  );
}
