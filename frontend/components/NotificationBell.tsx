"use client";

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";

interface Props {
  count: number;
  /** Small dot for something new that is not an unread alert (What's New). */
  dot?: boolean;
  active: boolean;
  onClick: () => void;
  /** Use capsule pill styling inside the mobile Liquid Glass header. */
  pill?: boolean;
  dataTour?: string;
}

export default function NotificationBell({
  count,
  dot = false,
  active,
  onClick,
  pill = false,
  dataTour,
}: Props) {
  const t = useTranslations("notifications");
  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      aria-label={t("open")}
      aria-pressed={active}
      className={`pressable relative flex shrink-0 items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
        pill
          ? "h-10 w-10 rounded-pill"
          : "h-11 w-11 md:h-9 md:w-9 rounded-control"
      } ${
        active
          ? "bg-blue-500 text-white"
          : "text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white"
      }`}
    >
      <Bell className="h-5 w-5" />
      {count > 0 && (
        <span
          className={`absolute flex h-4 min-w-4 items-center justify-center whitespace-nowrap rounded-full bg-red-500 px-1 text-xs font-bold leading-none tabular-nums text-white ${
            pill ? "right-0.5 top-0.5" : "right-0.5 top-0.5 md:-right-1 md:-top-1"
          }`}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
      {count === 0 && dot && (
        <span
          aria-hidden
          className={`absolute h-2 w-2 rounded-full bg-red-500 ${
            pill ? "right-2 top-2" : "right-2 top-2 md:right-1 md:top-1"
          }`}
        />
      )}
    </button>
  );
}
