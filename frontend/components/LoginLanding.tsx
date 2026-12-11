"use client";

import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  Globe,
  ReceiptText,
  ScanLine,
  User,
  Users,
  Wallet,
} from "lucide-react";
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
  { key: "valueScan", Icon: ScanLine },
  { key: "valuePartner", Icon: Users },
  { key: "valueCurrency", Icon: Globe },
] as const;

type ValueKey = (typeof VALUE_CARDS)[number]["key"];

export default function LoginLanding() {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [starting, setStarting] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<ValueKey | null>(null);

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
    <main className="flex min-h-dvh flex-col bg-gray-50 dark:bg-black">
      <header className="sticky top-0 z-50 border-b border-gray-200/50 bg-white/80 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-gray-800/50 dark:bg-gray-900/80">
        <div className="mx-auto flex max-w-md items-center gap-2 px-5 py-3">
          <Wallet className="h-6 w-6 text-blue-500" />
          <span className="text-lg font-semibold tracking-tight">
            {tCommon("appName")}
          </span>
          <div className="ml-auto">
            <LocaleToggle forceVisible />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-5 pb-[max(env(safe-area-inset-bottom),1rem)]">
        <div>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-gray-900 dark:text-white">
            {t("tagline")}
          </h1>
          <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">
            {t("description")}
          </p>
        </div>

        <ul className="mt-4 divide-y divide-gray-100 rounded-2xl border border-gray-200/70 bg-white shadow-xs dark:divide-white/8 dark:border-white/[0.1] dark:bg-gray-900/60">
          {VALUE_CARDS.map(({ key, Icon }) => {
            const isOpen = openKey === key;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors active:bg-gray-50 dark:active:bg-white/[0.03]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-500 dark:bg-blue-500/15 dark:text-blue-400">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {t(`${key}Title`)}
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {t(`${key}Body`)}
                    </p>
                  </div>
                  <ChevronDown
                    className={`ml-auto h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-blue-500" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <div
                  aria-hidden="true"
                  className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                    isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className={`px-4 pb-3.5 ${isOpen ? "landing-demo-active" : ""}`}>
                      <div className="h-[156px] rounded-xl border border-gray-200/70 bg-gray-50/90 p-3 dark:border-white/10 dark:bg-white/[0.04]">
                        {key === "valueScan" && (
                          <div className="grid h-full grid-cols-[1fr_auto_1.15fr] items-stretch gap-2">
                            <div className="relative flex flex-col justify-between overflow-hidden rounded-lg border border-gray-200/80 bg-white px-2.5 py-2 dark:border-white/10 dark:bg-gray-900">
                              <div className="flex items-center gap-1 border-b border-dashed border-gray-200 pb-1 text-[10px] font-bold tracking-wider text-gray-500 dark:border-white/10 dark:text-gray-400">
                                <ReceiptText className="h-3 w-3 shrink-0" />
                                <span>{t("demo.receiptTitle")}</span>
                              </div>
                              <div className="space-y-1 py-1 text-[11px] text-gray-600 dark:text-gray-300">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate">{t("demo.receiptItem")}</span>
                                  <span className="shrink-0 tabular-nums">$5.50</span>
                                </div>
                                <div className="flex items-center justify-between gap-1 text-[10px] text-gray-400 dark:text-gray-500">
                                  <span className="truncate">{t("demo.receiptTax")}</span>
                                  <span className="shrink-0 tabular-nums">$1.00</span>
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-1 border-t border-dashed border-gray-200 pt-1 text-xs font-bold text-gray-900 dark:border-white/10 dark:text-white">
                                <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                                  {t("demo.receiptTotal")}
                                </span>
                                <span className="tabular-nums">$6.50</span>
                              </div>
                              <div className="landing-scan-beam pointer-events-none absolute inset-x-0 h-6 bg-linear-to-b from-transparent to-blue-500/45" />
                            </div>
                            <ArrowRight className="landing-scan-arrow h-4 w-4 shrink-0 self-center text-blue-500" />
                            <div className="flex flex-col justify-between rounded-lg border border-blue-200/70 bg-white px-2.5 py-2 dark:border-blue-400/25 dark:bg-gray-900">
                              <div className="landing-scan-f1 flex items-center justify-between gap-1.5">
                                <span className="text-[10px] text-gray-400 dark:text-gray-500">
                                  {t("demo.fieldCategory")}
                                </span>
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                                  {t("demo.scanCategory")}
                                </span>
                              </div>
                              <div className="landing-scan-f2 flex items-center justify-between gap-1.5">
                                <span className="text-[10px] text-gray-400 dark:text-gray-500">
                                  {t("demo.fieldSubCategory")}
                                </span>
                                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-700 dark:bg-white/10 dark:text-gray-200">
                                  {t("demo.scanSubCategory")}
                                </span>
                              </div>
                              <div className="landing-scan-f3 space-y-0.5 border-t border-gray-100 pt-1.5 dark:border-white/8">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[10px] text-gray-400 dark:text-gray-500">
                                    {t("demo.fieldMerchant")}
                                  </span>
                                  <span className="truncate text-[11px] font-semibold text-gray-800 dark:text-gray-100">
                                    {t("demo.scanMerchant")}
                                  </span>
                                </div>
                                <p className="text-right text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                                  -$6.50
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {key === "valuePartner" && (
                          <div className="flex h-full flex-col gap-2.5">
                            <div className="relative grid w-32 grid-cols-2 rounded-lg bg-gray-200/75 p-0.5 text-[11px] font-semibold dark:bg-white/10">
                              <span className="landing-partner-pill pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-white shadow-xs dark:bg-gray-800" />
                              <span className="relative z-10 py-0.5 text-center text-gray-700 dark:text-gray-200">
                                {t("demo.partnerPersonal")}
                              </span>
                              <span className="relative z-10 py-0.5 text-center text-blue-600 dark:text-blue-400">
                                {t("demo.partnerShared")}
                              </span>
                            </div>
                            <div className="relative grid flex-1 items-center">
                              <div className="landing-partner-personal col-start-1 row-start-1 flex flex-col gap-2">
                                <div className="landing-partner-p1 flex items-center justify-between gap-2 rounded-lg border border-gray-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-gray-900">
                                  <span className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-100">
                                    <User className="h-3.5 w-3.5 text-gray-400" />
                                    {t("demo.personalItem1")}
                                  </span>
                                  <span className="text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                                    -$14.50
                                  </span>
                                </div>
                                <div className="landing-partner-p2 flex items-center justify-between gap-2 rounded-lg border border-gray-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-gray-900">
                                  <span className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-100">
                                    <User className="h-3.5 w-3.5 text-gray-400" />
                                    {t("demo.personalItem2")}
                                  </span>
                                  <span className="text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                                    -$5.50
                                  </span>
                                </div>
                              </div>

                              <div className="landing-partner-shared col-start-1 row-start-1 flex flex-col gap-2">
                                <div className="landing-partner-s1 flex items-center justify-between gap-2 rounded-lg border border-blue-200/70 bg-white px-3 py-2 dark:border-blue-400/25 dark:bg-gray-900">
                                  <span className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-100">
                                    <Users className="h-3.5 w-3.5 text-blue-500" />
                                    {t("demo.sharedItem1")}
                                  </span>
                                  <span className="text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                                    -$1,800.00
                                  </span>
                                </div>
                                <div className="landing-partner-s2 flex items-center justify-between gap-2 rounded-lg border border-blue-200/70 bg-white px-3 py-2 dark:border-blue-400/25 dark:bg-gray-900">
                                  <span className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-100">
                                    <Users className="h-3.5 w-3.5 text-blue-500" />
                                    {t("demo.sharedItem2")}
                                  </span>
                                  <span className="text-xs font-bold tabular-nums text-gray-900 dark:text-white">
                                    -$124.00
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {key === "valueCurrency" && (
                          <div className="flex h-full flex-col gap-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                              <span className="landing-cur-chip-ca rounded-full px-2.5 py-0.5">
                                CAD
                              </span>
                              <span className="landing-cur-chip-kr rounded-full px-2.5 py-0.5">
                                KRW
                              </span>
                              <span className="landing-cur-chip-all rounded-full px-2.5 py-0.5">
                                {t("demo.currencyAll")}
                              </span>
                            </div>
                            <div className="relative grid flex-1 items-stretch">
                              <div className="landing-cur-panel-ca col-start-1 row-start-1 flex flex-col justify-between rounded-lg border border-gray-200/80 bg-white p-3 dark:border-white/10 dark:bg-gray-900">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                                    {t("demo.currencyCanada")}
                                  </span>
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
                                    CAD
                                  </span>
                                </div>
                                <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                                  $1,250.00
                                </p>
                              </div>

                              <div className="landing-cur-panel-kr col-start-1 row-start-1 flex flex-col justify-between rounded-lg border border-gray-200/80 bg-white p-3 dark:border-white/10 dark:bg-gray-900">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                                    {t("demo.currencyKorea")}
                                  </span>
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
                                    KRW
                                  </span>
                                </div>
                                <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                                  ₩1,000,000
                                </p>
                              </div>

                              <div className="landing-cur-panel-all col-start-1 row-start-1 flex flex-col justify-between rounded-lg border border-blue-200/70 bg-white px-3 py-2.5 dark:border-blue-400/25 dark:bg-gray-900">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                                    <ArrowLeftRight className="h-3 w-3" />
                                    {t("demo.currencyCombined")}
                                  </span>
                                  <span className="truncate text-[10px] tabular-nums text-gray-400 dark:text-gray-500">
                                    1 CAD = ₩925
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div className="rounded-md bg-gray-50 px-2.5 py-1.5 dark:bg-white/[0.04]">
                                    <span className="block text-[10px] text-gray-400 dark:text-gray-500">
                                      {t("demo.currencyInCad")}
                                    </span>
                                    <span className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                                      $2,331.08
                                    </span>
                                  </div>
                                  <div className="rounded-md bg-gray-50 px-2.5 py-1.5 dark:bg-white/[0.04]">
                                    <span className="block text-[10px] text-gray-400 dark:text-gray-500">
                                      {t("demo.currencyInKrw")}
                                    </span>
                                    <span className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                                      ₩2,156,250
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto pt-4">
          <a
            href={loginUrl}
            className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-xs transition-colors hover:bg-gray-50 active:bg-gray-100 dark:border-gray-700 dark:bg-[#131314] dark:text-gray-200 dark:hover:bg-gray-900 dark:active:bg-gray-800"
          >
            <GoogleIcon className="h-5 w-5" />
            {t("loginWithGoogle")}
          </a>
          <button
            type="button"
            onClick={handleGuest}
            disabled={starting}
            className="mt-2.5 min-h-12 w-full rounded-xl bg-blue-500 px-4 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-600 active:bg-blue-700 disabled:opacity-60"
          >
            {starting ? t("guest.starting") : t("guest.start")}
          </button>
          {guestError && (
            <p className="mt-2 text-center text-sm text-red-500" role="alert">
              {guestError}
            </p>
          )}
          <p className="mt-3 text-center text-[11px] text-gray-400 dark:text-gray-500">
            {t.rich("guest.note", {
              terms: (chunks) => (
                <Link href="/terms" className="underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      </div>
    </main>
  );
}
