"use client";

import { ArrowUp, Loader2, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import CategoryIcon from "@/components/CategoryIcon";
import { translateCategory, translateSubCategory } from "@/lib/category-i18n";
import { cn } from "@/lib/utils";

export interface CategoryButtonFlowHandle {
  scrollToMajor: () => void;
  scrollToSub: () => void;
}

interface Props {
  categories: string[];
  subCategories: string[];
  category: string;
  subCategory: string;
  onCategoryChange: (category: string) => void;
  onSubCategoryChange: (subCategory: string) => void;
  onAddCategory?: (name: string) => Promise<void>;
  onAddSubCategory?: (name: string) => Promise<void>;
  onSubCategorySelected?: () => void;
}

function preferredScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return "auto";
  }
  return "smooth";
}

function findScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

const CategoryButtonFlow = forwardRef<CategoryButtonFlowHandle, Props>(
  function CategoryButtonFlow(
    {
      categories,
      subCategories,
      category,
      subCategory,
      onCategoryChange,
      onSubCategoryChange,
      onAddCategory,
      onAddSubCategory,
      onSubCategorySelected,
    },
    ref
  ) {
    const tTx = useTranslations("transaction");
    const tCommon = useTranslations("common");
    const tCategories = useTranslations("categories");
    const tSubCategories = useTranslations("subCategories");
    const tErrors = useTranslations("errors");

    const majorLabelId = useId();
    const subLabelId = useId();
    const majorSectionRef = useRef<HTMLDivElement>(null);
    const subSectionRef = useRef<HTMLDivElement>(null);
    const scrollFrameRef = useRef<number | null>(null);
    const scrollNestedFrameRef = useRef<number | null>(null);

    const [addingMajor, setAddingMajor] = useState(false);
    const [newMajorName, setNewMajorName] = useState("");
    const [savingMajor, setSavingMajor] = useState(false);
    const [majorAddError, setMajorAddError] = useState<string | null>(null);

    const [addingSub, setAddingSub] = useState(false);
    const [newSubName, setNewSubName] = useState("");
    const [savingSub, setSavingSub] = useState(false);
    const [subAddError, setSubAddError] = useState<string | null>(null);

    useEffect(() => {
      setAddingSub(false);
      setNewSubName("");
      setSubAddError(null);
    }, [category]);

    const cancelPendingSubScroll = useCallback(() => {
      if (scrollFrameRef.current !== null) {
        cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      if (scrollNestedFrameRef.current !== null) {
        cancelAnimationFrame(scrollNestedFrameRef.current);
        scrollNestedFrameRef.current = null;
      }
    }, []);

    useEffect(() => cancelPendingSubScroll, [cancelPendingSubScroll]);

    const scrollToMajor = useCallback(() => {
      const el = majorSectionRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" });
    }, []);

    const scrollToSub = useCallback(() => {
      cancelPendingSubScroll();
      scrollFrameRef.current = requestAnimationFrame(() => {
        scrollFrameRef.current = null;
        scrollNestedFrameRef.current = requestAnimationFrame(() => {
          scrollNestedFrameRef.current = null;
          const el = subSectionRef.current;
          if (!el) return;
          const behavior = preferredScrollBehavior();
          const container = findScrollableAncestor(el);
          if (container) {
            const scrollMarginTop =
              parseFloat(window.getComputedStyle(el).scrollMarginTop) || 12;
            const targetTop =
              container.scrollTop +
              (el.getBoundingClientRect().top - container.getBoundingClientRect().top) -
              scrollMarginTop;
            container.scrollTo({ top: Math.max(0, targetTop), behavior });
          } else {
            el.scrollIntoView({ behavior, block: "start" });
          }
        });
      });
    }, [cancelPendingSubScroll]);

    useImperativeHandle(
      ref,
      () => ({
        scrollToMajor,
        scrollToSub,
      }),
      [scrollToMajor, scrollToSub]
    );

    function handleSelectMajor(next: string) {
      onCategoryChange(next);
      setAddingMajor(false);
      scrollToSub();
    }

    function handleSelectSub(next: string) {
      onSubCategoryChange(next);
      setAddingSub(false);
      onSubCategorySelected?.();
    }

    async function handleCreateMajor() {
      const trimmed = newMajorName.trim();
      if (!trimmed || !onAddCategory || savingMajor) return;
      setSavingMajor(true);
      setMajorAddError(null);
      try {
        await onAddCategory(trimmed);
        onCategoryChange(trimmed);
        setNewMajorName("");
        setAddingMajor(false);
        scrollToSub();
      } catch {
        setMajorAddError(tErrors("addCategory"));
      } finally {
        setSavingMajor(false);
      }
    }

    async function handleCreateSub() {
      const trimmed = newSubName.trim();
      if (!trimmed || !onAddSubCategory || !category || savingSub) return;
      setSavingSub(true);
      setSubAddError(null);
      try {
        await onAddSubCategory(trimmed);
        onSubCategoryChange(trimmed);
        setNewSubName("");
        setAddingSub(false);
        onSubCategorySelected?.();
      } catch {
        setSubAddError(tErrors("addSubCategory"));
      } finally {
        setSavingSub(false);
      }
    }

    const selectedCategoryLabel = category
      ? translateCategory(category, tCategories)
      : "";

    return (
      <div className="space-y-3">
        {/* Major Category grid: never collapses when a category is selected */}
        <div ref={majorSectionRef} className="scroll-mt-3 space-y-2">
          <span
            id={majorLabelId}
            className="block text-xs font-medium text-gray-500 dark:text-gray-400"
          >
            {tTx("category")}
          </span>

          <div
            role="group"
            aria-labelledby={majorLabelId}
            className="grid grid-cols-3 gap-2"
          >
            {categories.map((cat) => {
              const isSelected = category === cat;
              const label = translateCategory(cat, tCategories);
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectMajor(cat)}
                  className={cn(
                    "pressable btn-raised flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-control border px-2 py-2 text-center transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900",
                    isSelected
                      ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/40 dark:bg-blue-500"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                  )}
                >
                  <CategoryIcon
                    category={cat}
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isSelected ? "text-white" : "text-gray-500 dark:text-gray-400"
                    )}
                  />
                  <span className="w-full text-xs font-medium leading-tight line-clamp-2 wrap-break-word">
                    {label}
                  </span>
                </button>
              );
            })}

            {onAddCategory && (
              <button
                type="button"
                aria-expanded={addingMajor}
                onClick={() => setAddingMajor((prev) => !prev)}
                className="pressable flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-control border border-dashed border-gray-300 bg-gray-50/70 px-2 py-2 text-center text-blue-600 transition-colors hover:bg-blue-50/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:border-white/20 dark:bg-gray-800/50 dark:text-blue-400 dark:hover:bg-blue-950/30 dark:focus-visible:ring-offset-gray-900"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold whitespace-nowrap">
                  {tCommon("add")}
                </span>
              </button>
            )}
          </div>

          {addingMajor && onAddCategory && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newMajorName}
                  onChange={(e) => {
                    setNewMajorName(e.target.value);
                    if (majorAddError) setMajorAddError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateMajor();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setAddingMajor(false);
                      setNewMajorName("");
                      setMajorAddError(null);
                    }
                  }}
                  placeholder={tTx("addCategory")}
                  className="input-field min-h-[44px] flex-1 py-2 text-base sm:text-sm"
                />
                <button
                  type="button"
                  disabled={savingMajor || !newMajorName.trim()}
                  onClick={() => void handleCreateMajor()}
                  className="pressable btn-raised inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-control border border-blue-600/20 bg-blue-500 px-3.5 text-sm font-semibold whitespace-nowrap text-white hover:bg-blue-600 disabled:opacity-50 dark:border-blue-400/25"
                >
                  {savingMajor ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    tCommon("add")
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingMajor(false);
                    setNewMajorName("");
                    setMajorAddError(null);
                  }}
                  aria-label={tCommon("cancel")}
                  className="pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-control border border-gray-200 bg-white text-gray-500 hover:text-gray-700 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {majorAddError && (
                <p className="text-xs text-red-500" role="alert">
                  {majorAddError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Sub-category section with compact selected-category chip */}
        <div ref={subSectionRef} className="scroll-mt-3 scroll-mb-4 space-y-2 pt-0.5">
          <div className="flex min-h-[28px] items-center justify-between gap-2">
            <span
              id={subLabelId}
              className="shrink-0 whitespace-nowrap text-xs font-medium text-gray-500 dark:text-gray-400"
            >
              {tTx("subCategory")}
            </span>

            {category && (
              <button
                type="button"
                onClick={scrollToMajor}
                title={tTx("selectedCategoryChipHint", {
                  category: selectedCategoryLabel,
                })}
                aria-label={tTx("selectedCategoryChipHint", {
                  category: selectedCategoryLabel,
                })}
                className="pressable inline-flex max-w-[70%] items-center gap-1.5 rounded-pill border border-blue-200/80 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-400/30 dark:bg-blue-500/20 dark:text-blue-200 dark:hover:bg-blue-500/30"
              >
                <CategoryIcon category={category} className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{selectedCategoryLabel}</span>
                <ArrowUp className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
              </button>
            )}
          </div>

          {!category ? (
            <div className="rounded-control border border-dashed border-gray-200 bg-gray-50/60 px-3.5 py-3 text-center text-xs text-gray-500 dark:border-gray-700/80 dark:bg-gray-800/40 dark:text-gray-400">
              {tTx("selectSubCategoryFirst")}
            </div>
          ) : (
            <>
              <div
                role="group"
                aria-labelledby={subLabelId}
                className="grid grid-cols-3 gap-2"
              >
                {subCategories.map((sub) => {
                  const isSelected = subCategory === sub;
                  const label = translateSubCategory(sub, tSubCategories);
                  return (
                    <button
                      key={sub}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectSub(sub)}
                      className={cn(
                        "pressable btn-raised flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-control border px-2 py-2 text-center transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900",
                        isSelected
                          ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400/40 dark:bg-blue-500"
                          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                      )}
                    >
                      <span className="w-full text-xs font-medium leading-tight line-clamp-2 wrap-break-word">
                        {label}
                      </span>
                    </button>
                  );
                })}

                {onAddSubCategory && (
                  <button
                    type="button"
                    aria-expanded={addingSub}
                    onClick={() => setAddingSub((prev) => !prev)}
                    className="pressable flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-control border border-dashed border-gray-300 bg-gray-50/70 px-2 py-2 text-center text-blue-600 transition-colors hover:bg-blue-50/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:border-white/20 dark:bg-gray-800/50 dark:text-blue-400 dark:hover:bg-blue-950/30 dark:focus-visible:ring-offset-gray-900"
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold whitespace-nowrap">
                      {tCommon("add")}
                    </span>
                  </button>
                )}
              </div>

              {addingSub && onAddSubCategory && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={newSubName}
                      onChange={(e) => {
                        setNewSubName(e.target.value);
                        if (subAddError) setSubAddError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateSub();
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setAddingSub(false);
                          setNewSubName("");
                          setSubAddError(null);
                        }
                      }}
                      placeholder={tTx("addSubCategory")}
                      className="input-field min-h-[44px] flex-1 py-2 text-base sm:text-sm"
                    />
                    <button
                      type="button"
                      disabled={savingSub || !newSubName.trim()}
                      onClick={() => void handleCreateSub()}
                      className="pressable btn-raised inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-control border border-blue-600/20 bg-blue-500 px-3.5 text-sm font-semibold whitespace-nowrap text-white hover:bg-blue-600 disabled:opacity-50 dark:border-blue-400/25"
                    >
                      {savingSub ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        tCommon("add")
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingSub(false);
                        setNewSubName("");
                        setSubAddError(null);
                      }}
                      aria-label={tCommon("cancel")}
                      className="pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-control border border-gray-200 bg-white text-gray-500 hover:text-gray-700 dark:border-white/[0.14] dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  {subAddError && (
                    <p className="text-xs text-red-500" role="alert">
                      {subAddError}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }
);

export default CategoryButtonFlow;
