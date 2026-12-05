import { MONTHS, WEEKDAYS } from './constants';
import type { Day, Status } from './types';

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
