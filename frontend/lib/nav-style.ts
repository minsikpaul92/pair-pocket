"use client";

import { useSyncExternalStore } from "react";

export type NavStyle = "glass" | "classic";

export const NAV_STYLE_KEY = "pairpocket.navStyle";
export const NAV_STYLE_EVENT = "pairpocket:nav-style-change";

export function readNavStyle(): NavStyle {
  if (typeof window === "undefined") return "glass";
  try {
    return window.localStorage.getItem(NAV_STYLE_KEY) === "classic"
      ? "classic"
      : "glass";
  } catch {
    return "glass";
  }
}

export function applyNavStyle(style: NavStyle): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.navStyle = style;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(NAV_STYLE_KEY, style);
    } catch {
      // Storage may be unavailable in private browsing modes.
    }
    window.dispatchEvent(new CustomEvent<NavStyle>(NAV_STYLE_EVENT, { detail: style }));
  }
}

function subscribeNavStyle(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === NAV_STYLE_KEY) listener();
  };
  window.addEventListener(NAV_STYLE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(NAV_STYLE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useNavStyle(): [NavStyle, (next: NavStyle) => void] {
  const style = useSyncExternalStore<NavStyle>(
    subscribeNavStyle,
    readNavStyle,
    () => "glass"
  );
  return [style, applyNavStyle];
}
