"use client";

import type { ReactNode } from "react";

/** Sticky bottom action bar shared by every onboarding step so Next stays in one spot. */
export default function OnboardingFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-auto border-t border-gray-200/70 bg-gray-50/90 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur-md dark:border-white/[0.1] dark:bg-black/90">
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
