import { printColors as colors } from '../ui/theme';
import { MONTHS } from './constants';
import { fmtDateTime, formatPhone, labelFromKey, pad, toDay } from './format';
import { esc, extrasTotal, isPaid, itemsOf, money, paymentLabel, receiptTotals } from './receipt';
import type { Booking, BookingItem } from './types';

// Monthly sales report for staff. A sale is a Completed job, counted on the day
// it was completed (closed bookings never change again, except for recording
// the payment, which leaves updated_at alone). Amounts are the job's final
// total: booked services + approved parts and labour − discount ± any
// adjustment.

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
  discounts: number; // promo, senior/PWD and loyalty discounts (positive pesos)
  discountJobs: number;
  adjustments: number; // other price changes typed in by staff (negative = cheaper)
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
  let discounts = 0;
  let discountJobs = 0;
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
    const totals = receiptTotals(b, list);
    const amount = totals.total;
    total += amount;
    discounts += totals.discount;
    if (totals.discount > 0) discountJobs += 1;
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
    discounts,
    discountJobs,
    adjustments: total - services - extras + discounts,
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
    ...(r.discounts > 0 ? [[`Discounts (${r.discountJobs} job${r.discountJobs === 1 ? '' : 's'})`, `−${money(r.discounts)}`]] : []),
    ...(Math.abs(r.adjustments) >= 0.005 ? [[r.adjustments < 0 ? 'Other discounts' : 'Adjustments', `${r.adjustments < 0 ? '−' : '+'}${money(Math.abs(r.adjustments))}`]] : []),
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

// ---------------------------------------------------------------------------
// CSV exports (open in Excel or Google Sheets)
// ---------------------------------------------------------------------------

// One CSV cell: quoted when needed; a leading = + - @ is escaped so a
// spreadsheet never runs it as a formula.
const cell = (v: string | number | null | undefined) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
// The byte-order mark makes Excel read the file as UTF-8 (₱, ñ).
const toCsv = (rows: (string | number | null | undefined)[][]) => '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

const DISCOUNT_NAMES: Record<Booking['discount_kind'], string> = { '': '', promo: 'Promo', senior: 'Senior citizen', pwd: 'PWD', loyalty: 'Loyalty' };

// The month's completed jobs, one row each (same jobs as the sales report).
export function salesCsv(r: SalesReport, items: BookingItem[]) {
  const header = [
    'Ticket', 'Completed', 'Appointment', 'Customer', 'Mobile', 'Motorcycle', 'Plate', 'Services', 'Mechanic',
    'Services (PHP)', 'Parts and labour (PHP)', 'Discount type', 'Discount code', 'Discount (PHP)', 'Adjustment (PHP)', 'Total (PHP)',
    'Payment', 'Paid at', 'Online reference',
  ];
  const rows = r.jobsList.map((b) => {
    const list = itemsOf(items, b.id);
    const totals = receiptTotals(b, list);
    return [
      b.ticket,
      fmtDateTime(b.updated_at),
      `${b.service_date} ${b.time_slot}`,
      b.profiles?.full_name ?? '',
      b.profiles?.phone ? formatPhone(b.profiles.phone) : '',
      b.motorcycles?.model ?? '',
      b.motorcycles?.plate ?? '',
      b.service_title,
      b.mechanic?.full_name ?? '',
      Number(b.price),
      extrasTotal(list),
      DISCOUNT_NAMES[b.discount_kind] ?? '',
      b.discount_kind === 'promo' ? b.discount_code : '', // senior / PWD ID numbers stay out of exports
      totals.discount,
      totals.adjustment,
      totals.total,
      paymentLabel(b.payment_method),
      b.paid_at ? fmtDateTime(b.paid_at) : '',
      b.payment_ref,
    ];
  });
  return toCsv([header, ...rows, [], ['Total', '', '', '', '', '', '', '', '', r.services, r.extras, '', '', r.discounts, r.adjustments, r.total]]);
}

// Every booking with an appointment in the month, whatever its status.
export function bookingsCsv(bookings: Booking[], month: MonthKey) {
  const prefix = monthPrefix(month);
  const list = bookings.filter((b) => b.service_date.startsWith(prefix)).sort((a, b) => a.service_date.localeCompare(b.service_date) || a.time_slot.localeCompare(b.time_slot));
  const header = ['Ticket', 'Date', 'Time', 'Status', 'Customer', 'Mobile', 'Walk-in', 'Motorcycle', 'Plate', 'Services', 'Booked price (PHP)', 'Discount type', 'Final price (PHP)', 'Mechanic', 'Booked on', 'Cancel reason'];
  const rows = list.map((b) => [
    b.ticket,
    b.service_date,
    b.time_slot,
    b.status,
    b.profiles?.full_name ?? '',
    b.profiles?.phone ? formatPhone(b.profiles.phone) : '',
    b.customer_id ? 'No' : 'Yes',
    b.motorcycles?.model ?? '',
    b.motorcycles?.plate ?? '',
    b.service_title,
    Number(b.price),
    DISCOUNT_NAMES[b.discount_kind] ?? '',
    b.status === 'Completed' ? Number(b.final_price ?? b.price) : null,
    b.mechanic?.full_name ?? '',
    fmtDateTime(b.created_at),
    b.cancel_reason,
  ]);
  return { csv: toCsv([header, ...rows]), count: list.length };
}

export const csvName = (kind: 'sales' | 'bookings', month: MonthKey) => `motocare-${kind}-${monthPrefix(month)}.csv`;
