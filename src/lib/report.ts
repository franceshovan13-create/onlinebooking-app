import { colors } from '../ui/theme';
import { MONTHS } from './constants';
import { fmtDateTime, labelFromKey, pad, toDay } from './format';
import { esc, extrasTotal, isPaid, itemsOf, money, paymentLabel, receiptTotals } from './receipt';
import type { Booking, BookingItem } from './types';

// Monthly sales report for staff. A sale is a Completed job, counted on the day
// it was completed (closed bookings never change again, except for recording
// the payment, which leaves updated_at alone). Amounts are the job's final
// total: booked services + approved parts and labour + any adjustment.

export type MonthKey = { year: number; month: number }; // month is 0-11

export const thisMonth = (): MonthKey => {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() };
};
export const shiftMonth = (m: MonthKey, by: number): MonthKey => {
  const d = new Date(m.year, m.month + by, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
};
export const monthLabel = (m: MonthKey) => `${MONTHS[m.month]} ${m.year}`;
const monthPrefix = (m: MonthKey) => `${m.year}-${pad(m.month + 1)}`;

// The day a closed job was completed (device time; the shop is in PH time).
export const completedDay = (b: Booking) => toDay(new Date(b.updated_at)).key;

export type SalesRow = { label: string; count: number; amount: number };
export type SalesReport = {
  month: MonthKey;
  jobs: number;
  total: number;
  services: number; // booked service prices
  extras: number; // approved parts and labour
  adjustments: number; // discounts (negative) and extra charges
  collected: number;
  outstanding: number;
  outstandingJobs: number;
  average: number;
  byMethod: SalesRow[]; // paid jobs by payment method, plus unpaid
  byService: SalesRow[]; // service lines (each booked service once, at its booked price)
  byDay: SalesRow[]; // days with sales, in order; label is YYYY-MM-DD
  jobsList: Booking[]; // the month's completed jobs, oldest first
};

export function salesReport(bookings: Booking[], items: BookingItem[], month: MonthKey): SalesReport {
  const prefix = monthPrefix(month);
  const jobsList = bookings
    .filter((b) => b.status === 'Completed' && completedDay(b).startsWith(prefix))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));

  let total = 0;
  let services = 0;
  let extras = 0;
  let collected = 0;
  let outstandingJobs = 0;
  const methods = new Map<string, SalesRow>();
  const svc = new Map<string, SalesRow>();
  const days = new Map<string, SalesRow>();
  const add = (map: Map<string, SalesRow>, label: string, amount: number) => {
    const row = map.get(label) ?? { label, count: 0, amount: 0 };
    row.count += 1;
    row.amount += amount;
    map.set(label, row);
  };

  for (const b of jobsList) {
    const list = itemsOf(items, b.id);
    const amount = receiptTotals(b, list).total;
    total += amount;
    services += Number(b.price);
    extras += extrasTotal(list);
    if (isPaid(b)) collected += amount;
    else outstandingJobs += 1;
    add(methods, paymentLabel(b.payment_method), amount);
    add(days, completedDay(b), amount);
    b.services.forEach((sv) => add(svc, sv.title, Number(sv.price)));
  }

  const order = ['Cash', 'GCash', 'Card', 'Paid', 'Unpaid'];
  return {
    month,
    jobs: jobsList.length,
    total,
    services,
    extras,
    adjustments: total - services - extras,
    collected,
    outstanding: total - collected,
    outstandingJobs,
    average: jobsList.length ? total / jobsList.length : 0,
    byMethod: [...methods.values()].sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)),
    byService: [...svc.values()].sort((a, b) => b.amount - a.amount || b.count - a.count),
    byDay: [...days.values()].sort((a, b) => a.label.localeCompare(b.label)),
    jobsList,
  };
}

// A printable sales report (A4), shared as a PDF or printed on web.
export function reportHtml(r: SalesReport, items: BookingItem[], preparedBy: string) {
  const row = (cells: string[], cls = '') => `<tr${cls ? ` class="${cls}"` : ''}>${cells.map((c, i) => `<td${i > 0 ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`;
  const head = (cells: string[]) => `<tr class="head">${cells.map((c, i) => `<th${i > 0 ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr>`;
  const table = (title: string, header: string[], rows: string[], empty = 'None this month.') =>
    `<h2>${esc(title)}</h2><table>${head(header)}${rows.length ? rows.join('') : `<tr><td colspan="${header.length}" class="empty">${esc(empty)}</td></tr>`}</table>`;

  const summary = [
    ['Completed jobs', String(r.jobs)],
    ['Booked services', money(r.services)],
    ['Parts and labour', money(r.extras)],
    ...(Math.abs(r.adjustments) >= 0.005 ? [[r.adjustments < 0 ? 'Discounts' : 'Adjustments', `${r.adjustments < 0 ? '−' : '+'}${money(Math.abs(r.adjustments))}`]] : []),
    ['Total sales', money(r.total)],
    ['Collected', money(r.collected)],
    ['Awaiting payment', `${money(r.outstanding)} (${r.outstandingJobs} job${r.outstandingJobs === 1 ? '' : 's'})`],
    ['Average per job', money(r.average)],
  ];

  return `<!doctype html><html><head><meta charset="utf-8"><title>Sales report ${esc(monthLabel(r.month))}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { size: A4; margin: 28px; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: ${colors.ink}; margin: 0; padding: 24px; font-size: 12px; }
  .wrap { max-width: 720px; margin: 0 auto; }
  .brand { font-size: 11px; letter-spacing: 2px; font-weight: 700; color: ${colors.sub}; }
  h1 { font-size: 22px; margin: 6px 0 2px; }
  h2 { font-size: 13px; margin: 22px 0 6px; text-transform: uppercase; letter-spacing: 1px; color: ${colors.sub}; }
  .muted { color: ${colors.sub}; margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-weight: 600; color: ${colors.sub}; padding: 6px 0; border-bottom: 1px solid ${colors.ink}; }
  td { padding: 6px 0; border-top: 1px solid ${colors.line}; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; padding-left: 12px; }
  tr.total td { font-weight: 700; border-top: 2px solid ${colors.ink}; }
  .empty { color: ${colors.hint}; }
  .foot { margin-top: 28px; font-size: 10px; color: ${colors.hint}; }
</style></head><body><div class="wrap">
  <div class="brand">MOTOCARE · C-19 MOTOR SHOP</div>
  <h1>Sales report · ${esc(monthLabel(r.month))}</h1>
  <p class="muted">Completed jobs by completion date. Prepared by ${esc(preparedBy)} on ${esc(fmtDateTime(new Date().toISOString()))}.</p>

  <h2>Summary</h2>
  <table>${summary.map(([k, v]) => row([esc(k), esc(v)], k === 'Total sales' ? 'total' : '')).join('')}</table>

  ${table('By payment method', ['Method', 'Jobs', 'Amount'], r.byMethod.map((m) => row([esc(m.label), String(m.count), money(m.amount)])))}
  ${table('By service', ['Service', 'Times', 'Booked price'], r.byService.map((m) => row([esc(m.label), String(m.count), money(m.amount)])))}
  ${table('By day', ['Day', 'Jobs', 'Sales'], [...r.byDay.map((d) => row([esc(labelFromKey(d.label)), String(d.count), money(d.amount)])), ...(r.byDay.length ? [row(['Total', String(r.jobs), money(r.total)], 'total')] : [])])}
  ${table(
    'Jobs',
    ['Ticket · customer · services', 'Payment', 'Total'],
    r.jobsList.map((b) =>
      row([
        `${esc(b.ticket)} · ${esc(labelFromKey(completedDay(b)))}<br>${esc(b.profiles?.full_name || '-')} · ${esc(b.service_title)}`,
        esc(paymentLabel(b.payment_method)),
        money(receiptTotals(b, itemsOf(items, b.id)).total),
      ])
    )
  )}
  <div class="foot">Service prices are as booked; parts and labour count only when the customer approved them.</div>
</div></body></html>`;
}
