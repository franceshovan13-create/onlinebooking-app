import { ALL_SLOTS, FLEX_WINDOWS } from './constants';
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
  return new Set(Object.keys(perDay).filter((k) => perDay[k] >= ALL_SLOTS.length));
};

// One-off closed days (holidays), as a set of date keys.
export const closedDays = (closures: Closure[]) => new Set(closures.map((c) => c.day));

// Readable name for a time_slot value: "Anytime morning (8 AM – 12 PM)" for a window, else the time.
export const slotLabel = (slot: string) => {
  const w = FLEX_WINDOWS.find((x) => x.value === slot);
  return w ? `${w.title} (${w.range})` : slot;
};
