// Run: node scripts/check-subscription-promo.ts  (Node 22+ strips types)
import assert from "node:assert/strict";
// @ts-ignore Node strips types and needs the .ts extension
import { isPromoActive, subscriptionDisplayAmount, subscriptionPromoReferenceDate, type PromoSubscriptionLike } from "../lib/subscription-promo.ts";

const baseSub: PromoSubscriptionLike = {
  amount: 20,
  promo_amount: 10,
  promo_end_date: "2027-01-15T00:00:00",
  start_date: "2026-01-10T00:00:00",
  next_due_date: "2026-12-10T00:00:00",
  cycle: "monthly",
};

// Active promo in current month & before promo_end_date
assert.equal(subscriptionPromoReferenceDate(baseSub, new Date(2026, 11, 1)), "2026-12-10");
assert.equal(isPromoActive(baseSub, new Date(2026, 11, 1)), true);
assert.equal(subscriptionDisplayAmount(baseSub, new Date(2026, 11, 1)), 10);

assert.equal(subscriptionPromoReferenceDate(baseSub, new Date(2027, 0, 1)), "2027-01-10");
assert.equal(isPromoActive(baseSub, new Date(2027, 0, 1)), true);
assert.equal(subscriptionDisplayAmount(baseSub, new Date(2027, 0, 1)), 10);

// Expired promo in month after promo_end_date
assert.equal(subscriptionPromoReferenceDate(baseSub, new Date(2027, 1, 1)), "2027-02-10");
assert.equal(isPromoActive(baseSub, new Date(2027, 1, 1)), false);
assert.equal(subscriptionDisplayAmount(baseSub, new Date(2027, 1, 1)), 20);

// Exact boundary: due date == promo_end_date is still promo; day after is regular
assert.equal(isPromoActive(baseSub, "2027-01-15T00:00:00"), true);
assert.equal(subscriptionDisplayAmount(baseSub, "2027-01-15T00:00:00"), 10);
assert.equal(isPromoActive(baseSub, "2027-01-16T00:00:00"), false);
assert.equal(subscriptionDisplayAmount(baseSub, "2027-01-16T00:00:00"), 20);

// Promo ends mid-month BEFORE billing day: Dec charge (10th) > Dec 5th => regular price
const midMonthEnd: PromoSubscriptionLike = {
  ...baseSub,
  promo_end_date: "2026-12-05T00:00:00",
};
assert.equal(isPromoActive(midMonthEnd, new Date(2026, 11, 1)), false);
assert.equal(subscriptionDisplayAmount(midMonthEnd, new Date(2026, 11, 1)), 20);
// Previous month (Nov 10 <= Dec 5) still shows promo
assert.equal(isPromoActive(midMonthEnd, new Date(2026, 10, 1)), true);
assert.equal(subscriptionDisplayAmount(midMonthEnd, new Date(2026, 10, 1)), 10);

// Already paid this month so next_due_date moved to Jan (post-promo), viewing Dec still shows promo
const paidThisMonth: PromoSubscriptionLike = {
  ...baseSub,
  next_due_date: "2027-01-10T00:00:00",
  promo_end_date: "2026-12-12T00:00:00",
};
assert.equal(isPromoActive(paidThisMonth, new Date(2026, 11, 1)), true);
assert.equal(subscriptionDisplayAmount(paidThisMonth, new Date(2026, 11, 1)), 10);
assert.equal(isPromoActive(paidThisMonth, new Date(2027, 0, 1)), false);
assert.equal(subscriptionDisplayAmount(paidThisMonth, new Date(2027, 0, 1)), 20);

// $0 promo: active => 0, expired => regular
const zeroPromo: PromoSubscriptionLike = {
  ...baseSub,
  promo_amount: 0,
  promo_end_date: "2027-01-15T00:00:00",
};
assert.equal(isPromoActive(zeroPromo, "2026-12"), true);
assert.equal(subscriptionDisplayAmount(zeroPromo, "2026-12"), 0);
assert.equal(isPromoActive(zeroPromo, "2027-02"), false);
assert.equal(subscriptionDisplayAmount(zeroPromo, "2027-02"), 20);

// Open-ended promo (no promo_end_date): stays active in all months
const openEndedPromo: PromoSubscriptionLike = {
  ...baseSub,
  promo_amount: 7.5,
  promo_end_date: null,
};
assert.equal(isPromoActive(openEndedPromo, new Date(2030, 5, 1)), true);
assert.equal(subscriptionDisplayAmount(openEndedPromo, new Date(2030, 5, 1)), 7.5);

const openEndedZero: PromoSubscriptionLike = {
  ...baseSub,
  promo_amount: 0,
  promo_end_date: null,
};
assert.equal(isPromoActive(openEndedZero, new Date(2030, 5, 1)), true);
assert.equal(subscriptionDisplayAmount(openEndedZero, new Date(2030, 5, 1)), 0);

// No promo
const noPromo: PromoSubscriptionLike = {
  ...baseSub,
  promo_amount: null,
  promo_end_date: null,
};
assert.equal(isPromoActive(noPromo, new Date(2026, 11, 1)), false);
assert.equal(subscriptionDisplayAmount(noPromo, new Date(2026, 11, 1)), 20);

// Month-end day clamping (non-leap vs leap year)
const monthEndSub: PromoSubscriptionLike = {
  ...baseSub,
  start_date: "2026-01-31T00:00:00",
  next_due_date: "2026-01-31T00:00:00",
  promo_end_date: "2028-02-28T00:00:00",
};
assert.equal(subscriptionPromoReferenceDate(monthEndSub, "2026-02"), "2026-02-28");
assert.equal(subscriptionPromoReferenceDate(monthEndSub, "2028-02"), "2028-02-29");
assert.equal(isPromoActive(monthEndSub, "2028-02"), false);

// Weekly / every_x_days cycles
const weeklySub: PromoSubscriptionLike = {
  amount: 15,
  promo_amount: 5,
  promo_end_date: "2027-01-05T00:00:00",
  start_date: "2026-12-03T00:00:00",
  next_due_date: "2026-12-10T00:00:00",
  cycle: "weekly",
};
assert.equal(subscriptionPromoReferenceDate(weeklySub, "2026-12"), "2026-12-10");
assert.equal(subscriptionPromoReferenceDate(weeklySub, "2027-01"), "2027-01-07");
assert.equal(isPromoActive(weeklySub, "2027-01"), false);

console.log("subscription promo ok");
