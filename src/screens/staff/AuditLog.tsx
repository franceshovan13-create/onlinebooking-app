import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtDateTime, labelFromKey, peso } from '../../lib/format';
import { paymentLabel } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, AuditEntry, Booking } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { Sheet } from '../../ui/Sheet';
import { colors, radius, spacing, type } from '../../ui/theme';

// The audit log (staff only): every change the database recorded to bookings,
// parts and labour, services, shop settings, closed days and roles, with who
// made it. Written by triggers (audit_row()), so it can't be edited.

type Change = [unknown, unknown];
const str = (v: unknown) => (v === null || v === undefined || v === '' ? '' : String(v));
const money = (v: unknown) => (v === null || v === undefined ? '-' : peso(Number(v)));
const pay = (v: unknown) => paymentLabel((str(v) || '') as Booking['payment_method']);

const DISCOUNT_NAMES: Record<string, string> = { promo: 'promo code', senior: 'senior citizen', pwd: 'PWD', loyalty: 'loyalty reward' };

// Plain-language lines for one entry.
export function describe(e: AuditEntry, nameOf: (id: string | null) => string): string[] {
  const c = e.changes;
  const ch = (k: string) => c[k] as Change;
  const has = (k: string) => k in c;

  if (e.table_name === 'bookings') {
    if (e.action === 'insert') return [`Booking created: ${str(c.service_title)} on ${labelFromKey(str(c.service_date))}, ${str(c.time_slot)} (${money(c.price)})`];
    if (e.action === 'delete') return [`Booking ${str(c.ticket)} deleted`];
    const lines: string[] = [];
    if (has('status')) lines.push(`Status: ${str(ch('status')[0])} → ${str(ch('status')[1])}`);
    if (has('cancel_reason') && str(ch('cancel_reason')[1])) lines.push(`Reason for cancelling: ${str(ch('cancel_reason')[1])}`);
    if (has('delay_reason') && str(ch('delay_reason')[1])) lines.push(`Reason for delay: ${str(ch('delay_reason')[1])}`);
    if (has('service_date') || has('time_slot')) {
      const from = `${labelFromKey(str(has('service_date') ? ch('service_date')[0] : ''))}`;
      lines.push(
        has('service_date')
          ? `Moved from ${from} to ${labelFromKey(str(ch('service_date')[1]))}${has('time_slot') ? `, ${str(ch('time_slot')[1])}` : ''}`
          : `Time: ${str(ch('time_slot')[0])} → ${str(ch('time_slot')[1])}`
      );
    }
    if (has('final_price')) lines.push(`Final price: ${money(ch('final_price')[0])} → ${money(ch('final_price')[1])}`);
    if (has('final_odometer')) lines.push(`Final odometer: ${str(ch('final_odometer')[1]) || '-'} km`);
    if (has('payment_method')) {
      const [from, to] = ch('payment_method');
      lines.push(str(to) ? `Payment recorded: ${pay(to)}${has('payment_ref') && str(ch('payment_ref')[1]) ? ' (paid online)' : ''}` : `Payment removed (was ${pay(from)})`);
    }
    if (has('assigned_mechanic_id')) {
      const to = str(ch('assigned_mechanic_id')[1]);
      lines.push(to ? `Mechanic: ${nameOf(to)}` : 'Mechanic unassigned');
    }
    if (has('discount_kind')) {
      const to = str(ch('discount_kind')[1]);
      const pct = has('discount_percent') ? ` ${str(ch('discount_percent')[1])}%` : '';
      lines.push(to ? `Discount: ${DISCOUNT_NAMES[to] ?? to}${to === 'promo' && has('discount_code') ? ` ${str(ch('discount_code')[1])}` : ''}${pct}` : 'Discount removed');
    }
    if (has('discount_total') && Number(ch('discount_total')[1]) > 0) lines.push(`Discount taken off: ${money(ch('discount_total')[1])}`);
    if (has('mechanic_notes')) lines.push('Mechanic notes updated');
    if (has('customer_id') && !ch('customer_id')[1]) lines.push('Customer deleted their account; their details were removed');
    return lines.length ? lines : ['Booking details updated'];
  }

  if (e.table_name === 'booking_items') {
    const label = (row: Record<string, unknown>) => `${Number(row.qty) > 1 ? `${str(row.qty)} × ` : ''}${str(row.description)} (${money(Number(row.qty) * Number(row.unit_price))})`;
    if (e.action === 'insert') return [`Added ${str(c.kind) === 'labour' ? 'labour' : 'part'}: ${label(c)}${str(c.approval) === 'approved' ? ', approved' : ''}`];
    if (e.action === 'delete') return [`Removed ${str(c.kind) === 'labour' ? 'labour' : 'part'}: ${label(c)}`];
    const lines: string[] = [];
    if (has('description')) lines.push(`Item renamed: ${str(ch('description')[0])} → ${str(ch('description')[1])}`);
    if (has('qty')) lines.push(`Quantity: ${str(ch('qty')[0])} → ${str(ch('qty')[1])}`);
    if (has('unit_price')) lines.push(`Unit price: ${money(ch('unit_price')[0])} → ${money(ch('unit_price')[1])}`);
    if (has('approval')) lines.push(`Item ${str(ch('approval')[1])}${has('decided_by') && str(ch('decided_by')[1]) ? ` by ${nameOf(str(ch('decided_by')[1]))}` : ''}`);
    return lines.length ? lines : ['Item updated'];
  }

  if (e.table_name === 'services') {
    if (e.action === 'insert') return [`Service added: ${str(c.title)} (${money(c.price)})`];
    if (e.action === 'delete') return [`Service deleted: ${str(c.title)}`];
    const lines: string[] = [];
    if (has('title')) lines.push(`Service renamed: ${str(ch('title')[0])} → ${str(ch('title')[1])}`);
    if (has('price')) lines.push(`Price: ${money(ch('price')[0])} → ${money(ch('price')[1])}`);
    if (has('active')) lines.push(ch('active')[1] ? 'Service shown to customers again' : 'Service hidden from customers');
    return lines.length ? lines : ['Service updated'];
  }

  if (e.table_name === 'shop_settings') {
    const lines: string[] = [];
    if (has('slot_capacity')) lines.push(`Bikes per time slot: ${str(ch('slot_capacity')[0])} → ${str(ch('slot_capacity')[1])}`);
    if (has('loyalty_every')) lines.push(Number(ch('loyalty_every')[1]) ? `Loyalty reward: every ${str(ch('loyalty_every')[1])}th visit` : 'Loyalty reward turned off');
    if (has('loyalty_percent')) lines.push(`Loyalty reward: ${str(ch('loyalty_percent')[0])}% → ${str(ch('loyalty_percent')[1])}%`);
    if (has('senior_pwd_percent')) lines.push(`Senior citizen / PWD discount: ${str(ch('senior_pwd_percent')[0])}% → ${str(ch('senior_pwd_percent')[1])}%`);
    if (lines.length) return lines;
  }
  if (e.table_name === 'promo_codes') {
    if (e.action === 'insert') return [`Promo code created: ${str(c.code)} (${c.percent_off ? `${str(c.percent_off)}%` : money(c.amount_off)} off)`];
    if (e.action === 'delete') return [`Promo code deleted: ${str(c.code)}`];
    if (has('active')) return [ch('active')[1] ? 'Promo code resumed' : 'Promo code paused'];
    return ['Promo code updated'];
  }
  if (e.table_name === 'shop_closures') {
    return [e.action === 'insert' ? `Closed day added: ${labelFromKey(str(c.day))}${str(c.reason) ? ` (${str(c.reason)})` : ''}` : `Closed day removed: ${labelFromKey(str(c.day))}`];
  }
  if (e.table_name === 'profiles' && has('role')) return [`${nameOf(e.row_id)}: ${str(ch('role')[0])} → ${str(ch('role')[1])}`];
  return [`${e.table_name} ${e.action}`];
}

// Names for ids in the log (staff have every profile in ctx.people).
const namer = (ctx: AppCtx) => (id: string | null) => (id ? (ctx.people.find((p) => p.id === id)?.full_name ?? 'Deleted account') : 'System');
const actorName = (e: AuditEntry) => (e.actor_id ? (e.actor?.full_name ?? 'Deleted account') : 'System');

function EntryRow({ e, ctx, ticket, last }: { e: AuditEntry; ctx: AppCtx; ticket?: string; last: boolean }) {
  return (
    <View style={s.row}>
      <View style={s.rail}>
        <View style={[s.dot, e.action === 'delete' && { backgroundColor: colors.danger }]} />
        {!last && <View style={s.line} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : spacing.md }}>
        {describe(e, namer(ctx)).map((l, i) => (
          <Text key={i} style={s.text}>
            {l}
          </Text>
        ))}
        <Text style={s.meta}>
          {actorName(e)} · {fmtDateTime(e.created_at)}
          {ticket ? ` · ${ticket}` : ''}
        </Text>
      </View>
    </View>
  );
}

const SELECT = '*, actor:profiles(full_name)';

// Change history of one booking (HistoryDetail, staff only).
export function AuditTrail({ bookingId, ctx }: { bookingId: string; ctx: AppCtx }) {
  const [loaded, setLoaded] = useState<{ id: string; list: AuditEntry[] } | null>(null);
  useEffect(() => {
    let active = true;
    supabase
      .from('audit_log')
      .select(SELECT)
      .eq('booking_id', bookingId)
      .order('created_at')
      .then(({ data }) => {
        if (active && data) setLoaded({ id: bookingId, list: data as AuditEntry[] });
      });
    return () => {
      active = false;
    };
  }, [bookingId]);
  const list = loaded?.id === bookingId ? loaded.list : [];
  if (list.length === 0) return null;
  return (
    <View style={s.block}>
      <Text style={s.blockTitle}>Change history</Text>
      <Card style={s.card}>
        {list.map((e, i) => (
          <EntryRow key={e.id} e={e} ctx={ctx} last={i === list.length - 1} />
        ))}
      </Card>
    </View>
  );
}

type Filter = 'all' | 'payments' | 'prices' | 'cancellations' | 'shop';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'payments', label: 'Payments' },
  { key: 'prices', label: 'Prices & items' },
  { key: 'cancellations', label: 'Cancellations' },
  { key: 'shop', label: 'Services & roles' },
];

const matches = (e: AuditEntry, f: Filter) => {
  const c = e.changes;
  switch (f) {
    case 'payments':
      return e.table_name === 'bookings' && 'payment_method' in c;
    case 'prices':
      return e.table_name === 'booking_items' || e.table_name === 'promo_codes' || (e.table_name === 'bookings' && ('final_price' in c || 'discount_kind' in c)) || (e.table_name === 'services' && ('price' in c || e.action !== 'update'));
    case 'cancellations': {
      const to = e.table_name === 'bookings' && 'status' in c ? (c.status as Change)[1] : null;
      return to === 'Cancelled' || to === 'No-show';
    }
    case 'shop':
      return ['services', 'shop_settings', 'shop_closures', 'profiles'].includes(e.table_name);
    default:
      return true;
  }
};

// The shop-wide log (Profile -> Audit log, staff only): the latest 300 changes.
export function AuditLogSheet({ ctx, onClose }: { ctx: AppCtx; onClose: () => void }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    let active = true;
    supabase
      .from('audit_log')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error: e }) => {
        if (!active) return;
        if (e) setError(e.message);
        setEntries((data as AuditEntry[]) ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  const shown = (entries ?? []).filter((e) => matches(e, filter));
  const ticketOf = (e: AuditEntry) => (e.booking_id ? ctx.bookings.find((b) => b.id === e.booking_id)?.ticket : undefined);

  return (
    <Sheet visible title="Audit log" onClose={onClose}>
      <Text style={s.intro}>Every change to bookings, payments, prices, services and roles, with who made it. Entries can’t be edited or deleted.</Text>
      <View style={s.chips}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </View>
      {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.md }} />}
      {entries && shown.length === 0 ? (
        <EmptyState icon="document-text-outline" title="Nothing here yet" text="Changes appear here as they happen." />
      ) : (
        <Card style={s.card}>
          {shown.map((e, i) => (
            <EntryRow key={e.id} e={e} ctx={ctx} ticket={ticketOf(e)} last={i === shown.length - 1} />
          ))}
        </Card>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  block: { marginBottom: spacing.mdl },
  blockTitle: { ...type.overline, marginBottom: spacing.sm },
  card: { paddingVertical: spacing.smd },
  intro: { ...type.subhead, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  row: { flexDirection: 'row' },
  rail: { width: 18, alignItems: 'center', marginRight: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: colors.accent, marginTop: 6 },
  line: { flex: 1, width: 1, backgroundColor: colors.line, marginTop: spacing.xs },
  text: { ...type.label, fontWeight: '500' },
  meta: { ...type.caption, marginTop: 2 },
});
