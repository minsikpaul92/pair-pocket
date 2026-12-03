"use client";

import { useSyncExternalStore } from "react";

export type CategoryPickerMode = "dropdown" | "buttons";

export const CATEGORY_PICKER_MODE_KEY = "pairpocket.categoryPickerMode";
export const CATEGORY_PICKER_MODE_EVENT = "pairpocket:category-picker-mode-change";

export function isCategoryPickerMode(value: unknown): value is CategoryPickerMode {
  return value === "dropdown" || value === "buttons";
}

export function readCategoryPickerMode(): CategoryPickerMode {
  if (typeof window === "undefined") return "dropdown";
  try {
    return window.localStorage.getItem(CATEGORY_PICKER_MODE_KEY) === "buttons"
      ? "buttons"
      : "dropdown";
  } catch {
    return "dropdown";
  }
}

export function hasCachedCategoryPickerMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return isCategoryPickerMode(window.localStorage.getItem(CATEGORY_PICKER_MODE_KEY));
  } catch {
    return false;
  }
}

export function cacheCategoryPickerMode(mode: CategoryPickerMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CATEGORY_PICKER_MODE_KEY, mode);
  } catch {
    // Storage may be unavailable in private browsing modes.
  }
  window.dispatchEvent(
    new CustomEvent<CategoryPickerMode>(CATEGORY_PICKER_MODE_EVENT, { detail: mode })
  );
}

function subscribeCategoryPickerMode(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === CATEGORY_PICKER_MODE_KEY) listener();
  };
  window.addEventListener(CATEGORY_PICKER_MODE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CATEGORY_PICKER_MODE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCategoryPickerMode(): CategoryPickerMode {
  return useSyncExternalStore<CategoryPickerMode>(
    subscribeCategoryPickerMode,
    readCategoryPickerMode,
    () => "dropdown"
  );
}
