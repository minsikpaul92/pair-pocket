import type { TutorialModuleId, TutorialProgress } from "@/lib/api";

import { TUTORIAL_MODULE_IDS } from "./steps";

const TUTORIAL_PROGRESS_KEY = "pairpocket.tutorialProgress";

const VALID_MODULE_IDS = new Set<string>(TUTORIAL_MODULE_IDS);

export const DEFAULT_TUTORIAL_PROGRESS: TutorialProgress = {
  completed: [],
  dismissed: false,
  offer_shown: false,
  whats_new_done: [],
};

function uniqueValidModules(list: unknown): TutorialModuleId[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<TutorialModuleId>();
  const out: TutorialModuleId[] = [];
  for (const item of list) {
    if (typeof item === "string" && VALID_MODULE_IDS.has(item)) {
      const id = item as TutorialModuleId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

function uniqueStrings(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === "string" && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function normalizeTutorialProgress(
  raw?: Partial<TutorialProgress> | null
): TutorialProgress {
  if (!raw || typeof raw !== "object") {
    return {
      completed: [],
      dismissed: false,
      offer_shown: false,
      whats_new_done: [],
    };
  }
  return {
    completed: uniqueValidModules(raw.completed),
    dismissed: Boolean(raw.dismissed),
    offer_shown: Boolean(raw.offer_shown),
    whats_new_done: uniqueStrings(raw.whats_new_done),
  };
}

/** Local mirror for first-paint stability; server settings stay source of truth. */
export function readCachedTutorialProgress(): TutorialProgress | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TUTORIAL_PROGRESS_KEY);
    if (!raw) return null;
    return normalizeTutorialProgress(JSON.parse(raw) as Partial<TutorialProgress>);
  } catch {
    return null;
  }
}

export function writeCachedTutorialProgress(progress: TutorialProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      TUTORIAL_PROGRESS_KEY,
      JSON.stringify(normalizeTutorialProgress(progress))
    );
  } catch {
    /* storage unavailable; server still persists progress */
  }
}

export function mergeCompletedModule(
  current: TutorialProgress,
  moduleId: TutorialModuleId
): TutorialProgress {
  const normalized = normalizeTutorialProgress(current);
  if (normalized.completed.includes(moduleId)) {
    return { ...normalized, offer_shown: true };
  }
  return {
    ...normalized,
    offer_shown: true,
    completed: [...normalized.completed, moduleId],
  };
}

export function resetCompletedModules(
  current: TutorialProgress
): TutorialProgress {
  const normalized = normalizeTutorialProgress(current);
  return {
    ...normalized,
    completed: [],
    offer_shown: true,
  };
}

const FIRST_USE_KEY_PREFIX = "pairpocket.tourFirstUse:";

function readFirstUseSet(userId: string): Set<string> {
  if (typeof window === "undefined" || !userId) return new Set();
  try {
    const raw = window.localStorage.getItem(FIRST_USE_KEY_PREFIX + userId);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

/** Tracks one-time contextual first-use tours per user so each button prompts at most once. */
export function hasSeenFirstUseTour(userId: string, triggerId: string): boolean {
  return readFirstUseSet(userId).has(triggerId);
}

export function markFirstUseTourSeen(userId: string, triggerId: string): void {
  if (typeof window === "undefined" || !userId || !triggerId) return;
  try {
    const set = readFirstUseSet(userId);
    set.add(triggerId);
    window.localStorage.setItem(
      FIRST_USE_KEY_PREFIX + userId,
      JSON.stringify(Array.from(set))
    );
  } catch {
    /* storage unavailable */
  }
}

export function clearFirstUseTours(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.removeItem(FIRST_USE_KEY_PREFIX + userId);
  } catch {
    /* storage unavailable */
  }
}
