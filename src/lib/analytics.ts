import { ALL_SLOTS, WEEKDAYS } from './constants';
import { toDay } from './format';
import type { Booking, DiscountKind } from './types';

// Staff Overview analytics, worked out from the bookings already loaded.
// `start` is the first day of the period (YYYY-MM-DD, '' = all time).

const weekdayOf = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

// Who a booking belongs to: the account, or the phone number of a guest walk-in.
const customerKey = (b: Booking) => b.customer_id ?? (b.walk_in_phone ? `guest:${b.walk_in_phone}` : null);

export type Count = { label: string; count: number };

// Appointments whose day has come (start..today), not counting cancellations.
const appointments = (bookings: Booking[], start: string, todayKey: string) =>
  bookings.filter((b) => b.service_date >= start && b.service_date <= todayKey && b.status !== 'Cancelled');

// Appointments per weekday, Monday first.
export function busiestWeekdays(bookings: Booking[], start: string, todayKey: string): Count[] {
  const counts = new Array(7).fill(0) as number[];
  appointments(bookings, start, todayKey).forEach((b) => (counts[weekdayOf(b.service_date)] += 1));
  return [1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: WEEKDAYS[d], count: counts[d] }));
}

// Appointments per time slot, in the order of the day.
export function busiestSlots(bookings: Booking[], start: string, todayKey: string): Count[] {
  const counts = new Map<string, number>();
  appointments(bookings, start, todayKey).forEach((b) => counts.set(b.time_slot, (counts.get(b.time_slot) ?? 0) + 1));
  return ALL_SLOTS.map((slot) => ({ label: slot, count: counts.get(slot) ?? 0 }));
}

// Customers served (a completed job) in the period: how many were new (their
// first completed job ever falls in the period) and how many are repeat
// customers (two or more completed jobs in total).
export function customerStats(bookings: Booking[], start: string) {
  const done = bookings.filter((b) => b.status === 'Completed');
  const firstVisit = new Map<string, string>();
  const visits = new Map<string, number>();
  done.forEach((b) => {
    const key = customerKey(b);
    if (!key) return;
    const day = toDay(new Date(b.updated_at)).key;
    if (!firstVisit.has(key) || day < firstVisit.get(key)!) firstVisit.set(key, day);
    visits.set(key, (visits.get(key) ?? 0) + 1);
  });
  const served = new Set(done.filter((b) => toDay(new Date(b.updated_at)).key >= start).map(customerKey).filter((k): k is string => !!k));
  const list = [...served];
  const fresh = list.filter((k) => firstVisit.get(k)! >= start).length;
  const repeat = list.filter((k) => visits.get(k)! >= 2).length;
  return { served: list.length, fresh, repeat, repeatRate: list.length ? repeat / list.length : 0 };
}

// Discounts on jobs completed in the period, by kind.
export function discountStats(bookings: Booking[], start: string) {
  const kinds: Record<Exclude<DiscountKind, ''>, { count: number; amount: number }> = {
    promo: { count: 0, amount: 0 },
    senior: { count: 0, amount: 0 },
    pwd: { count: 0, amount: 0 },
    loyalty: { count: 0, amount: 0 },
  };
  let total = 0;
  bookings
    .filter((b) => b.status === 'Completed' && b.discount_kind && toDay(new Date(b.updated_at)).key >= start)
    .forEach((b) => {
      const amount = Number(b.discount_total ?? 0);
      const row = kinds[b.discount_kind as Exclude<DiscountKind, ''>];
      row.count += 1;
      row.amount += amount;
      total += amount;
    });
  return { total, kinds };
}
