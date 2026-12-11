"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Mail,
  Send,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";

import DayPicker from "@/components/DayPicker";
import OnboardingField from "@/components/OnboardingField";
import type { AppLocale } from "@/i18n/locales";
import {
  createInvitation,
  fetchInvitationMe,
  revokePendingInvitation,
  type InvitationMe,
} from "@/lib/api";
import { dayKey } from "@/lib/date";
import { translateError } from "@/lib/errors";

import OnboardingFooter from "./OnboardingFooter";
import {
  ONBOARDING_CARD_CLASS,
  ONBOARDING_INPUT_CLASS,
  ONBOARDING_PRIMARY_BTN_CLASS,
  ONBOARDING_SECONDARY_BTN_CLASS,
  parseDayKey,
  todayDate,
} from "./types";

interface Props {
  locale: AppLocale;
  saving: boolean;
  sharedStartDate: string | null;
  onBack: () => void;
  onFinish: () => void;
}

export default function StepPartner({
  locale,
  saving,
  sharedStartDate,
  onBack,
  onFinish,
}: Props) {
  const t = useTranslations("onboarding");
  const tInvite = useTranslations("invite");
  const tErrors = useTranslations("errors");

  const [status, setStatus] = useState<InvitationMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [sharedStart, setSharedStart] = useState<Date>(() =>
    parseDayKey(sharedStartDate) ?? todayDate()
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const applyStatus = useCallback((me: InvitationMe) => {
    setStatus(me);
    if (me.pending_invite?.accept_url) {
      setManualUrl(me.pending_invite.accept_url);
    } else if (!me.pending_invite) {
      setManualUrl(null);
    }
    if (me.pending_invite?.shared_ledger_start_date) {
      const parsed = parseDayKey(me.pending_invite.shared_ledger_start_date);
      if (parsed) setSharedStart(parsed);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setLoadFailed(false);
    try {
      const me = await fetchInvitationMe();
      applyStatus(me);
    } catch {
      setLoadFailed(true);
    }
  }, [applyStatus]);

  useEffect(() => {
    let active = true;
    fetchInvitationMe()
      .then((me) => {
        if (!active) return;
        applyStatus(me);
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyStatus]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setCopied(false);
    try {
      const created = await createInvitation(trimmed, dayKey(sharedStart));
      if (created.email_sent) {
        setSuccess(tInvite("sent"));
        setManualUrl(created.accept_url ?? null);
      } else {
        setSuccess(tInvite("sentManual"));
        setManualUrl(created.accept_url ?? null);
      }
      setEmail("");
      await refreshStatus();
    } catch (err) {
      setError(translateError(err, tErrors, "createInvitation"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke() {
    if (!window.confirm(tInvite("revokeConfirm"))) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setCopied(false);
    try {
      await revokePendingInvitation();
      setSuccess(tInvite("revoked"));
      setManualUrl(null);
      await refreshStatus();
    } catch (err) {
      setError(translateError(err, tErrors, "revokePendingInvitation"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopy() {
    const link = manualUrl || status?.pending_invite?.accept_url;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const isLinked = Boolean(status?.partner || status?.shared_group_id);
  const pendingInvite = status?.pending_invite ?? null;
  const inviteLink = manualUrl || pendingInvite?.accept_url || null;
  const hasTypedEmail = email.trim().length > 0;
  const busy = saving || submitting;

  return (
    <section className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 pb-4">
        <div className={`${ONBOARDING_CARD_CLASS} space-y-2`}>
        <div className="flex items-center gap-2">
          <Users
            className="h-5 w-5 shrink-0 text-blue-500"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("partnerTitle")}
          </h2>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t("partnerSubtitle")}
        </p>
      </div>

      {loading ? (
        <div className={`${ONBOARDING_CARD_CLASS} space-y-3`}>
          <div className="h-5 w-36 animate-pulse rounded-sm bg-gray-100 dark:bg-gray-700/70" />
          <div className="h-16 animate-pulse rounded-control bg-gray-100 dark:bg-gray-700/70" />
          <div className="h-11 animate-pulse rounded-control bg-gray-100 dark:bg-gray-700/70" />
        </div>
      ) : isLinked ? (
        <div className={`${ONBOARDING_CARD_CLASS} space-y-4`}>
          <div className="flex items-center gap-2 text-sm font-semibold text-green-700 dark:text-green-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("partnerConnectedTitle")}</span>
          </div>
          {status?.partner && (
            <div className="flex items-center gap-3 rounded-control border border-gray-200/70 dark:border-white/[0.14] bg-gray-50 dark:bg-gray-900/60 px-4 py-3">
              {status.partner.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={status.partner.picture}
                  alt={status.partner.name}
                  className="h-10 w-10 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-500/20 shrink-0 text-sm font-semibold text-blue-700 dark:text-blue-300">
                  {status.partner.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {status.partner.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {status.partner.email}
                </p>
              </div>
            </div>
          )}
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t("partnerConnectedHelp")}
          </p>
        </div>
      ) : pendingInvite ? (
        <div className={`${ONBOARDING_CARD_CLASS} space-y-4`}>
          <div className="rounded-control border border-blue-200/80 dark:border-blue-400/25 bg-blue-50/80 dark:bg-blue-950/40 px-4 py-3.5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-200">
              <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t("partnerPendingTitle")}</span>
            </div>
            <p className="text-sm text-blue-800 dark:text-blue-200">
              {tInvite("pending", { email: pendingInvite.invitee_email })}
            </p>
            {pendingInvite.shared_ledger_start_date && (
              <p className="text-xs text-blue-700 dark:text-blue-300 tabular-nums">
                {tInvite("sharedStartDateLabel")}:{" "}
                {pendingInvite.shared_ledger_start_date}
              </p>
            )}
          </div>

          {inviteLink && (
            <div className="space-y-2">
              <p className="text-xs break-all rounded-control border border-gray-200/70 dark:border-white/[0.14] bg-gray-50 dark:bg-gray-900/60 px-3 py-2 text-gray-600 dark:text-gray-300">
                {inviteLink}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {inviteLink && (
              <button
                type="button"
                onClick={handleCopy}
                disabled={busy}
                className={`flex-1 ${ONBOARDING_SECONDARY_BTN_CLASS}`}
              >
                {copied ? (
                  <Check
                    className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                {copied ? tInvite("copied") : tInvite("copyLink")}
              </button>
            )}
            <button
              type="button"
              onClick={handleRevoke}
              disabled={busy}
              className="pressable inline-flex min-h-12 items-center justify-center rounded-control border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100/80 dark:hover:bg-red-950/50 disabled:opacity-50 px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
            >
              {tInvite("revoke")}
            </button>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("partnerPendingHelp")}
          </p>
        </div>
      ) : (
        <div className={`${ONBOARDING_CARD_CLASS} space-y-4`}>
          {loadFailed && (
            <p className="rounded-control border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {t("partnerLoadError")}
            </p>
          )}
          <form onSubmit={handleInvite} className="space-y-3.5">
            <OnboardingField label={tInvite("emailLabel")}>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={tInvite("emailPlaceholder")}
                className={ONBOARDING_INPUT_CLASS}
                disabled={busy}
              />
            </OnboardingField>

            <div className="space-y-1.5">
              <OnboardingField label={tInvite("sharedStartDateLabel")}>
                <DayPicker
                  value={sharedStart}
                  onChange={setSharedStart}
                  locale={locale}
                />
              </OnboardingField>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {tInvite("sharedStartDateHelp")}
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || !hasTypedEmail}
              className={`w-full ${
                hasTypedEmail
                  ? ONBOARDING_PRIMARY_BTN_CLASS
                  : ONBOARDING_SECONDARY_BTN_CLASS
              }`}
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              {submitting ? tInvite("sending") : tInvite("send")}
            </button>
          </form>
        </div>
      )}

      {error && (
        <p
          className="rounded-control border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-400 whitespace-pre-wrap"
          role="alert"
        >
          {error}
        </p>
      )}
      {success && (
        <p className="text-sm font-medium text-blue-600 dark:text-blue-400 px-1">
          {success}
        </p>
      )}
      </div>

      <OnboardingFooter>
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className={`shrink-0 ${ONBOARDING_SECONDARY_BTN_CLASS} px-3.5`}
          aria-label={t("back")}
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{t("back")}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onFinish}
          className={`flex-1 ${
            !isLinked && !pendingInvite && hasTypedEmail
              ? ONBOARDING_SECONDARY_BTN_CLASS
              : ONBOARDING_PRIMARY_BTN_CLASS
          }`}
        >
          {saving
            ? t("saving")
            : isLinked || pendingInvite
              ? t("partnerFinish")
              : t("skipFinish")}
        </button>
      </OnboardingFooter>
    </section>
  );
}
