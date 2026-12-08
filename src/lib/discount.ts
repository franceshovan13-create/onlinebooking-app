import { peso } from './format';
import { t } from './i18n';
import type { Booking, DiscountKind, PromoCode, PromoTerms, ShopSettings } from './types';

// Discounts: one per job. The database works out the amount when the job is
// completed (discount_total) and takes it off final_price; before that the app
// shows an estimate from the same rule. See the discounts migration.

export const DISCOUNT_KINDS: { key: Exclude<DiscountKind, '' | 'loyalty'>; label: string }[] = [
  { key: 'senior', label: 'Senior citizen' },
  { key: 'pwd', label: 'PWD' },
  { key: 'promo', label: 'Promo code' },
];

const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

// "10% off", "₱100 off"
export const termsText = (x: { percent_off: number | null; amount_off: number | null }) =>
  x.percent_off ? t('{n} off', { n: pct(Number(x.percent_off)) }) : t('{n} off', { n: peso(Number(x.amount_off ?? 0)) });

// The label on receipts and summaries ('' when there is no discount).
export function discountLabel(b: Pick<Booking, 'discount_kind' | 'discount_code' | 'discount_percent' | 'discount_amount'>) {
  const rate = b.discount_percent ? pct(Number(b.discount_percent)) : peso(Number(b.discount_amount));
  switch (b.discount_kind) {
    case 'promo':
      return t('Promo {code} ({rate})', { code: b.discount_code, rate });
    case 'senior':
      return t('Senior citizen discount ({rate})', { rate });
    case 'pwd':
      return t('PWD discount ({rate})', { rate });
    case 'loyalty':
      return t('Loyalty reward ({rate})', { rate });
    default:
      return '';
  }
}

// Pesos off a bill of `subtotal` (same rule as the database).
export function discountOn(b: Pick<Booking, 'discount_kind' | 'discount_percent' | 'discount_amount'>, subtotal: number) {
  if (!b.discount_kind) return 0;
  const off = Math.round(subtotal * Number(b.discount_percent)) / 100 + Number(b.discount_amount);
  return Math.min(subtotal, off);
}

// Times a promo code has been used (bookings that are not cancelled / no-show).
export const promoUses = (code: string, bookings: Booking[]) =>
  bookings.filter((b) => b.discount_kind === 'promo' && b.discount_code === code && b.status !== 'Cancelled' && b.status !== 'No-show').length;

export const promoTerms = (p: PromoCode): PromoTerms => ({ code: p.code, description: p.description, percent_off: p.percent_off, amount_off: p.amount_off });

// Loyalty: a customer's job gets the reward when they already have
// `every - 1` completed visits since their last reward. Mirrors
// guard_booking_update(); `bookings` must hold all of the customer's jobs.
export function loyaltyProgress(customerId: string | null, bookings: Booking[], settings: ShopSettings) {
  const every = settings.loyalty_every;
  if (!customerId || every < 2 || settings.loyalty_percent <= 0) return null;
  const done = bookings.filter((b) => b.customer_id === customerId && b.status === 'Completed');
  const lastReward = done.filter((b) => b.discount_kind === 'loyalty').reduce((max, b) => (b.updated_at > max ? b.updated_at : max), '');
  const visits = done.filter((b) => b.updated_at > lastReward).length;
  const stamps = Math.min(visits, every - 1); // filled stamps before the reward visit
  return { every, percent: settings.loyalty_percent, stamps, nextIsReward: visits >= every - 1, left: Math.max(every - 1 - visits, 0) };
}
