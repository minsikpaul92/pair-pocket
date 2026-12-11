"use client";

import { useLayoutEffect } from "react";

import { applyTheme, readStoredTheme } from "@/lib/theme";

/**
 * Changing the language re-renders the locale layout, and React then rewrites
 * <html class> from the server markup, which drops the "dark" class that the
 * head script added. Mounting here re-applies the saved (or system) theme
 * right after that commit, before the browser paints.
 */
export default function ThemeSync() {
  useLayoutEffect(() => {
    applyTheme(readStoredTheme());
  }, []);
  return null;
}
