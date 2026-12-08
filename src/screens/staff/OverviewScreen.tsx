import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { busiestSlots, busiestWeekdays, customerStats, discountStats } from '../../lib/analytics';
import { ACTIVE_STATUSES } from '../../lib/constants';
import { labelFromKey, peso, toDay } from '../../lib/format';
import { isPaid } from '../../lib/receipt';
import { dayKeyFromToday, slotLabel } from '../../lib/schedule';
import type { AppCtx, Booking } from '../../lib/types';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Stars } from '../../ui/Stars';
import { Section } from '../../ui/Section';
import { colors, radius, spacing, type } from '../../ui/theme';
import { SalesReportSheet } from './SalesReportSheet';
import { WalkInSheet } from './WalkInSheet';

type Period = 'week' | 'month' | 'all';
const PERIODS: { key: Period; label: string; start: () => string; text: string }[] = [
  { key: 'week', label: '7 days', start: () => dayKeyFromToday(-6), text: 'in the last 7 days' },
  { key: 'month', label: '30 days', start: () => dayKeyFromToday(-29), text: 'in the last 30 days' },
  { key: 'all', label: 'All time', start: () => '', text: 'since the shop started using MotoCare' },
];
const TOP = 5;

const amount = (b: Booking) => Number(b.final_price ?? b.price);
// Closed bookings never change again, so updated_at is when the job was completed.
const doneKey = (b: Booking) => toDay(new Date(b.updated_at)).key;
const pct = (n: number, of: number) => (of === 0 ? '0%' : `${Math.round((n / of) * 100)}%`);

// Staff tab: Overview. Today's workload at a glance, then revenue, services,
// no-shows and mechanics for the chosen period. Everything is worked out from
// the bookings already loaded (staff can read all of them).
export function OverviewScreen({ ctx }: { ctx: AppCtx }) {
  const { bookings, people, reviews, go } = ctx;
  const [period, setPeriod] = useState<Period>('week');
  const [walkIn, setWalkIn] = useState(false);
  const [report, setReport] = useState(false);

  const todayKey = toDay(new Date()).key;
  const active = bookings.filter((b) => ACTIVE_STATUSES.includes(b.status));

  // Today
  const todays = bookings.filter((b) => b.service_date === todayKey && b.status !== 'Cancelled');
  const working = active.filter((b) => b.status !== 'Pending');
  const waiting = active.filter((b) => b.status === 'Pending' && b.service_date === todayKey);
  const overdue = active.filter((b) => b.status === 'Pending' && b.service_date < todayKey);
  const unassigned = active.filter((b) => !b.assigned_mechanic_id);
  const unpaid = bookings.filter((b) => b.status === 'Completed' && !isPaid(b));
  const unpaidTotal = unpaid.reduce((sum, b) => sum + amount(b), 0);
  const earnedToday = bookings.filter((b) => b.status === 'Completed' && doneKey(b) === todayKey).reduce((sum, b) => sum + amount(b), 0);

  // Chosen period
  const p = PERIODS.find((x) => x.key === period)!;
  const start = p.start();
  const completed = bookings.filter((b) => b.status === 'Completed' && doneKey(b) >= start);
  const revenue = completed.reduce((sum, b) => sum + amount(b), 0);
  // Appointments whose day has come (in the period), to measure no-shows and cancellations.
  const due = bookings.filter((b) => b.service_date >= start && b.service_date <= todayKey);
  const noShows = due.filter((b) => b.status === 'No-show').length;
  const cancelled = due.filter((b) => b.status === 'Cancelled').length;
  const booked = bookings.filter((b) => toDay(new Date(b.created_at)).key >= start);
  const walkIns = booked.filter((b) => !!b.booked_by && b.booked_by !== b.customer_id).length;

  const byService = new Map<string, { count: number; revenue: number }>();
  // Each service on a booking counts once; revenue uses the price it was booked at.
  booked.forEach((b) =>
    b.services.forEach((sv) => {
      const row = byService.get(sv.title) ?? { count: 0, revenue: 0 };
      row.count += 1;
      if (b.status === 'Completed') row.revenue += Number(sv.price);
      byService.set(sv.title, row);
    })
  );
  const topServices = [...byService.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, TOP);

  // Ratings given in the period
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const rated = reviews.filter((r) => toDay(new Date(r.created_at)).key >= start);
  const average = (list: { rating: number }[]) => (list.length ? list.reduce((sum, r) => sum + r.rating, 0) / list.length : 0);
  const avgRating = average(rated);
  const comments = rated.filter((r) => r.comment).slice(0, 3); // newest first

  // When customers come, who they are, and what discounts cost
  const weekdays = busiestWeekdays(bookings, start, todayKey);
  const slots = busiestSlots(bookings, start, todayKey)
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const busiestDay = weekdays.reduce((top, d) => (d.count > top.count ? d : top), weekdays[0]);
  const customers = customerStats(bookings, start);
  const discounts = discountStats(bookings, start);
  const DISCOUNT_ROWS = [
    { key: 'senior', label: 'Senior citizen' },
    { key: 'pwd', label: 'PWD' },
    { key: 'promo', label: 'Promo codes' },
    { key: 'loyalty', label: 'Loyalty rewards' },
  ] as const;
  const maxDiscount = Math.max(...DISCOUNT_ROWS.map((r) => discounts.kinds[r.key].amount), 1);

  const mechanics = people
    .filter((m) => m.role === 'mechanic')
    .map((m) => ({
      name: m.full_name || m.email,
      done: completed.filter((b) => b.assigned_mechanic_id === m.id).length,
      open: active.filter((b) => b.assigned_mechanic_id === m.id).length,
      rating: average(rated.filter((r) => bookingById.get(r.booking_id)?.assigned_mechanic_id === m.id)),
    }))
    .sort((a, b) => b.done - a.done || b.open - a.open);

  return (
    <View>
      <ScreenHeader
        title="Overview"
        subtitle={`Today is ${labelFromKey(todayKey)}.`}
        right={<Button title="Walk-in" icon="add" size="sm" onPress={() => setWalkIn(true)} />}
      />

      <Section title="Today" actionLabel="Open jobs" onAction={() => go('jobs')}>
        <View style={s.grid}>
          <Stat label="Booked today" value={todays.length} sub={`${waiting.length} waiting to start`} />
          <Stat label="In the shop" value={working.length} sub="In progress or delayed" />
          <Stat label="Overdue" value={overdue.length} sub="Pending after their day" danger={overdue.length > 0} />
          <Stat label="Unassigned" value={unassigned.length} sub="Open jobs with no mechanic" />
        </View>
        <View style={s.todayMoney}>
          <Text style={s.todayLabel}>Earned today</Text>
          <Text style={s.todayValue}>{peso(earnedToday)}</Text>
        </View>
        {unpaid.length > 0 && (
          <Pressable style={s.todayMoney} onPress={() => go('history')} accessibilityRole="button" accessibilityLabel={`Awaiting payment: ${unpaid.length} jobs, ${peso(unpaidTotal)}. Open history.`}>
            <Text style={s.todayLabel}>Awaiting payment · {unpaid.length} job{unpaid.length > 1 ? 's' : ''}</Text>
            <Text style={[s.todayValue, { color: colors.warning }]}>{peso(unpaidTotal)}</Text>
          </Pressable>
        )}
      </Section>

      <View style={s.chips}>
        {PERIODS.map((x) => (
          <Chip key={x.key} label={x.label} selected={period === x.key} onPress={() => setPeriod(x.key)} />
        ))}
      </View>

      <View style={s.hero}>
        <Text style={s.heroLabel}>Revenue {p.text}</Text>
        <Text style={s.heroValue}>{peso(revenue)}</Text>
        <View style={s.heroRow}>
          <HeroFigure label="Jobs done" value={String(completed.length)} />
          <HeroFigure label="Average job" value={completed.length ? peso(Math.round(revenue / completed.length)) : '-'} />
          <HeroFigure label="Walk-ins" value={String(walkIns)} />
        </View>
      </View>
      <Button title="Monthly sales report" icon="document-text-outline" variant="secondary" size="md" block onPress={() => setReport(true)} style={s.reportButton} />

      <Section title="Appointments">
        <Card>
          <Bar label="No-shows" value={noShows} max={due.length} display={`${noShows} · ${pct(noShows, due.length)}`} tone="danger" />
          <Bar label="Cancelled" value={cancelled} max={due.length} display={`${cancelled} · ${pct(cancelled, due.length)}`} tone="muted" />
          <Text style={s.note}>
            Out of {due.length} appointment{due.length === 1 ? '' : 's'} {p.text}, up to today.
          </Text>
        </Card>
      </Section>

      <Section title="Customers">
        <View style={s.grid}>
          <Stat label="Customers served" value={customers.served} sub={`${customers.fresh} new ${p.key === 'all' ? 'overall' : 'this period'}`} />
          <Stat label="Repeat customers" value={customers.repeat} sub={`${pct(customers.repeat, customers.served)} came back 2+ times`} />
        </View>
        <Text style={[s.note, { marginTop: spacing.sm }]}>Customers with a completed job {p.text}. Walk-in guests are counted by mobile number.</Text>
      </Section>

      <Section title="Busiest days">
        <Card>
          {weekdays.map((d) => (
            <Bar key={d.label} label={d.label} value={d.count} max={Math.max(busiestDay.count, 1)} display={String(d.count)} />
          ))}
          <Text style={s.note}>
            {busiestDay.count > 0 ? `${busiestDay.label} is the busiest day ${p.text}. ` : ''}Appointments up to today, cancellations not counted.
          </Text>
        </Card>
      </Section>

      <Section title="Busiest times">
        <Card>
          {slots.length === 0 && <Text style={s.note}>No appointments {p.text}.</Text>}
          {slots.map((x) => (
            <Bar key={x.label} label={slotLabel(x.label)} value={x.count} max={slots[0].count} display={String(x.count)} />
          ))}
          {slots.length > 0 && <Text style={s.note}>The most booked times {p.text}. Use this to plan staff or raise the bikes per slot on the Services tab.</Text>}
        </Card>
      </Section>

      <Section title="Discounts given">
        <Card>
          {discounts.total === 0 ? (
            <Text style={s.note}>No discounts on jobs completed {p.text}. Set up loyalty rewards and promo codes on the Services tab.</Text>
          ) : (
            <>
              {DISCOUNT_ROWS.map((r) => {
                const row = discounts.kinds[r.key];
                return <Bar key={r.key} label={r.label} value={row.amount} max={maxDiscount} display={`${row.count} · ${peso(row.amount)}`} />;
              })}
              <Text style={s.note}>
                {peso(discounts.total)} off {completed.length ? `(${pct(discounts.total, discounts.total + revenue)} of the full price)` : ''} on jobs completed {p.text}.
              </Text>
            </>
          )}
        </Card>
      </Section>

      <Section title="Customer ratings">
        <Card>
          {rated.length === 0 ? (
            <Text style={s.note}>No ratings {p.text}. Customers can rate a job from their History once it is completed.</Text>
          ) : (
            <>
              <View style={s.ratingTop}>
                <Text style={s.ratingValue}>{avgRating.toFixed(1)}</Text>
                <View style={{ gap: spacing.xs }}>
                  <Stars value={avgRating} size={18} />
                  <Text style={s.note}>
                    {rated.length} rating{rated.length === 1 ? '' : 's'} {p.text}
                  </Text>
                </View>
              </View>
              {[5, 4, 3, 2, 1].map((n) => {
                const count = rated.filter((r) => r.rating === n).length;
                return <Bar key={n} label={`${n} star${n > 1 ? 's' : ''}`} value={count} max={rated.length} display={String(count)} />;
              })}
              {comments.map((r) => {
                const b = bookingById.get(r.booking_id);
                return (
                  <View key={r.booking_id} style={s.comment}>
                    <Stars value={r.rating} size={12} />
                    <Text style={s.commentText}>“{r.comment}”</Text>
                    <Text style={s.note}>
                      {b?.profiles?.full_name ?? 'Customer'} · {b?.service_title ?? ''} · {b?.ticket ?? ''}
                    </Text>
                  </View>
                );
              })}
            </>
          )}
        </Card>
      </Section>

      <Section title="Most booked services">
        <Card>
          {topServices.length === 0 && <Text style={s.note}>No bookings {p.text}.</Text>}
          {topServices.map(([title, row]) => (
            <Bar key={title} label={title} value={row.count} max={topServices[0][1].count} display={`${row.count} · ${peso(row.revenue)}`} />
          ))}
          {topServices.length > 0 && <Text style={s.note}>Times booked {p.text}, with the booked price of the completed ones (parts and labour not included).</Text>}
        </Card>
      </Section>

      <Section title="Mechanics">
        <Card>
          {mechanics.length === 0 && <Text style={s.note}>No mechanics yet. Make an account a mechanic on the Customers tab.</Text>}
          {mechanics.map((m) => (
            <Bar key={m.name} label={m.name} value={m.done} max={Math.max(...mechanics.map((x) => x.done), 1)} display={`${m.done} done · ${m.open} open${m.rating ? ` · ★ ${m.rating.toFixed(1)}` : ''}`} />
          ))}
          {mechanics.length > 0 && <Text style={s.note}>Jobs completed {p.text}, and open jobs assigned now.</Text>}
        </Card>
      </Section>

      {walkIn && <WalkInSheet ctx={ctx} onClose={() => setWalkIn(false)} />}
      {report && <SalesReportSheet ctx={ctx} onClose={() => setReport(false)} />}
    </View>
  );
}

function Stat({ label, value, sub, danger }: { label: string; value: number; sub: string; danger?: boolean }) {
  return (
    <View style={[s.stat, danger && s.statDanger]}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, danger && { color: colors.dangerInk }]}>{value}</Text>
      <Text style={s.statSub}>{sub}</Text>
    </View>
  );
}

function HeroFigure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.heroFigure}>{value}</Text>
      <Text style={s.heroFigureLabel}>{label}</Text>
    </View>
  );
}

// A labelled horizontal bar; the fill is value / max of the track.
function Bar({ label, value, max, display, tone }: { label: string; value: number; max: number; display: string; tone?: 'danger' | 'muted' }) {
  const width = max > 0 ? Math.max((value / max) * 100, value > 0 ? 3 : 0) : 0;
  const fill = tone === 'danger' ? colors.danger : tone === 'muted' ? colors.muted : colors.accent;
  return (
    <View style={s.bar} accessible accessibilityLabel={`${label}: ${display}`}>
      <View style={s.barHead}>
        <Text style={s.barLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={s.barValue}>{display}</Text>
      </View>
      <View style={s.track}>
        <View style={[s.fill, { width: `${width}%`, backgroundColor: fill }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.smd },
  stat: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md },
  statDanger: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerLine },
  statLabel: { ...type.caption, color: colors.sub },
  statValue: { ...type.display, marginTop: spacing.xs },
  statSub: { ...type.caption, marginTop: 2 },
  todayMoney: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.smd, paddingHorizontal: spacing.xs },
  todayLabel: type.subhead,
  todayValue: type.headline,
  chips: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  hero: { backgroundColor: colors.dark, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.mdl, marginBottom: spacing.smd },
  reportButton: { marginBottom: spacing.lg },
  heroLabel: { ...type.caption, color: colors.onPrimaryMuted },
  heroValue: { ...type.hero, color: colors.onPrimary, marginTop: spacing.xs },
  heroRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.onPrimaryLine },
  heroFigure: { ...type.headline, color: colors.onPrimary },
  heroFigureLabel: { ...type.caption, color: colors.onPrimaryMuted, marginTop: 2 },
  bar: { marginBottom: spacing.smd },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm, marginBottom: spacing.xs + 2 },
  barLabel: { ...type.label, flex: 1 },
  barValue: { ...type.caption, color: colors.sub },
  track: { height: 8, borderRadius: radius.full, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  note: { ...type.caption, marginTop: spacing.xs },
  ratingTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  ratingValue: type.hero,
  comment: { paddingTop: spacing.smd, marginTop: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: spacing.xs },
  commentText: type.body,
});
