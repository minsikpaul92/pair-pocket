"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the user is, as far as installing the app goes.
 * - ios: Safari on iPhone/iPad has no install API, only Share > Add to Home Screen.
 * - macSafari: Safari 17+ on a Mac has File > Add to Dock.
 * - chromium: Chrome, Edge, Samsung Internet. May expose `beforeinstallprompt`.
 * - inApp: KakaoTalk and other in-app browsers cannot install at all.
 * - other: Firefox and anything else we cannot guide.
 */
export type InstallEnv = "ios" | "macSafari" | "chromium" | "inApp" | "other";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DONE_KEY = "pp-install-done";
const STANDALONE_QUERY = "(display-mode: standalone)";

// Chrome fires `beforeinstallprompt` once, early. It is kept here, not in a
// component, so it is not lost when Settings opens later.
let deferred: BeforeInstallPromptEvent | null = null;
let doneInMemory = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readFlag(): boolean {
  try {
    return window.localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return false;
  }
}

function isStandalone(): boolean {
  return (
    window.matchMedia(STANDALONE_QUERY).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function markDone() {
  doneInMemory = true;
  try {
    window.localStorage.setItem(DONE_KEY, "1");
  } catch {
    // Without storage the flag lasts until the page is closed.
  }
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    markDone();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const mql = window.matchMedia(STANDALONE_QUERY);
  mql.addEventListener("change", listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    mql.removeEventListener("change", listener);
    window.removeEventListener("storage", listener);
  };
}

// The snapshot is a primitive so React sees no change between renders.
// Bit 1: done, bit 2: install prompt available, bit 4: running as an app.
function getState(): number {
  const standalone = isStandalone();
  const done = doneInMemory || readFlag() || standalone;
  return (done ? 1 : 0) | (deferred ? 2 : 0) | (standalone ? 4 : 0);
}

/** Exported for tests: classifies a user agent string. */
export function detectEnv(
  ua: string,
  touchPoints = 0,
  platform = ""
): InstallEnv {
  if (/KAKAOTALK|NAVER\(inapp|DaumApps|FBAN|FBAV|Instagram|Line\/|MicroMessenger|; wv\)/i.test(ua)) {
    return "inApp";
  }
  const iPadOS = platform === "MacIntel" && touchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return "ios";
  if (/Firefox|FxiOS/.test(ua)) return "other";
  if (/Chrome|Chromium|CriOS|Edg|OPR|SamsungBrowser/.test(ua)) return "chromium";
  const safari = /Version\/(\d+).*Safari/.exec(ua);
  if (safari && /Macintosh/.test(ua)) {
    return Number(safari[1]) >= 17 ? "macSafari" : "other";
  }
  return "other";
}

function getEnv(): InstallEnv {
  return detectEnv(navigator.userAgent, navigator.maxTouchPoints, navigator.platform);
}

const noop = () => () => {};

async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  // The event can be used once; a dismissed prompt falls back to the steps.
  deferred = null;
  emit();
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") markDone();
}

export function useInstallPrompt() {
  // null on the server and during hydration, so nothing flashes in the wrong place.
  const env = useSyncExternalStore<InstallEnv | null>(noop, getEnv, () => null);
  const state = useSyncExternalStore(subscribe, getState, () => 0);
  return {
    /** False until the browser is known; render nothing before that. */
    ready: env !== null,
    env,
    /** Running as an installed app, or the user said they added it. */
    done: (state & 1) !== 0,
    /** The browser handed us its own install prompt. */
    canPrompt: (state & 2) !== 0,
    promptInstall,
    markDone,
    /** Running as an installed app right now. */
    standalone: (state & 4) !== 0,
  };
}

export type InstallState = ReturnType<typeof useInstallPrompt>;
