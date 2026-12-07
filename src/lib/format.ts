import { MONTHS, WEEKDAYS } from './constants';
import type { Booking, Day, Status } from './types';

export const pad = (n: number) => String(n).padStart(2, '0');
export const peso = (n: number) => `₱${Number(n).toLocaleString()}`;
export const digitsOnly = (s: string) => s.replace(/[^0-9]/g, '');

export const toDay = (d: Date): Day => ({
  key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
  month: MONTHS[d.getMonth()],
  num: d.getDate(),
  weekday: WEEKDAYS[d.getDay()],
});

export const getNextDays = (count = 7): Day[] =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    return toDay(d);
  });

export const labelFromKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
};

export const getSteps = (status: Status) => [
  { id: 'received', task: 'Booking received', done: true },
  { id: 'inspect', task: 'Inspection and diagnosis', done: status !== 'Pending' },
  ...(status === 'Delayed' ? [{ id: 'delayed', task: 'Delayed (see reason above)', done: true }] : []),
  { id: 'work', task: 'Service work', done: status === 'Completed' },
  { id: 'ready', task: 'Ready for pickup', done: status === 'Completed' },
];

export const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// Philippine mobile numbers. Accepts 0917..., 917..., +63917... or 63917...
// (spaces/dashes ignored) and returns 09XXXXXXXXX, '' for empty input, or null
// when invalid. Mirrors normalize_ph_mobile() in the database.
export const normalizePhone = (raw: string): string | null => {
  let d = digitsOnly(raw);
  if (!d) return '';
  if (/^639\d{9}$/.test(d)) d = `0${d.slice(2)}`;
  else if (/^9\d{9}$/.test(d)) d = `0${d}`;
  return /^09\d{9}$/.test(d) ? d : null;
};

// 09171234567 -> 0917 123 4567
export const formatPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p);

// A booking made at the front desk for a guest without an account.
export const isWalkIn = (b: Booking) => b.customer_id === null;
