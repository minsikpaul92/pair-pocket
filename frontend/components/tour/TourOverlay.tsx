"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

import { stepTargets, type TourStep } from "@/lib/tour/steps";

import TourCard, { type TourCardLayout } from "./TourCard";

/** Space between the control and the edge of the hole. */
const PAD = 6;
/** How long to wait for a target before offering to skip the step. */
const WAIT_MS = 3000;
const MARGIN = 12;
const GAP = 12;
/** Below this width the card docks as a sheet (Tailwind `sm`). */
const SHEET_BELOW = 640;
/** A sheet rises above a target whose top is below this share of the screen. */
const LIFT_ABOVE = 0.45;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
  radius: number;
}

interface Props {
  step: TourStep;
  stepIndex: number;
  total: number;
  hasReturnTo?: boolean;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onExit: () => void;
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none";
}

/** First visible match of each id; the sidebar and bottom nav both exist. */
function findTargets(ids: string[]): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const id of ids) {
    const all = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(id)}"]`);
    const el = Array.from(all).find(isVisible);
    if (el) found.push(el);
  }
  return found;
}

function measureRadius(els: HTMLElement[], width: number, height: number): number {
  if (els.length !== 1) return 14;
  const parsed = Number.parseFloat(window.getComputedStyle(els[0]).borderRadius);
  if (!Number.isFinite(parsed) || parsed <= 0) return 14;
  return Math.min(parsed + PAD, Math.min(width, height) / 2 + PAD);
}

function unionBox(els: HTMLElement[]): Box {
  let top = Infinity;
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  const width = right - left;
  const height = bottom - top;
  return { top, left, width, height, radius: measureRadius(els, width, height) };
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return (
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height) &&
    Math.round(a.radius) === Math.round(b.radius)
  );
}

function sameList(a: HTMLElement[], b: HTMLElement[]): boolean {
  return a.length === b.length && a.every((el, i) => el === b[i]);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Floating card position: below, above, right or left of the hole, like InfoTip. */
function placeFloating(
  hole: Box | null,
  width: number,
  height: number
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.min(Math.max(MARGIN, x), vw - width - MARGIN);
  const clampY = (y: number) => Math.min(Math.max(MARGIN, y), vh - height - MARGIN);
  if (!hole) return { left: clampX((vw - width) / 2), top: clampY((vh - height) / 2) };

  const centerX = clampX(hole.left + hole.width / 2 - width / 2);
  const centerY = clampY(hole.top + hole.height / 2 - height / 2);
  const below = hole.top + hole.height + GAP;
  if (below + height <= vh - MARGIN) return { left: centerX, top: below };
  const above = hole.top - GAP - height;
  if (above >= MARGIN) return { left: centerX, top: above };
  const right = hole.left + hole.width + GAP;
  if (right + width <= vw - MARGIN) return { left: right, top: centerY };
  const left = hole.left - GAP - width;
  if (left >= MARGIN) return { left, top: centerY };
  // Nothing fits beside a very large target: keep the card in a corner.
  return { left: vw - width - MARGIN, top: vh - height - MARGIN };
}

/**
 * Dark scrim with a hole around the step's target. The scrim is four panels
 * around the hole, so a press inside the hole reaches the real control and a
 * press anywhere else is blocked. If the target never shows up, the card is
 * shown on its own with a way to skip the step.
 */
export default function TourOverlay({
  step,
  stepIndex,
  total,
  hasReturnTo = false,
  onNext,
  onBack,
  onSkip,
  onExit,
}: Props) {
  const t = useTranslations("tutorial");
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [missing, setMissing] = useState(false);
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.innerWidth < SHEET_BELOW
  );
  const [viewportSize, setViewportSize] = useState(() =>
    typeof window !== "undefined"
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 0, h: 0 }
  );
  const [cardPos, setCardPos] = useState<{ top: number; left: number } | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const targetIds = stepTargets(step);
  const infoOnly = targetIds.length === 0;
  const targetKey = targetIds.join("|");
  const allowInteraction = step.allowInteraction ?? step.advanceOn !== "next";

  // Find the target, wait for it, and follow it as the page moves.
  useEffect(() => {
    if (infoOnly) return;
    const ids = targetKey.split("|");
    let frame = 0;
    let timer: number | undefined;
    let settleTimer: number | undefined;
    let observed: HTMLElement[] = [];
    let scrollAttempts = 0;
    const mountedAt = Date.now();

    const resizeObserver = new ResizeObserver(() => schedule());

    function measure() {
      frame = 0;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setNarrow(vw < SHEET_BELOW);
      setViewportSize((prev) => (prev.w === vw && prev.h === vh ? prev : { w: vw, h: vh }));
      const els = findTargets(ids);
      if (!sameList(els, observed)) {
        resizeObserver.disconnect();
        els.forEach((el) => resizeObserver.observe(el));
        observed = els;
      }
      if (els.length === 0) {
        setBox(null);
        if (timer === undefined) {
          timer = window.setTimeout(() => setMissing(true), WAIT_MS);
        }
        return;
      }
      window.clearTimeout(timer);
      timer = undefined;
      setMissing(false);
      const r = els[0].getBoundingClientRect();
      const offscreen = r.top < MARGIN || r.bottom > vh - MARGIN;
      if (offscreen && (scrollAttempts === 0 || (scrollAttempts < 3 && Date.now() - mountedAt < 450))) {
        scrollAttempts += 1;
        els[0].scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: scrollAttempts === 1 && !prefersReducedMotion() ? "smooth" : "auto",
        });
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => schedule(), 120);
      }
      const next = unionBox(els);
      setBox((prev) => (sameBox(prev, next) ? prev : next));
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(measure);
    }

    const mutationObserver = new MutationObserver((records) => {
      const root = rootRef.current;
      // Changes inside the overlay itself never move the target.
      if (root && records.every((r) => root.contains(r.target))) return;
      schedule();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tour", "class", "style", "hidden"],
    });
    const viewport = window.visualViewport;
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    measure();

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.clearTimeout(settleTimer);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [infoOnly, targetKey]);

  // Escape ends the tour. Capture phase, so an open modal underneath does not
  // also close on the same press.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onExit();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onExit]);

  const effectiveBox = infoOnly ? null : box;
  const effectiveMissing = infoOnly ? false : missing;

  const hole: Box | null = effectiveBox
    ? (() => {
        const vw = typeof window === "undefined" ? 0 : window.innerWidth;
        const vh = typeof window === "undefined" ? 0 : window.innerHeight;
        const top = Math.max(0, effectiveBox.top - PAD);
        const left = Math.max(0, effectiveBox.left - PAD);
        const right = Math.min(vw, effectiveBox.left + effectiveBox.width + PAD);
        const bottom = Math.min(vh, effectiveBox.top + effectiveBox.height + PAD);
        const width = Math.max(0, right - left);
        const height = Math.max(0, bottom - top);
        return {
          top,
          left,
          width,
          height,
          radius: Math.min(effectiveBox.radius, Math.min(width, height) / 2),
        };
      })()
    : null;

  // On a phone the card is a sheet docked to the bottom. When the target sits
  // low on the screen (bottom nav, add button) the sheet rises to just above
  // it, so it never covers the control the user has to press.
  const lifted =
    narrow && hole !== null && hole.top > window.innerHeight * LIFT_ABOVE;
  const layout: TourCardLayout = !narrow
    ? "float"
    : lifted
      ? "sheet-lifted"
      : "sheet-bottom";

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const h = card.offsetHeight;
    setCardHeight((prev) => (prev === h ? prev : h));
    if (layout !== "float") return;
    const next = placeFloating(hole, card.offsetWidth, h);
    setCardPos((prev) =>
      prev && prev.top === next.top && prev.left === next.left ? prev : next
    );
    // `hole` is derived from `box`; `missing` changes the card's height.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, box, missing, narrow, viewportSize]);

  // Move focus to the card for each step so screen readers read it.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  if (typeof document === "undefined") return null;

  const blocker = "pointer-events-auto fixed bg-transparent";
  const fullScrim = "pointer-events-auto fixed bg-black/60";
  const cardStyle: CSSProperties | undefined =
    layout === "float"
      ? {
          top: cardPos?.top ?? 0,
          left: cardPos?.left ?? 0,
          // Opacity, not visibility, so the card can take focus right away.
          opacity: cardPos ? 1 : 0,
          pointerEvents: cardPos ? undefined : "none",
        }
      : layout === "sheet-lifted" && hole
        ? {
            bottom: Math.min(
              Math.max(MARGIN, viewportSize.h - hole.top + GAP),
              Math.max(MARGIN, viewportSize.h - (cardHeight || 220) - MARGIN)
            ),
          }
        : undefined;

  return createPortal(
    <div ref={rootRef} data-tour-overlay="" className="pointer-events-none fixed inset-0 z-[140]">
      {hole ? (
        <>
          <div aria-hidden className={blocker} style={{ top: 0, left: 0, right: 0, height: hole.top }} />
          <div
            aria-hidden
            className={blocker}
            style={{ top: hole.top + hole.height, left: 0, right: 0, bottom: 0 }}
          />
          <div
            aria-hidden
            className={blocker}
            style={{ top: hole.top, left: 0, width: hole.left, height: hole.height }}
          />
          <div
            aria-hidden
            className={blocker}
            style={{ top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height }}
          />
          <div
            aria-hidden
            className="pointer-events-none fixed ring-2 ring-white/90 motion-safe:transition-[top,left,width,height,border-radius] motion-safe:duration-200"
            style={{
              top: hole.top,
              left: hole.left,
              width: hole.width,
              height: hole.height,
              borderRadius: `${hole.radius}px`,
              boxShadow: "0 0 0 4px rgba(59,130,246,0.55), 0 0 0 9999px rgba(0,0,0,0.6)",
            }}
          />
          {!allowInteraction && (
            <div
              aria-hidden
              className="pointer-events-auto fixed bg-transparent"
              style={{
                top: hole.top,
                left: hole.left,
                width: hole.width,
                height: hole.height,
                borderRadius: `${hole.radius}px`,
              }}
            />
          )}
        </>
      ) : (
        <div aria-hidden className={fullScrim} style={{ inset: 0 }} />
      )}
      <TourCard
        ref={cardRef}
        title={t(`steps.${step.id}.title`)}
        body={t(`steps.${step.id}.body`)}
        stepIndex={stepIndex}
        total={total}
        missing={effectiveMissing}
        showNext={step.advanceOn === "next"}
        hasReturnTo={hasReturnTo}
        layout={layout}
        style={cardStyle}
        onNext={onNext}
        onBack={onBack}
        onSkip={onSkip}
        onExit={onExit}
      />
    </div>,
    document.body
  );
}
