"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Loader2,
  Play,
  RotateCcw,
  Search,
  X,
} from "lucide-react";

import type { TutorialModuleId, TutorialProgress } from "@/lib/api";
import {
  DEFAULT_TOUR_CONTEXT,
  getAvailableTours,
  getVisibleSteps,
  type TourModule,
  type TourRuntimeContext,
  type TourTopic,
} from "@/lib/tour/steps";
import type { TourStartOptions } from "@/components/tour/TourProvider";

type HubTab = "all" | TutorialModuleId;

interface Props {
  progress: TutorialProgress;
  context?: TourRuntimeContext;
  onStartTour: (tourId: TutorialModuleId, options?: TourStartOptions) => void;
  onResetProgress: () => Promise<void>;
  /** Incremented by the host when returning from a tour to auto-expand the hub. */
  openSignal?: number;
}

interface ResolvedTopic {
  topic: TourTopic;
  title: string;
  summary: string;
  tags: string[];
  searchable: string;
}

interface ResolvedModule {
  mod: TourModule;
  tabLabel: string;
  title: string;
  summary: string;
  tags: string[];
  searchable: string;
  topics: ResolvedTopic[];
}

function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchesTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Searchable, sub-tabbed Tutorial hub inside Settings > App.
 * Automatically picks up every module registered in `TOURS`.
 */
export default function TutorialSettingsCard({
  progress,
  context = DEFAULT_TOUR_CONTEXT,
  onStartTour,
  onResetProgress,
  openSignal = 0,
}: Props) {
  const tSettings = useTranslations("settingsPage");
  const tTutorial = useTranslations("tutorial");

  const sectionRef = useRef<HTMLElement>(null);
  const tablistRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const [draggingTabs, setDraggingTabs] = useState(false);
  const [expanded, setExpanded] = useState(openSignal > 0);
  const [seenOpenSignal, setSeenOpenSignal] = useState(openSignal);
  if (openSignal !== seenOpenSignal) {
    setSeenOpenSignal(openSignal);
    if (openSignal > 0) setExpanded(true);
  }
  useEffect(() => {
    if (openSignal <= 0) return;
    const alignTop = () => {
      const el = sectionRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - 84;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    };
    const raf = window.requestAnimationFrame(alignTop);
    const timer = window.setTimeout(alignTop, 220);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [openSignal]);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<HubTab>("all");
  const [expandedModules, setExpandedModules] = useState<
    Partial<Record<TutorialModuleId, boolean>>
  >({});
  const [resetting, setResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<"done" | "error" | null>(null);

  function toggleModuleTopics(id: TutorialModuleId) {
    setExpandedModules((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const completedSet = useMemo(
    () => new Set<TutorialModuleId>(progress.completed),
    [progress.completed]
  );

  const resolvedModules = useMemo<ResolvedModule[]>(() => {
    return getAvailableTours().map((mod) => {
      const tabLabel = tTutorial(`modules.${mod.id}.tab`);
      const title = tTutorial(`modules.${mod.id}.title`);
      const summary = tTutorial(`modules.${mod.id}.summary`);
      const tags = parseTags(tTutorial(`modules.${mod.id}.tags`));

      const topics: ResolvedTopic[] = mod.topics.map((topic) => {
        const topicTitle = tTutorial(`topics.${mod.id}.${topic.id}.title`);
        const topicSummary = tTutorial(`topics.${mod.id}.${topic.id}.summary`);
        const topicTags = parseTags(tTutorial(`topics.${mod.id}.${topic.id}.tags`));
        return {
          topic,
          title: topicTitle,
          summary: topicSummary,
          tags: topicTags,
          searchable: `${topicTitle} ${topicSummary} ${topicTags.join(" ")}`.toLowerCase(),
        };
      });

      const searchable = [
        tabLabel,
        title,
        summary,
        tags.join(" "),
        ...topics.map((item) => item.searchable),
      ]
        .join(" ")
        .toLowerCase();

      return { mod, tabLabel, title, summary, tags, searchable, topics };
    });
  }, [tTutorial]);

  const tokens = useMemo(
    () =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [query]
  );

  const searchActive = tokens.length > 0;

  const allMatchedModules = useMemo(() => {
    if (!searchActive) {
      return resolvedModules.map((entry) => ({
        entry,
        topics: entry.topics,
      }));
    }
    const out: { entry: ResolvedModule; topics: ResolvedTopic[] }[] = [];
    for (const entry of resolvedModules) {
      const modHeaderText = `${entry.tabLabel} ${entry.title} ${entry.summary} ${entry.tags.join(" ")}`.toLowerCase();
      const headerMatches = matchesTokens(modHeaderText, tokens);
      const matchingTopics = entry.topics.filter((topic) =>
        matchesTokens(topic.searchable, tokens)
      );
      if (matchingTopics.length > 0) {
        out.push({ entry, topics: matchingTopics });
      } else if (headerMatches) {
        out.push({ entry, topics: entry.topics });
      }
    }
    return out;
  }, [resolvedModules, searchActive, tokens]);

  const visibleModules = useMemo(() => {
    if (activeTab === "all") return allMatchedModules;
    return allMatchedModules.filter((item) => item.entry.mod.id === activeTab);
  }, [allMatchedModules, activeTab]);

  const availableIds = useMemo(
    () => new Set(resolvedModules.map((item) => item.mod.id)),
    [resolvedModules]
  );
  const completedCount = useMemo(
    () => progress.completed.filter((id) => availableIds.has(id)).length,
    [progress.completed, availableIds]
  );
  const totalCount = resolvedModules.length;
  const allCompleted = totalCount > 0 && completedCount >= totalCount;

  async function handleReset() {
    if (resetting || progress.completed.length === 0) return;
    setResetting(true);
    setResetNotice(null);
    try {
      await onResetProgress();
      setResetNotice("done");
    } catch {
      setResetNotice("error");
    } finally {
      setResetting(false);
    }
  }

  function handleTabsMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const el = tablistRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!dragRef.current.active) return;
      const dx = moveEvent.clientX - dragRef.current.startX;
      if (!dragRef.current.moved && Math.abs(dx) > 4) {
        dragRef.current.moved = true;
        setDraggingTabs(true);
      }
      if (dragRef.current.moved) {
        el.scrollLeft = dragRef.current.startScrollLeft - dx;
      }
    };

    const onMouseUp = () => {
      dragRef.current.active = false;
      setDraggingTabs(false);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }

  function handleTabsClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!dragRef.current.moved) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current.moved = false;
  }

  function handleTabsWheel(event: ReactWheelEvent<HTMLDivElement>) {
    const el = tablistRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      el.scrollLeft += event.deltaY;
    }
  }

  return (
    <section ref={sectionRef} id="settings-tutorial-hub" className="card-inset scroll-mt-24 p-5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full text-left space-y-1.5 rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Compass className="h-5 w-5 shrink-0 text-blue-500" aria-hidden="true" />
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            {tSettings("tutorialTitle")}
          </h2>
          {!expanded && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-blue-200/80 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-tight text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300">
              {tSettings("tutorialClickHint")}
            </span>
          )}
          <span
            className={`ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
              allCompleted
                ? "border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border border-gray-200/80 bg-gray-100 text-gray-600 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-gray-300"
            }`}
          >
            {allCompleted && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {tSettings("tutorialProgress", { done: completedCount, total: totalCount })}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 dark:text-gray-500 ${
              expanded ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </div>
        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          {tSettings("tutorialHelp")}
        </p>
      </button>

      {expanded && (
      <div className="mt-3 space-y-4 border-t border-gray-100 pt-4 dark:border-white/[0.08]">
      {/* Search field */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tSettings("tutorialSearchPlaceholder")}
          aria-label={tSettings("tutorialSearchPlaceholder")}
          className="w-full min-h-11 rounded-control border border-gray-200 bg-gray-50/80 py-2 pl-10 pr-10 text-base text-gray-900 placeholder:text-gray-500 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.14] dark:bg-gray-900/70 dark:text-white dark:placeholder:text-gray-400 dark:focus:bg-gray-900 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={tSettings("tutorialSearchClear")}
            title={tSettings("tutorialSearchClear")}
            className="pressable absolute right-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-gray-500 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Sub-tabs: All + each registered module (mouse drag & wheel scrollable on desktop) */}
      <div
        ref={tablistRef}
        role="tablist"
        aria-label={tSettings("tutorialTabsLabel")}
        onMouseDown={handleTabsMouseDown}
        onClickCapture={handleTabsClickCapture}
        onWheel={handleTabsWheel}
        className={`seg-track flex items-center gap-1 overflow-x-auto select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          draggingTabs ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "all"}
          onClick={() => setActiveTab("all")}
          className={`pressable inline-flex min-h-9 flex-1 min-w-fit items-center justify-center whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:text-sm ${
            activeTab === "all" ? "seg-thumb" : "seg-item"
          }`}
        >
          {tSettings("tutorialTabAll")}
        </button>
        {resolvedModules.map((entry) => {
          const isSelected = activeTab === entry.mod.id;
          const isDone = completedSet.has(entry.mod.id);
          return (
            <button
              key={entry.mod.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(entry.mod.id)}
              className={`pressable inline-flex min-h-9 flex-1 min-w-fit items-center justify-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:text-sm ${
                isSelected ? "seg-thumb" : "seg-item"
              }`}
            >
              <span>{entry.tabLabel}</span>
              {isDone && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 dark:bg-emerald-400"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Modules and topics */}
      {visibleModules.length === 0 ? (
        <div className="rounded-control border border-dashed border-gray-200 px-4 py-6 text-center dark:border-white/[0.14]">
          <Search
            className="mx-auto h-5 w-5 text-gray-400 dark:text-gray-500"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
            {tSettings("tutorialSearchEmpty")}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {tSettings("tutorialSearchEmptyHint")}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {activeTab !== "all" && allMatchedModules.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className="pressable inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                {tSettings("tutorialShowAllMatches")}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveTab("all");
              }}
              className="pressable btn-raised inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control border border-gray-200 bg-white px-4 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700/80"
            >
              {tSettings("tutorialSearchClear")}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleModules.map(({ entry, topics }) => {
            const isDone = completedSet.has(entry.mod.id);
            const stepCount = getVisibleSteps(entry.mod, context).length;
            const showTopicsToggle =
              activeTab === "all" && !searchActive && topics.length > 0;
            const isTopicsExpanded =
              activeTab !== "all" ||
              searchActive ||
              Boolean(expandedModules[entry.mod.id]);
            return (
              <div
                key={entry.mod.id}
                className="overflow-hidden rounded-control border border-gray-200/80 bg-gray-50/70 dark:border-white/[0.14] dark:bg-gray-900/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 p-3.5 sm:p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                        {entry.title}
                      </h3>
                      <span className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-gray-500 dark:text-gray-400">
                        {tSettings("tutorialStepCount", {
                          count: stepCount,
                        })}
                      </span>
                      {isDone && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {tSettings("tutorialDoneBadge")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
                      {entry.summary}
                    </p>
                    {showTopicsToggle && (
                      <button
                        type="button"
                        aria-expanded={isTopicsExpanded}
                        onClick={() => toggleModuleTopics(entry.mod.id)}
                        className="pressable -ml-2 -mb-1.5 inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-control-sm px-2 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-200/70 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
                      >
                        <span>
                          {tSettings("tutorialTopicCount", {
                            count: topics.length,
                          })}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                            isTopicsExpanded ? "rotate-180" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartTour(entry.mod.id)}
                    className={`pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isDone
                        ? "btn-raised border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700/80"
                        : "bg-blue-600 text-white shadow-sm hover:bg-blue-700 active:bg-blue-800"
                    }`}
                  >
                    {isDone ? (
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isDone ? tSettings("tutorialReplay") : tSettings("tutorialStart")}
                    </span>
                  </button>
                </div>

                {topics.length > 0 && isTopicsExpanded && (
                  <ul className="divide-y divide-gray-100 border-t border-gray-200/70 bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-gray-800/70">
                    {topics.map((item) => (
                      <li key={item.topic.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onStartTour(entry.mod.id, { stepId: item.topic.stepId })
                          }
                          className="group flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-gray-50/90 active:bg-gray-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 dark:hover:bg-white/[0.04] dark:active:bg-white/[0.07] sm:px-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-gray-900 dark:text-white">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                              {item.summary}
                            </p>
                            {item.tags.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {item.tags.slice(0, 4).map((tag) => {
                                  const highlighted =
                                    searchActive &&
                                    tokens.some((tok) =>
                                      tag.toLowerCase().includes(tok)
                                    );
                                  return (
                                    <span
                                      key={tag}
                                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                        highlighted
                                          ? "border border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-300"
                                          : "bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-gray-300"
                                      }`}
                                    >
                                      {tag}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-xs font-semibold text-blue-600 dark:text-blue-400">
                            <span className="hidden sm:inline">
                              {tSettings("tutorialJump")}
                            </span>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer: Reset progress */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-white/[0.08]">
        {resetNotice === "done" ? (
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {tSettings("tutorialResetDone")}
          </p>
        ) : resetNotice === "error" ? (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {tSettings("tutorialResetError")}
          </p>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={resetting || progress.completed.length === 0}
          className="pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-3 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-45 dark:text-gray-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          {resetting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{tSettings("tutorialReset")}</span>
        </button>
      </div>
      </div>
      )}
    </section>
  );
}
