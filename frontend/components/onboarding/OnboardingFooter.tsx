"use client";

import type { ReactNode } from "react";

/** Sticky bottom action bar shared by every onboarding step so Next stays in one spot. */
export default function OnboardingFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-auto bg-gray-50 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] dark:bg-black">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-4 h-4 bg-linear-to-t from-gray-50 to-transparent dark:from-black"
      />
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
