"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Bug, CheckCircle2, Loader2, Send, X } from "lucide-react";

import Segmented from "@/components/ui/segmented";
import { submitFeedback, type FeedbackCategory } from "@/lib/api";
import { translateError } from "@/lib/errors";
import { WHATS_NEW } from "@/lib/whats-new";

interface Props {
  onClose: () => void;
}

export default function FeedbackModal({ onClose }: Props) {
  const t = useTranslations("feedback");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();

  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();
    if (!trimmedTitle || !trimmedMessage) {
      setError(t("required"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitFeedback({
        category,
        title: trimmedTitle,
        message: trimmedMessage,
        app_version: WHATS_NEW[0]?.version,
        locale,
      });
      setSubmitted(true);
    } catch (err) {
      setError(translateError(err, tErrors, "submitFeedback"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[115] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        className="w-full sm:max-w-md rounded-t-sheet sm:rounded-card border border-gray-200/80 dark:border-white/[0.14] bg-white dark:bg-gray-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bug className="h-5 w-5 shrink-0 text-blue-500" aria-hidden="true" />
            <h2
              id="feedback-modal-title"
              className="text-base font-bold text-gray-900 dark:text-white truncate"
            >
              {t("title")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tCommon("close")}
            className="pressable inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-4 py-3 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-gray-900 dark:text-white">
                {t("sentTitle")}
              </p>
              <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                {t("sentBody")}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="pressable w-full min-h-11 rounded-control bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              {tCommon("close")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              {t("description")}
            </p>

            <Segmented<FeedbackCategory>
              size="sm"
              value={category}
              onChange={setCategory}
              ariaLabel={t("categoryLabel")}
              options={[
                { value: "bug", label: t("catBug") },
                { value: "feedback", label: t("catFeedback") },
                { value: "other", label: t("catOther") },
              ]}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="feedback-title"
                className="block text-xs font-medium text-gray-600 dark:text-gray-300"
              >
                {t("titleLabel")}
              </label>
              <input
                id="feedback-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("titlePlaceholder")}
                required
                className="w-full min-h-11 rounded-control border border-gray-200 dark:border-white/[0.14] bg-gray-50/80 dark:bg-gray-800/80 px-3 py-2 text-base sm:text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-blue-500 focus:bg-white dark:focus:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="feedback-message"
                className="block text-xs font-medium text-gray-600 dark:text-gray-300"
              >
                {t("messageLabel")}
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t("messagePlaceholder")}
                required
                className="w-full rounded-control border border-gray-200 dark:border-white/[0.14] bg-gray-50/80 dark:bg-gray-800/80 px-3 py-2.5 text-base sm:text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-blue-500 focus:bg-white dark:focus:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="pressable min-h-11 rounded-control border border-gray-200 dark:border-white/[0.14] px-4 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim() || !message.trim()}
                className="pressable flex-1 min-h-11 inline-flex items-center justify-center gap-1.5 rounded-control bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{submitting ? t("sending") : t("send")}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
