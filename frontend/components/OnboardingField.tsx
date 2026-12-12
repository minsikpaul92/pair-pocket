"use client";

interface Props {
  label: string;
  children: React.ReactNode;
  className?: string;
  /** Optional trailing control aligned on the same row as the label (e.g., delete icon). */
  action?: React.ReactNode;
  /** Render a div wrapper instead of <label> when children contain buttons/pickers. */
  asDiv?: boolean;
}

/** Small top-left label above an onboarding input. */
export default function OnboardingField({
  label,
  children,
  className = "",
  action,
  asDiv = false,
}: Props) {
  if (action || asDiv) {
    return (
      <div className={`block space-y-1 min-w-0 ${className}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="block text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap truncate">
            {label}
          </span>
          {action}
        </div>
        {children}
      </div>
    );
  }

  return (
    <label className={`block space-y-1 min-w-0 ${className}`}>
      <span className="block text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap truncate">
        {label}
      </span>
      {children}
    </label>
  );
}
