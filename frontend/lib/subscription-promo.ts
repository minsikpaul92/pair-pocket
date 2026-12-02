export interface PromoSubscriptionLike {
  amount: number;
  promo_amount: number | null;
  promo_end_date: string | null;
  start_date?: string | null;
  next_due_date?: string | null;
  cycle?: string | null;
  interval_days?: number | null;
}

const MS_PER_DAY = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function extractDateKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

function dateKeyToUtcDay(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

function utcDayToDateKey(dayIndex: number): string {
  const d = new Date(dayIndex * MS_PER_DAY);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function dueDateKeyForMonth(
  sub: PromoSubscriptionLike,
  year: number,
  month1: number
): string {
  const targetMonthKey = `${year}-${pad2(month1)}`;
  const nextDue = extractDateKey(sub.next_due_date);
  if (nextDue && nextDue.slice(0, 7) === targetMonthKey) {
    return nextDue;
  }

  const anchor = nextDue ?? extractDateKey(sub.start_date);
  if (!anchor) {
    return `${targetMonthKey}-01`;
  }

  let stepDays: number | null = null;
  if (sub.cycle === "weekly") {
    stepDays = 7;
  } else if (sub.cycle === "biweekly") {
    stepDays = 14;
  } else if (sub.cycle === "every_x_days") {
    stepDays =
      sub.interval_days && sub.interval_days > 0 ? sub.interval_days : 7;
  }

  if (stepDays) {
    const monthStart = dateKeyToUtcDay(`${targetMonthKey}-01`);
    const monthEnd = monthStart + daysInMonth(year, month1);
    const anchorDay = dateKeyToUtcDay(anchor);
    const steps = Math.ceil((monthStart - anchorDay) / stepDays);
    const candidate = anchorDay + steps * stepDays;
    if (candidate >= monthStart && candidate < monthEnd) {
      return utcDayToDateKey(candidate);
    }
  }

  const anchorDom = Number(anchor.slice(8, 10));
  const clampedDom = Math.min(anchorDom, daysInMonth(year, month1));
  return `${targetMonthKey}-${pad2(clampedDom)}`;
}

/**
 * Resolve the YYYY-MM-DD charge date to evaluate promotional pricing against.
 *
 * - Exact date string (`YYYY-MM-DD` or ISO timestamp): evaluated as-is.
 * - Viewed month (`Date` or `YYYY-MM`): resolves the subscription's representative
 *   due date inside that month (matching backend `due_date_for_month`).
 * - Omitted: uses `next_due_date` when available, otherwise local today.
 */
export function subscriptionPromoReferenceDate(
  sub: PromoSubscriptionLike,
  reference?: Date | string
): string {
  if (typeof reference === "string") {
    const exact = extractDateKey(reference);
    if (exact) return exact;
    const monthMatch = reference.trim().match(/^(\d{4})-(\d{2})$/);
    if (monthMatch) {
      return dueDateKeyForMonth(
        sub,
        Number(monthMatch[1]),
        Number(monthMatch[2])
      );
    }
  } else if (reference instanceof Date && !Number.isNaN(reference.getTime())) {
    return dueDateKeyForMonth(
      sub,
      reference.getFullYear(),
      reference.getMonth() + 1
    );
  }

  return extractDateKey(sub.next_due_date) ?? localTodayKey();
}

export function isPromoActive(
  sub: PromoSubscriptionLike,
  reference?: Date | string
): boolean {
  if (sub.promo_amount == null) return false;
  const end = extractDateKey(sub.promo_end_date);
  // No end date → promo stays on until the user sets one.
  if (!end) return true;
  const refDate = subscriptionPromoReferenceDate(sub, reference);
  return refDate <= end;
}

export function subscriptionDisplayAmount(
  sub: PromoSubscriptionLike,
  reference?: Date | string
): number {
  if (isPromoActive(sub, reference) && sub.promo_amount != null) {
    return sub.promo_amount;
  }
  return sub.amount;
}
