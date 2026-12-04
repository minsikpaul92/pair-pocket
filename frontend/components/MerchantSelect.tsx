"use client";

import { useTranslations } from "next-intl";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type InputHTMLAttributes,
} from "react";
import { ChevronDown, Store, Check, Plus } from "lucide-react";

export interface MerchantSelectHandle {
  focus: () => void;
  closeAndBlur: () => void;
}

interface Props {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  onAdd?: (name: string) => Promise<void>;
  /** Called when the user picks, adds, or confirms (Enter) a merchant in guided button mode. */
  onComplete?: () => void;
  enterKeyHint?: InputHTMLAttributes<HTMLInputElement>["enterKeyHint"];
  placeholder?: string;
  disabled?: boolean;
  addLabel?: string;
  /** Income entries call this field a source, not a merchant. */
  income?: boolean;
}

const MerchantSelect = forwardRef<MerchantSelectHandle, Props>(function MerchantSelect(
  {
    options,
    value,
    onChange,
    onAdd,
    onComplete,
    enterKeyHint,
    placeholder,
    disabled = false,
    addLabel,
    income = false,
  },
  forwardedRef
) {
  const t = useTranslations("transaction");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(
    forwardedRef,
    () => ({
      focus: () => {
        inputRef.current?.focus();
        setOpen(true);
      },
      closeAndBlur: () => {
        setOpen(false);
        inputRef.current?.blur();
      },
    }),
    []
  );

  const noun = t(income ? "sourceNoun" : "merchantNoun");
  const resolvedPlaceholder = placeholder ?? t("selectMerchant");

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const searchLower = value.trim().toLowerCase();

  const matchingOptions = options.filter((opt) =>
    opt.toLowerCase().includes(searchLower)
  );

  const otherOptions = options.filter(
    (opt) => !opt.toLowerCase().includes(searchLower)
  );

  const isExactMatch = options.some(
    (opt) => opt.toLowerCase() === searchLower
  );

  return (
    <div ref={ref} className="relative w-full">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={value}
          enterKeyHint={enterKeyHint}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && onComplete) {
              e.preventDefault();
              setOpen(false);
              inputRef.current?.blur();
              onComplete();
            }
          }}
          onFocus={() => setOpen(true)}
          placeholder={resolvedPlaceholder}
          className="input-field text-base sm:text-sm pr-9 w-full"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          className="absolute right-2 p-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
          title={t("merchantListShow", { noun })}
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-60 overflow-auto rounded-xl bg-white dark:bg-gray-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 py-1">
          {value.trim() && !isExactMatch && onAdd && (
            <div className="sticky top-0 z-10 border-b border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 p-1">
              <button
                type="button"
                onClick={() => {
                  onAdd(value.trim());
                  setOpen(false);
                  inputRef.current?.blur();
                  onComplete?.();
                }}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                {t("merchantAddNew", { name: value.trim(), noun })}
              </button>
            </div>
          )}

          <div className="px-3 py-1 text-xs font-semibold text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700/60 flex justify-between items-center">
            <span>{t("merchantRecent", { noun })}</span>
            <span className="text-xs font-normal text-blue-500">{t("merchantListTag")}</span>
          </div>

          {matchingOptions.length > 0 || otherOptions.length > 0 ? (
            <ul>
              {matchingOptions.map((opt) => (
                <li key={opt}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(opt);
                      setOpen(false);
                      inputRef.current?.blur();
                      onComplete?.();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left text-sm hover:bg-blue-50 dark:hover:bg-blue-950/40 text-gray-800 dark:text-gray-200 transition-colors"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Store className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                      <span className="truncate">{opt}</span>
                    </span>
                    {value === opt && (
                      <Check className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 ml-1" />
                    )}
                  </button>
                </li>
              ))}

              {searchLower && otherOptions.length > 0 && (
                <>
                  <li className="px-3 py-1 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/50 border-t border-b border-gray-100 dark:border-gray-700/60 mt-1">
                    {t("merchantOthers", { noun, count: otherOptions.length })}
                  </li>
                  {otherOptions.map((opt) => (
                    <li key={`other-${opt}`}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(opt);
                          setOpen(false);
                          inputRef.current?.blur();
                          onComplete?.();
                        }}
                        className="w-full flex items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700/60 text-gray-600 dark:text-gray-400 transition-colors"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Store className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400 shrink-0" />
                          <span className="truncate">{opt}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </>
              )}
            </ul>
          ) : (
            <div className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400 text-center">
              {t("merchantNoSuggestions")}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default MerchantSelect;
