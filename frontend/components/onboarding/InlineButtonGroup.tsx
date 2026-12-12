"use client";

import { cn } from "@/lib/utils";

function preferredScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return "auto";
  }
  return "smooth";
}

/**
 * Scroll just enough so a newly revealed panel clears the fixed OnboardingFooter
 * (~96px tall at the bottom of the viewport) without jarring jumps.
 */
export function scrollPanelAboveFooter(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  requestAnimationFrame(() => {
    const rect = el.getBoundingClientRect();
    const safeBottom = window.innerHeight - 96;
    const behavior = preferredScrollBehavior();
    if (rect.bottom > safeBottom) {
      window.scrollBy({ top: rect.bottom - safeBottom + 12, behavior });
    } else if (rect.top < 16) {
      el.scrollIntoView({ behavior, block: "nearest" });
    }
  });
}

/** Smoothly bring an onboarding item card into view (after adding or quick-tapping). */
export function scrollCardIntoView(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  el.scrollIntoView({ behavior: preferredScrollBehavior(), block: "center" });
}

export interface ButtonPickerOption {
  value: string;
  label: string;
}

interface InlineButtonGroupProps {
  value: string | null;
  options: ButtonPickerOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  columns?: 2 | 3;
  disabled?: boolean;
}

/** Direct inline button grid for onboarding options (no dropdown box). */
export default function InlineButtonGroup({
  value,
  options,
  onChange,
  ariaLabel,
  columns = 2,
  disabled = false,
}: InlineButtonGroupProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "grid gap-1.5",
        columns === 3 ? "grid-cols-3" : "grid-cols-2"
      )}
    >
      {options.map((opt) => {
        const isSelected = value !== null && value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            aria-pressed={isSelected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "pressable btn-raised flex min-h-11 items-center justify-center gap-1 rounded-control border px-2.5 py-2 text-center text-xs font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50",
              isSelected
                ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/40 dark:bg-blue-500"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            )}
          >
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
