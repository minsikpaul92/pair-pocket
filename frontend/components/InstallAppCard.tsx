"use client";

import { Download, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/lib/useEscapeKey";
import type { InstallEnv, InstallState } from "@/lib/useInstallPrompt";

const STEP_KEYS: Partial<Record<InstallEnv, string>> = {
  ios: "installIos",
  macSafari: "installMac",
  chromium: "installBrowser",
};

/**
 * "Add to home screen" card for Settings. The page decides where it sits
 * (first until the app is added, then just above the data reset card).
 */
export default function InstallAppCard({ install }: { install: InstallState }) {
  const t = useTranslations("settingsPage");
  const [stepsOpen, setStepsOpen] = useState(false);
  useEscapeKey(() => setStepsOpen(false), stepsOpen);

  const { env, done, standalone, canPrompt } = install;
  if (!env) return null;

  // Browsers that cannot install get a hint and no button.
  const canGuide = env !== "inApp" && env !== "other";
  const stepKey = STEP_KEYS[env];

  const help = standalone
    ? t("installHelpStandalone")
    : done
      ? t("installHelpDone")
      : env === "inApp"
        ? t("installHelpInApp")
        : env === "other"
          ? t("installHelpOther")
          : t("installHelp");

  return (
    <section className="card-inset p-5 space-y-3">
      <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
        <Smartphone className="h-5 w-5 text-blue-500" />
        <h2 className="text-base font-semibold text-gray-900 dark:text-white">
          {t("installTitle")}
        </h2>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">{help}</p>
      {canGuide && !standalone && (
        <Button
          type="button"
          variant="secondary"
          className="w-full bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 text-blue-800 dark:text-blue-200 border border-blue-200/80 dark:border-blue-800/50"
          onClick={() => (canPrompt ? void install.promptInstall() : setStepsOpen(true))}
        >
          <Download />
          {canPrompt ? t("installCta") : t("installStepsCta")}
        </Button>
      )}
      {!done && (
        <button
          type="button"
          onClick={install.markDone}
          className="block mx-auto text-xs text-gray-500 dark:text-gray-400 underline underline-offset-4 whitespace-nowrap"
        >
          {t("installAlready")}
        </button>
      )}

      {stepsOpen && stepKey && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={() => setStepsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-steps-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 shadow-xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="install-steps-title"
              className="text-base font-semibold text-gray-900 dark:text-white"
            >
              {t("installTitle")}
            </h3>
            <ol className="space-y-3">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/40 text-xs font-semibold text-blue-600 dark:text-blue-300">
                    {n}
                  </span>
                  <span className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                    {t(`${stepKey}${n}`)}
                  </span>
                </li>
              ))}
            </ol>
            <Button type="button" className="w-full" onClick={() => setStepsOpen(false)}>
              {t("installGotIt")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
