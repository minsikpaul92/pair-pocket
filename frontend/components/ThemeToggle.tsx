"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "pairpocket_theme";
// Each tap moves to the next mode: light, dark, then follow the system.
const NEXT_THEME: Record<Theme, Theme> = {
  light: "dark",
  dark: "system",
  system: "light",
};

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

interface ThemeToggleProps {
  /** Use capsule pill styling inside the Liquid Glass header utility pill. */
  pill?: boolean;
  /** Render as a circular tactile button (e.g. beside the mobile profile avatar). */
  round?: boolean;
}

export default function ThemeToggle({ pill = false, round = false }: ThemeToggleProps) {
  const t = useTranslations("common");
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    setTheme(readStoredTheme());
  }, []);

  // Apply the choice, and keep following the system while in system mode.
  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  function cycleTheme() {
    const next = NEXT_THEME[theme];
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable: the choice lasts until the page reloads */
    }
  }

  const label = `${t("theme")}: ${t(
    theme === "light" ? "themeLight" : theme === "dark" ? "themeDark" : "themeSystem"
  )}`;
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className={
        pill
          ? "pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-pill text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
          : `pressable btn-raised flex h-9 w-9 shrink-0 items-center justify-center ${round ? "rounded-full" : "rounded-control"} border border-gray-200/80 dark:border-white/[0.14] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500`
      }
      aria-label={label}
      title={label}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}
