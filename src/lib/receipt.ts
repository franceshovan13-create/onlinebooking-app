import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { printColors as colors } from '../ui/theme';
import { discountLabel, discountOn } from './discount';
import { fmtDateTime, formatPhone, labelFromKey } from './format';
import type { Booking, BookingItem, PaymentMethod, Review } from './types';

// The receipt is the booked services' prices plus the approved parts and
// labour added on the job (pending and declined items don't count), less the
// job's discount (promo, senior/PWD, loyalty). A completed job's final price
// may still differ (a price staff typed in); that difference shows as an
// adjustment.

export const itemsOf = (items: BookingItem[], bookingId: string) => items.filter((i) => i.booking_id === bookingId);
export const approvedOf = (list: BookingItem[]) => list.filter((i) => i.approval === 'approved');
export const pendingOf = (list: BookingItem[]) => list.filter((i) => i.approval === 'pending');
export const lineTotal = (i: BookingItem) => i.qty * Number(i.unit_price);
// Approved items only.
export const extrasTotal = (list: BookingItem[]) => approvedOf(list).reduce((sum, i) => sum + lineTotal(i), 0);
export const pendingTotal = (list: BookingItem[]) => pendingOf(list).reduce((sum, i) => sum + lineTotal(i), 0);

export function receiptTotals(b: Booking, list: BookingItem[]) {
  const subtotal = Number(b.price) + extrasTotal(list);
  const completed = b.status === 'Completed';
  // Completed: the amount the database recorded. Open: an estimate (a loyalty
  // reward is only known once the job is completed).
  const discount = completed ? Number(b.discount_total ?? 0) : discountOn(b, subtotal);
  const total = completed ? Number(b.final_price ?? b.price) : subtotal - discount;
  const adjustment = Math.round((total - (subtotal - discount)) * 100) / 100;
  return { subtotal, discount, discountLabel: discount > 0 ? discountLabel(b) : '', total, adjustment };
}

export const PAYMENT_METHODS: { key: Exclude<PaymentMethod, 'other'>; label: string }[] = [
  { key: 'cash', label: 'Cash' },
  { key: 'gcash', label: 'GCash' },
  { key: 'maya', label: 'Maya' },
  { key: 'card', label: 'Card' },
];
const PAYMENT_LABELS: Record<Booking['payment_method'], string> = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card', other: 'Paid', '': 'Unpaid' };
export const paymentLabel = (m: Booking['payment_method']) => PAYMENT_LABELS[m] ?? 'Paid';
export const isPaid = (b: Booking) => b.payment_method !== '';

// "2 × Oil filter", or just the name for a single item.
export const itemLabel = (i: BookingItem) => (i.qty > 1 ? `${i.qty} × ${i.description}` : i.description);

export const money = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// A printable one-page receipt.
export function receiptHtml(b: Booking, list: BookingItem[], review?: Review) {
  const { subtotal, discount, discountLabel: discountName, total, adjustment } = receiptTotals(b, list);
  const row = (label: string, value: string, opts: { strong?: boolean; sub?: string } = {}) =>
    `<tr${opts.strong ? ' class="strong"' : ''}><td>${esc(label)}${opts.sub ? `<div class="sub">${esc(opts.sub)}</div>` : ''}</td><td class="num">${esc(value)}</td></tr>`;

  const approved = approvedOf(list);
  const paid = isPaid(b);
  const lines = [
    ...b.services.map((sv) => row(sv.title, money(Number(sv.price)), { sub: 'Service' })),
    ...approved.map((i) => row(itemLabel(i), money(lineTotal(i)), { sub: `${i.kind === 'part' ? 'Part' : 'Labour'}${i.qty > 1 ? ` · ${money(Number(i.unit_price))} each` : ''}` })),
  ];
  const totals = [
    ...(approved.length > 0 || adjustment !== 0 || discount > 0 ? [row('Subtotal', money(subtotal))] : []),
    ...(discount > 0 ? [row(discountName, `−${money(discount)}`)] : []),
    ...(adjustment !== 0 ? [row(adjustment < 0 ? 'Other discount' : 'Adjustment', `${adjustment < 0 ? '−' : '+'}${money(Math.abs(adjustment))}`)] : []),
    row(paid ? 'Total paid' : 'Amount due', money(total), { strong: true }),
  ];
  const info = [
    ['Ticket', b.ticket],
    ['Completed', fmtDateTime(b.updated_at)],
    ['Appointment', `${labelFromKey(b.service_date)}, ${b.time_slot}`],
    ['Customer', b.profiles?.full_name || '-'],
    ...(b.profiles?.phone ? [['Mobile', formatPhone(b.profiles.phone)]] : []),
    ['Motorcycle', `${b.motorcycles?.model ?? '-'} (${b.motorcycles?.plate ?? '-'})`],
    ...(b.final_odometer !== null ? [['Odometer', `${b.final_odometer.toLocaleString()} km`]] : []),
    ...(b.mechanic ? [['Mechanic', b.mechanic.full_name]] : []),
    ['Payment', paid ? `${paymentLabel(b.payment_method)}${b.paid_at ? `, ${fmtDateTime(b.paid_at)}` : ''}` : 'Not paid yet'],
  ];

  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${esc(b.ticket)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { margin: 24px; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: ${colors.ink}; margin: 0; padding: 24px; }
  .wrap { max-width: 480px; margin: 0 auto; }
  .brand { font-size: 11px; letter-spacing: 2px; font-weight: 700; color: ${colors.sub}; }
  h1 { font-size: 22px; margin: 6px 0 2px; }
  .muted { color: ${colors.sub}; font-size: 13px; margin: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 18px; }
  td { padding: 8px 0; border-top: 1px solid ${colors.line}; vertical-align: top; }
  td.num { text-align: right; white-space: nowrap; padding-left: 12px; }
  .info td:first-child { color: ${colors.sub}; }
  .sub { color: ${colors.hint}; font-size: 11px; margin-top: 2px; }
  tr.strong td { font-size: 16px; font-weight: 700; border-top: 2px solid ${colors.ink}; }
  .note { margin-top: 18px; font-size: 13px; color: ${colors.sub}; }
  .foot { margin-top: 28px; font-size: 11px; color: ${colors.hint}; text-align: center; }
</style></head><body><div class="wrap">
  <div class="brand">MOTOCARE · C-19 MOTOR SHOP</div>
  <h1>${paid ? 'Official receipt' : 'Statement of account'}</h1>
  <p class="muted">${esc(b.ticket)} · ${esc(fmtDateTime(b.updated_at))}</p>
  <table class="info">${info.map(([k, v]) => row(k, v)).join('')}</table>
  <table>${lines.join('')}${totals.join('')}</table>
  ${b.mechanic_notes ? `<p class="note"><strong>Mechanic's notes:</strong> ${esc(b.mechanic_notes)}</p>` : ''}
  ${review ? `<p class="note"><strong>Your rating:</strong> ${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</p>` : ''}
  <div class="foot">Thank you for choosing C-19 Motor Shop.</div>
</div></body></html>`;
}

// Phones: save the receipt as a PDF and open the share sheet (save to Files,
// send by Messenger, print...). Web: opens the print dialog.
export async function shareReceipt(b: Booking, list: BookingItem[], review?: Review) {
  await shareHtml(receiptHtml(b, list, review), `Receipt ${b.ticket}`);
}

// Phones: render the page to a PDF and open the share sheet. Web: open it in a
// new tab and show the print dialog, where "Save as PDF" is one of the printers.
export async function shareHtml(html: string, title: string) {
  if (Platform.OS === 'web') {
    const w = window.open('', '_blank');
    if (!w) throw new Error('Allow pop-ups for this site to print or save the page.');
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { UTI: 'com.adobe.pdf', mimeType: 'application/pdf', dialogTitle: title });
  } else {
    await Print.printAsync({ uri });
  }
}

// Saves a text file (e.g. a CSV export). Phones: write it to the cache and
// open the share sheet (save to Files / Drive, send by email). Web: download it.
export async function shareTextFile(text: string, name: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType, UTI: 'public.comma-separated-values-text', dialogTitle: name });
}
