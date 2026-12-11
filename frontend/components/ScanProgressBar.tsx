/** Percent and a filling bar for a running scan. */
export default function ScanProgressBar({ percent }: { percent: number }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="w-full space-y-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
      >
        <div
          className="h-full rounded-full bg-blue-500 transition-[width] duration-200"
          style={{ width: `${value}%` }}
        />
      </div>
      <p className="text-center text-xs font-semibold tabular-nums text-gray-600 dark:text-gray-300">
        {value}%
      </p>
    </div>
  );
}
