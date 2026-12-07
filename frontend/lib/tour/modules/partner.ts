import type { TourModule } from "../steps";

/**
 * Partner invite & shared ledger tour.
 * Adapts cleanly for solo users (invite flow) vs already-linked partners (status & unlink).
 */
export const partnerTour: TourModule = {
  id: "partner",
  steps: [
    {
      id: "partner.why",
      target: "settings-partner",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "partner" }],
      advanceOn: "next",
      allowInteraction: false,
    },
    {
      id: "partner.invite",
      target: "settings-partner",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "partner" }],
      advanceOn: "next",
      allowInteraction: false,
      when: (ctx) => !ctx.hasPartner,
    },
    {
      id: "partner.email",
      target: "invite-form",
      setup: [{ action: "openInviteModal" }],
      advanceOn: "next",
      allowInteraction: false,
      when: (ctx) => !ctx.hasPartner,
    },
    {
      id: "partner.send",
      target: "invite-send",
      setup: [{ action: "openInviteModal" }],
      advanceOn: "next",
      allowInteraction: false,
      when: (ctx) => !ctx.hasPartner,
    },
    {
      id: "partner.linked",
      target: "settings-partner",
      setup: [{ action: "closeModals" }, { action: "openSettingsTab", tab: "partner" }],
      advanceOn: "next",
      allowInteraction: false,
      when: (ctx) => ctx.hasPartner,
    },
  ],
  topics: [
    { id: "shared", stepId: "partner.why" },
    { id: "invite", stepId: "partner.email" },
    { id: "manage", stepId: "partner.linked" },
  ],
};
