"use client";

import { useId, type CSSProperties, type Ref } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronLeft, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * "float": next to the target (640px and wider). "sheet-bottom": docked to the
 * bottom edge. "sheet-lifted": the same sheet raised above a low target; the
 * overlay sets its `bottom`.
 */
export type TourCardLayout = "float" | "sheet-bottom" | "sheet-lifted";

interface Props {
  title: string;
  body: string;
  stepIndex: number;
  total: number;
  /** The target was not found: offer "Skip this step" instead of Next. */
  missing: boolean;
  showNext: boolean;
  /** True when the tour was launched from Settings/What's New and exits back there. */
  hasReturnTo?: boolean;
  layout: TourCardLayout;
  style?: CSSProperties;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onExit: () => void;
  ref?: Ref<HTMLDivElement>;
}

const BUTTON =
  "pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-control px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
const SECONDARY =
  "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:bg-gray-100 dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.1]";
const QUIET =
  "text-gray-600 hover:bg-gray-100 active:bg-gray-200 dark:text-gray-300 dark:hover:bg-white/[0.08] dark:active:bg-white/[0.12]";
const PRIMARY =
  "bg-blue-600 text-white shadow-sm hover:bg-blue-700 active:bg-blue-800";

/** The note shown next to the highlighted control. */
export default function TourCard({
  title,
  body,
  stepIndex,
  total,
  missing,
  showNext,
  hasReturnTo = false,
  layout,
  style,
  onNext,
  onBack,
  onSkip,
  onExit,
  ref,
}: Props) {
  const t = useTranslations("tutorial.common");
  const titleId = useId();
  const bodyId = useId();
  const isLast = stepIndex === total - 1;
  const progressPct = total > 0 ? Math.round(((stepIndex + 1) / total) * 100) : 0;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      tabIndex={-1}
      style={style}
      className={cn(
        "pointer-events-auto fixed border border-gray-200/90 bg-white text-left shadow-2xl outline-none dark:border-white/[0.14] dark:bg-gray-900",
        layout === "float" && "w-[348px] max-w-[calc(100vw-24px)] rounded-card p-4",
        layout === "sheet-bottom" &&
          "inset-x-0 bottom-0 rounded-t-sheet border-b-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]",
        layout === "sheet-lifted" && "inset-x-3 rounded-card px-4 pt-3.5 pb-4"
      )}
    >
      <div className="flex items-start gap-2">
        {hasReturnTo && (
          <button
            type="button"
            onClick={onExit}
            aria-label={t("exit")}
            title={t("exit")}
            className="pressable -ml-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1 pt-0.5" aria-live="polite" aria-atomic="true">
          <div className="flex items-center gap-2.5">
            <p className="shrink-0 text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400">
              {t("stepOf", { current: stepIndex + 1, total })}
            </p>
            <div
              aria-hidden="true"
              className="h-1 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.1]"
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-[width] duration-200 dark:bg-blue-400"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
          <h2
            id={titleId}
            className="mt-2 text-base font-bold tracking-tight text-gray-900 dark:text-white"
          >
            {title}
          </h2>
          <p id={bodyId} className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            {body}
          </p>
          {missing && (
            <p className="mt-2 text-sm leading-relaxed text-amber-700 dark:text-amber-300">
              {t("notFound")}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onExit}
          aria-label={t("exit")}
          title={t("exit")}
          className="pressable -mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <div className="flex shrink-0 items-center gap-1.5">
          {stepIndex > 0 ? (
            <button type="button" onClick={onBack} className={cn(BUTTON, SECONDARY)}>
              <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t("back")}</span>
            </button>
          ) : hasReturnTo ? (
            <button type="button" onClick={onExit} className={cn(BUTTON, SECONDARY)}>
              <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t("back")}</span>
            </button>
          ) : null}
        </div>
        <div className="ml-auto flex shrink-0 items-center justify-end gap-1.5">
          {missing ? (
            <button type="button" onClick={onSkip} className={cn(BUTTON, PRIMARY)}>
              {t("skipStep")}
            </button>
          ) : (
            <>
              {(!isLast || !showNext) && (
                <button type="button" onClick={onSkip} className={cn(BUTTON, QUIET)}>
                  {t("skip")}
                </button>
              )}
              {showNext && (
                <button type="button" onClick={onNext} className={cn(BUTTON, PRIMARY)}>
                  {isLast ? t("done") : t("next")}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
