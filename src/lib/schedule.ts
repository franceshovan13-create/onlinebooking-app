import { TIME_SLOTS } from './constants';
import { toDay } from './format';
import type { Closure, TakenSlot } from './types';

// "YYYY-MM-DD" for today plus `days` (device date; the shop and its customers are in PH time).
export const dayKeyFromToday = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDay(d).key;
};

// Dates where every time slot is already taken.
export const fullDays = (taken: TakenSlot[]) => {
  const perDay: Record<string, number> = {};
  taken.forEach((t) => {
    perDay[t.service_date] = (perDay[t.service_date] ?? 0) + 1;
  });
  return new Set(Object.keys(perDay).filter((k) => perDay[k] >= TIME_SLOTS.length));
};

// One-off closed days (holidays), as a set of date keys.
export const closedDays = (closures: Closure[]) => new Set(closures.map((c) => c.day));
