"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import type { TutorialModuleId } from "@/lib/api";
import { onSignal, signal, signalDashboardChartView } from "@/lib/tour/signals";
import {
  DEFAULT_TOUR_CONTEXT,
  getTour,
  getVisibleSteps,
  stepTargets,
  type TourModule,
  type TourRuntimeContext,
  type TourSetup,
  type TourSetupAction,
  type TourStep,
} from "@/lib/tour/steps";

import TourOverlay from "./TourOverlay";

const STORAGE_KEY = "pairpocket.tour";

/** Where to go back to when a tour that was opened from somewhere else ends. */
export interface TourReturnTo {
  view: string;
  tab?: string;
  showOlder?: boolean;
}

interface ActiveTour {
  tourId: string;
  stepIndex: number;
  returnTo: TourReturnTo | null;
}

/** One handler per setup action, filled by `AppShell`. */
export type TourSetupHandlers = {
  [A in TourSetupAction]?: (setup: Extract<TourSetup, { action: A }>) => void;
};

export interface TourStartOptions {
  /** Jump directly to a specific step id inside the module. */
  stepId?: string;
  returnTo?: TourReturnTo | null;
}

export interface TourApi {
  start: (tourId: string, options?: TourStartOptions) => boolean;
  exit: () => void;
  next: () => void;
  back: () => void;
  /** Skips the current step (the last one finishes the tour). */
  skip: () => void;
}

export interface TourContextValue extends TourApi {
  tour: TourModule | null;
  step: TourStep | null;
  stepIndex: number;
  returnTo: TourReturnTo | null;
}

const TourContext = createContext<TourContextValue | null>(null);

export function useTour(): TourContextValue {
  const value = useContext(TourContext);
  if (!value) throw new Error("useTour must be used inside TourProvider");
  return value;
}

function readStored(): ActiveTour | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveTour>;
    const tour = getTour(parsed.tourId);
    const index = parsed.stepIndex;
    if (!tour || typeof index !== "number" || !Number.isInteger(index)) return null;
    if (index < 0 || index >= tour.steps.length) return null;
    return { tourId: tour.id, stepIndex: index, returnTo: parsed.returnTo ?? null };
  } catch {
    return null;
  }
}

function writeStored(active: ActiveTour | null) {
  try {
    if (active) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(active));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: the tour still runs, it just will not resume */
  }
}

interface Props {
  children?: ReactNode;
  /** Runs the `setup` of each step. Read on every step, so it may change each render. */
  setup: TourSetupHandlers;
  /** App state used to evaluate conditional `step.when` predicates. */
  context?: TourRuntimeContext;
  /** Called once when the user reaches the end of a tour (not when they exit early). */
  onComplete?: (moduleId: TutorialModuleId) => void;
  /** Called when a tour with a `returnTo` target completes or exits. */
  onReturn?: (returnTo: TourReturnTo) => void;
  /** Called right before each step's setup handlers run (e.g. to clear per-step preview state). */
  onBeforeStepSetup?: (step: TourStep) => void;
  /** Notifies the host whenever a tour becomes active or ends. */
  onActiveChange?: (active: boolean) => void;
  /** For the parent, which cannot read the context it renders. */
  ref?: Ref<TourApi>;
}

/**
 * Holds the running tour and its step, keeps them in sessionStorage so a
 * reload resumes, runs each step's setup and draws the overlay.
 */
export default function TourProvider({
  children,
  setup,
  context = DEFAULT_TOUR_CONTEXT,
  onComplete,
  onReturn,
  onBeforeStepSetup,
  onActiveChange,
  ref,
}: Props) {
  const [active, setActive] = useState<ActiveTour | null>(readStored);
  const activeRef = useRef(active);
  const contextRef = useRef(context);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);
  // Element focused before the tour started; focus goes back there on exit.
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const commit = useCallback((next: ActiveTour | null) => {
    activeRef.current = next;
    setActive(next);
    writeStored(next);
  }, []);

  const finishWithFocus = useCallback(() => {
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    // Only take focus back from the tour itself. When the last step ended
    // because the user pressed a real control (the add button opening the
    // entry form), focus stays where that left it.
    const now = document.activeElement;
    const onTour = !now || now === document.body || now.closest("[data-tour-overlay]");
    if (onTour && el && el.isConnected) el.focus({ preventScroll: true });
  }, []);

  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const onReturnRef = useRef(onReturn);
  useEffect(() => {
    onReturnRef.current = onReturn;
  }, [onReturn]);

  const onActiveChangeRef = useRef(onActiveChange);
  useEffect(() => {
    onActiveChangeRef.current = onActiveChange;
  }, [onActiveChange]);

  const isActive = active !== null;
  useEffect(() => {
    onActiveChangeRef.current?.(isActive);
  }, [isActive]);

  const exit = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    commit(null);
    finishWithFocus();
    if (current.returnTo) onReturnRef.current?.(current.returnTo);
  }, [commit, finishWithFocus]);

  const goTo = useCallback(
    (index: number) => {
      const current = activeRef.current;
      if (!current) return;
      const tour = getTour(current.tourId);
      if (!tour) {
        commit(null);
        finishWithFocus();
        if (current.returnTo) onReturnRef.current?.(current.returnTo);
        return;
      }
      const steps = getVisibleSteps(tour, contextRef.current);
      if (steps.length === 0 || index >= steps.length) {
        commit(null);
        finishWithFocus();
        onCompleteRef.current?.(tour.id);
        if (current.returnTo) onReturnRef.current?.(current.returnTo);
        return;
      }
      commit({ ...current, stepIndex: Math.max(0, index) });
    },
    [commit, finishWithFocus]
  );

  const next = useCallback(() => {
    const current = activeRef.current;
    if (current) goTo(current.stepIndex + 1);
  }, [goTo]);

  const back = useCallback(() => {
    const current = activeRef.current;
    if (current && current.stepIndex > 0) goTo(current.stepIndex - 1);
  }, [goTo]);

  const start = useCallback(
    (tourId: string, options?: TourStartOptions) => {
      const tour = getTour(tourId);
      if (!tour) return false;
      const steps = getVisibleSteps(tour, contextRef.current);
      if (steps.length === 0) return false;
      let startIndex = 0;
      if (options?.stepId) {
        const found = steps.findIndex((s) => s.id === options.stepId);
        if (found >= 0) startIndex = found;
      }
      if (!activeRef.current && document.activeElement instanceof HTMLElement) {
        returnFocusRef.current =
          document.activeElement === document.body ? null : document.activeElement;
      }
      commit({
        tourId: tour.id,
        stepIndex: startIndex,
        returnTo: options?.returnTo ?? null,
      });
      return true;
    },
    [commit]
  );

  const api = useMemo<TourApi>(
    () => ({ start, exit, next, back, skip: next }),
    [start, exit, next, back]
  );
  useImperativeHandle(ref, () => api, [api]);

  const tour = active ? getTour(active.tourId) : null;
  const visibleSteps = useMemo(
    () => (tour ? getVisibleSteps(tour, context) : []),
    [tour, context]
  );
  const clampedIndex = active
    ? Math.min(active.stepIndex, Math.max(0, visibleSteps.length - 1))
    : 0;
  const step = tour && active ? (visibleSteps[clampedIndex] ?? null) : null;
  const stepKey = active && step ? `${active.tourId}:${step.id}:${clampedIndex}` : null;

  const runSetup = useEffectEvent((current: TourStep) => {
    onBeforeStepSetup?.(current);
    for (const item of current.setup ?? []) {
      const handler = setup[item.action] as ((s: TourSetup) => void) | undefined;
      if (handler) {
        handler(item);
        if (item.action === "closeModals") signal("closeModals");
      } else if (item.action === "setDashboardChartView") {
        signalDashboardChartView(item.chartView);
      } else if (
        item.action === "openSubModal" ||
        item.action === "openStockModal" ||
        item.action === "closeModals"
      ) {
        signal(item.action);
      } else if (process.env.NODE_ENV !== "production") {
        console.warn(`[tour] no handler for setup "${item.action}" (${current.id})`);
      }
    }
  });

  const advance = useEffectEvent(() => next());

  // Each step: run its setup, then wait for whatever advances it.
  useEffect(() => {
    if (!stepKey || !step) return;
    runSetup(step);

    const advanceOn = step.advanceOn;
    if (advanceOn === "next") return;

    const cleanups: (() => void)[] = [];
    let advanced = false;
    const advanceOnce = () => {
      if (advanced) return;
      advanced = true;
      advance();
    };

    if (typeof advanceOn === "object" && "signal" in advanceOn) {
      cleanups.push(onSignal(advanceOn.signal, advanceOnce));
    } else if (typeof advanceOn === "object" && "clickOrSignals" in advanceOn) {
      for (const sig of advanceOn.clickOrSignals) {
        cleanups.push(onSignal(sig, advanceOnce));
      }
      const selector = stepTargets(step)
        .map((id) => `[data-tour="${CSS.escape(id)}"]`)
        .join(",");
      let timer: number | undefined;
      function onClick(event: MouseEvent) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const matched = target.closest(selector);
        if (!matched) return;
        // Let the control's submit handler run first. If it starts an async
        // save (button becomes disabled), let `txSaved`/`entryModalClosed`
        // advance cleanly once finished; otherwise advance right away.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (matched instanceof HTMLButtonElement && matched.disabled) return;
          advanceOnce();
        }, 50);
      }
      document.addEventListener("click", onClick, true);
      cleanups.push(() => {
        document.removeEventListener("click", onClick, true);
        window.clearTimeout(timer);
      });
    } else if (advanceOn === "click") {
      const selector = stepTargets(step)
        .map((id) => `[data-tour="${CSS.escape(id)}"]`)
        .join(",");
      let timer: number | undefined;
      function onClick(event: MouseEvent) {
        const target = event.target;
        if (!(target instanceof Element) || !target.closest(selector)) return;
        // Let the control's own handler run first, then move on.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => advanceOnce(), 0);
      }
      document.addEventListener("click", onClick, true);
      cleanups.push(() => {
        document.removeEventListener("click", onClick, true);
        window.clearTimeout(timer);
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
    // `step` is fully described by `stepKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  const value = useMemo<TourContextValue>(
    () => ({
      ...api,
      tour,
      step,
      stepIndex: clampedIndex,
      returnTo: active?.returnTo ?? null,
    }),
    [api, tour, step, clampedIndex, active]
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {tour && step && active && (
        <TourOverlay
          key={stepKey}
          step={step}
          stepIndex={clampedIndex}
          total={visibleSteps.length}
          hasReturnTo={Boolean(active.returnTo)}
          onNext={next}
          onBack={back}
          onSkip={next}
          onExit={exit}
        />
      )}
    </TourContext.Provider>
  );
}
