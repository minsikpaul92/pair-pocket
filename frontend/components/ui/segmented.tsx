"use client";

interface SegmentedProps<T extends string> {
  value: T | "";
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  /** "sm" for dense spots such as inside a card. */
  size?: "md" | "sm";
}

/** A few short choices as separate buttons. Use Dropdown for longer lists. */
export default function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  size = "md",
}: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={size === "sm" ? "inline-flex gap-1" : "flex gap-2"}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`pressable btn-raised whitespace-nowrap border font-semibold ${size === "sm" ? "h-7 rounded-control-sm px-2 text-xs" : "h-12 flex-1 rounded-control px-2 text-sm"} disabled:cursor-not-allowed ${
            value === o.value
              ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/35 dark:bg-blue-500"
              : "border-gray-200 bg-white text-gray-600 enabled:hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:enabled:hover:bg-gray-700"
          } ${disabled && value !== o.value ? "opacity-50" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
