import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { ALL_SLOTS } from '../../lib/constants';
import { digitsOnly, formatPhone, isWalkIn, labelFromKey, peso, toDay } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button, ButtonRow } from '../../ui/Button';
import { Card, Divider } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { StatusBadge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, type } from '../../ui/theme';
import { itemsOf, pendingOf, receiptTotals } from '../../lib/receipt';
import { discountLabel, loyaltyProgress } from '../../lib/discount';
import { JobDiscount } from './JobDiscount';
import { RescheduleSheet } from '../shared/RescheduleSheet';
import { JobItems } from './JobItems';
import { JobPhotos } from '../../ui/JobPhotos';
import { JobIssues } from '../../ui/BikeIssues';
import { photosOf } from '../../lib/photos';
import { WalkInSheet } from './WalkInSheet';

type JobForm = { delay: string; odo: string; price: string; note: string | null; cancel: string };
const EMPTY_FORM: JobForm = { delay: '', odo: '', price: '', note: null, cancel: '' };

type Filter = 'all' | 'today' | 'upcoming' | 'overdue' | 'unassigned';

// Jobs board. Staff (front desk) see every open booking, assign mechanics and
// cancel. Mechanics see only the jobs assigned to them.
export function JobsScreen({ ctx }: { ctx: AppCtx }) {
  const { activeBookings, people, items, photos, isStaff, isMechanic, say, sync } = ctx;

  const [jobForms, setJobForms] = useState<Record<string, JobForm>>({});
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [moving, setMoving] = useState<Booking | null>(null);
  const [walkIn, setWalkIn] = useState(false);

  const mechanics = people.filter((p) => p.role === 'mechanic' || p.role === 'staff');

  const todayKey = toDay(new Date()).key;
  // Overdue = still Pending after its booked day (likely a no-show).
  const isOverdue = (b: Booking) => b.status === 'Pending' && b.service_date < todayKey;
  // A no-show can be recorded from the booked day on.
  const canNoShow = (b: Booking) => b.status === 'Pending' && b.service_date <= todayKey;
  const matches = (b: Booking, f: Filter) =>
    f === 'all' ||
    (f === 'today' && (b.service_date === todayKey || (b.service_date < todayKey && b.status !== 'Pending'))) ||
    (f === 'upcoming' && b.service_date > todayKey) ||
    (f === 'overdue' && isOverdue(b)) ||
    (f === 'unassigned' && !b.assigned_mechanic_id);

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'today', label: 'Today' },
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'overdue', label: 'Overdue' },
    ...(isStaff ? [{ key: 'unassigned' as const, label: 'Unassigned' }] : []),
  ];

  const sortKey = (b: Booking) => `${b.service_date}-${String(ALL_SLOTS.indexOf(b.time_slot)).padStart(2, '0')}`;
  // The job a notification was opened for comes first, outlined.
  const focusId = ctx.focusBookingId;
  const jobsSorted = [...activeBookings].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId) || sortKey(a).localeCompare(sortKey(b)));
  const jobsInOrder = jobsSorted.filter((b) => matches(b, filter));

  const getForm = (id: string): JobForm => jobForms[id] ?? EMPTY_FORM;
  const setField = <K extends keyof JobForm>(id: string, field: K, value: JobForm[K]) =>
    setJobForms((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_FORM), [field]: value } }));
  const clearForm = (id: string) =>
    setJobForms((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const update = async (id: string, patch: Record<string, unknown>) => {
    if (working) return false;
    setWorking(true);
    const { error } = await supabase.from('bookings').update(patch).eq('id', id);
    setWorking(false);
    if (error) {
      say('error', error.message);
      return false;
    }
    await sync();
    return true;
  };

  const assign = async (b: Booking, mechanicId: string | null) => {
    const ok = await update(b.id, { assigned_mechanic_id: mechanicId });
    if (ok) {
      setAssigningId(null);
      const name = mechanics.find((m) => m.id === mechanicId)?.full_name;
      say('ok', name ? `${b.ticket} assigned to ${name}.` : `${b.ticket} is now unassigned.`);
    }
  };

  const saveNote = async (b: Booking) => {
    const note = (getForm(b.id).note ?? b.mechanic_notes).trim();
    const ok = await update(b.id, { mechanic_notes: note });
    if (ok) {
      setField(b.id, 'note', null);
      say('ok', 'Progress note saved. The customer can see it on their status page.');
    }
  };

  const markDelayed = async (b: Booking) => {
    const reason = getForm(b.id).delay.trim();
    if (reason.length < 3) return say('error', 'Enter the reason for the delay.');
    const ok = await update(b.id, { status: 'Delayed', delay_reason: reason });
    if (ok) setField(b.id, 'delay', '');
  };

  const cancelJob = async (b: Booking) => {
    const reason = getForm(b.id).cancel.trim();
    if (reason.length < 3) return say('error', 'Enter the reason for cancelling.');
    const sure = await confirmAction('Cancel this booking?', `${b.ticket} will be cancelled and the customer told: "${reason}". This cannot be undone.`, 'Cancel booking', true);
    if (!sure) return;
    const ok = await update(b.id, { status: 'Cancelled', cancel_reason: reason });
    if (ok) {
      setCancellingId(null);
      clearForm(b.id);
      say('ok', `${b.ticket} cancelled.`);
    }
  };

  const markNoShow = async (b: Booking) => {
    const sure = await confirmAction(
      'Mark as no-show?',
      `${b.profiles?.full_name ?? 'The customer'} did not come in for ${b.ticket} (${labelFromKey(b.service_date)}, ${b.time_slot}). The booking is closed and the customer is told. This cannot be undone.`,
      'Mark no-show',
      true
    );
    if (!sure) return;
    const ok = await update(b.id, { status: 'No-show' });
    if (ok) say('ok', `${b.ticket} marked as no-show.`);
  };

  // The price the database will charge when the final price is left blank.
  const completionEstimate = (b: Booking) => {
    const totals = receiptTotals(b, itemsOf(items, b.id));
    if (b.discount_kind) return { price: totals.total, note: `after ${discountLabel(b)}` };
    if (!isStaff) return { price: totals.total, note: b.customer_id ? 'less any loyalty reward' : '' };
    const loyalty = loyaltyProgress(b.customer_id, ctx.bookings, ctx.settings);
    if (!loyalty?.nextIsReward) return { price: totals.total, note: '' };
    return { price: totals.subtotal - Math.round(totals.subtotal * loyalty.percent) / 100, note: `after the ${loyalty.percent}% loyalty reward` };
  };

  const markCompleted = async (b: Booking) => {
    const f = getForm(b.id);
    const waiting = pendingOf(itemsOf(items, b.id)).length;
    if (waiting > 0) return say('error', `${waiting} part${waiting > 1 ? 's or labour items are' : ' or labour item is'} still waiting for the customer’s approval. ${isStaff ? 'Record their answer' : 'Ask the front desk'} or remove ${waiting > 1 ? 'them' : 'it'} first.`);
    if (!f.odo) return say('error', 'Enter the final odometer reading.');
    const odo = parseInt(f.odo, 10);
    // Blank = worked out by the database: services + approved parts and labour − discount.
    const typed = f.price.trim() !== '';
    const est = completionEstimate(b);
    const price = typed ? Number(f.price) : est.price;
    if (!Number.isFinite(price) || price < 0) return say('error', 'Enter a valid final price.');
    const priceText = typed ? peso(price) : `${peso(price)}${est.note ? ` (${est.note})` : ''}`;
    const sure = await confirmAction(
      'Complete this job?',
      `${b.ticket}: final odometer ${odo.toLocaleString()} km, final price ${priceText}. The customer will be told the motorcycle is ready. This cannot be undone.`,
      'Mark completed'
    );
    if (!sure) return;
    const ok = await update(b.id, {
      status: 'Completed',
      final_odometer: odo,
      final_price: typed ? price : null,
      mechanic_notes: (f.note ?? b.mechanic_notes).trim(),
    });
    if (ok) {
      clearForm(b.id);
      say('ok', `Job ${b.ticket} completed.`);
    }
  };

  return (
    <View>
      <ScreenHeader
        title={isMechanic ? 'My jobs' : 'Jobs'}
        subtitle={isMechanic ? 'Assigned to you, earliest first. Customers see your updates instantly.' : 'Open bookings, earliest first. Customers see changes instantly.'}
        right={isStaff ? <Button title="Walk-in" icon="add" size="sm" onPress={() => setWalkIn(true)} /> : undefined}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={f.chipScroll} contentContainerStyle={f.chips}>
        {filters.map((x) => (
          <Chip key={x.key} label={x.label} count={jobsSorted.filter((b) => matches(b, x.key)).length} selected={filter === x.key} onPress={() => setFilter(x.key)} />
        ))}
      </ScrollView>

      {jobsInOrder.length === 0 && (
        <EmptyState
          icon="clipboard-outline"
          title={filter === 'all' ? 'No active jobs' : `Nothing in ${filters.find((x) => x.key === filter)?.label}`}
          text={isMechanic ? 'Jobs assigned to you will appear here automatically.' : 'New bookings will appear here automatically.'}
        />
      )}

      {jobsInOrder.map((b) => {
        const form = getForm(b.id);
        const noteValue = form.note ?? b.mechanic_notes;
        const noteDirty = form.note !== null && form.note.trim() !== b.mechanic_notes;
        const open = b.status === 'In Progress' || b.status === 'Delayed';
        const waiting = pendingOf(itemsOf(items, b.id)).length;
        return (
          <Card key={b.id} style={[{ marginBottom: spacing.md }, b.id === focusId && f.focused]}>
            <View style={f.head}>
              <Text style={f.when}>
                {labelFromKey(b.service_date)} · {b.time_slot}
              </Text>
              <StatusBadge status={b.status} />
            </View>
            <Text style={f.title}>{b.service_title}</Text>

            <View style={f.meta}>
              <Meta icon="person-outline" text={b.profiles?.full_name ?? '-'} sub={isWalkIn(b) ? 'Walk-in guest (no account)' : b.profiles?.email} />
              <Meta
                icon="call-outline"
                text={b.profiles?.phone ? formatPhone(b.profiles.phone) : 'No mobile number'}
                sub={b.profiles?.address || undefined}
                onPress={b.profiles?.phone ? () => Linking.openURL(`tel:${b.profiles?.phone}`) : undefined}
              />
              <Meta
                icon="bicycle-outline"
                text={`${b.motorcycles?.model ?? '-'} · ${b.motorcycles?.plate ?? ''}`}
                sub={isWalkIn(b) ? undefined : `${b.motorcycles?.odometer.toLocaleString() ?? 0} km`}
              />
              <Meta icon="pricetag-outline" text={`Est. ${peso(b.price)}`} sub={b.ticket} />
              <Meta
                icon="chatbubbles-outline"
                text="Messages"
                sub={isWalkIn(b) ? 'Notes between the front desk and the mechanic' : 'Chat with the customer about this job'}
                onPress={() => ctx.openThread(b.id)}
              />
            </View>

            {isOverdue(b) && (
              <Banner
                type="error"
                title="Overdue"
                text={`Booked for ${labelFromKey(b.service_date)} but not started.${isStaff ? ' Start work, reschedule or mark it as a no-show.' : ''}`}
                style={f.banner}
              />
            )}
            {b.status === 'Delayed' && <Banner type="warning" title="Delayed" text={b.delay_reason} style={f.banner} />}
            {!!b.notes && <Banner type="info" title="Customer notes" text={b.notes} style={f.banner} />}
            {waiting > 0 && (
              <Banner
                type="warning"
                title="Waiting for approval"
                text={`${waiting} extra item${waiting > 1 ? 's' : ''} need${waiting > 1 ? '' : 's'} the customer’s OK before the job can be completed.`}
                style={f.banner}
              />
            )}

            {isStaff && (
              <>
                <Divider />
                <View style={f.assignRow}>
                  <Text style={f.assignLabel}>Mechanic</Text>
                  <Text style={[f.assignText, !b.mechanic && { color: colors.hint }]} numberOfLines={1}>
                    {b.mechanic?.full_name ?? 'Not assigned'}
                  </Text>
                  <Pressable onPress={() => setAssigningId(assigningId === b.id ? null : b.id)} disabled={working} hitSlop={8} accessibilityRole="button">
                    <Text style={f.link}>{assigningId === b.id ? 'Close' : b.assigned_mechanic_id ? 'Change' : 'Assign'}</Text>
                  </Pressable>
                </View>
              </>
            )}
            {isStaff && assigningId === b.id && (
              <View style={f.pickList}>
                {mechanics.length === 0 && <Text style={f.pickEmpty}>No mechanics yet. Open Customers and make an account a mechanic.</Text>}
                {mechanics.map((m, i) => {
                  const current = m.id === b.assigned_mechanic_id;
                  return (
                    <Pressable
                      key={m.id}
                      style={({ pressed }) => [f.pickItem, i > 0 && f.pickDivider, pressed && { backgroundColor: colors.pressed }]}
                      onPress={() => assign(b, m.id)}
                      disabled={working}
                      accessibilityRole="button"
                      accessibilityState={{ selected: current }}
                    >
                      <Text style={[f.pickText, current && { fontWeight: '700' }]}>
                        {m.full_name}
                        {m.role === 'staff' ? ' (staff)' : ''}
                      </Text>
                      {current && <Ionicons name="checkmark" size={18} color={colors.accentInk} />}
                    </Pressable>
                  );
                })}
                {!!b.assigned_mechanic_id && (
                  <Pressable style={[f.pickItem, f.pickDivider]} onPress={() => assign(b, null)} disabled={working} accessibilityRole="button">
                    <Text style={[f.pickText, { color: colors.dangerInk }]}>Remove assignment</Text>
                  </Pressable>
                )}
              </View>
            )}

            {(b.status === 'Pending' || b.status === 'Delayed') && (
              <Button
                title={b.status === 'Pending' ? 'Start work' : 'Resume work'}
                icon="play"
                size="md"
                block
                disabled={working}
                onPress={() => update(b.id, { status: 'In Progress' })}
                style={{ marginTop: spacing.md }}
              />
            )}

            {open && (
              <Panel title="Progress note" hint="Visible to the customer">
                <TextField
                  placeholder="What has been done so far, parts replaced, advice..."
                  accessibilityLabel="Progress note"
                  value={noteValue}
                  onChangeText={(t) => setField(b.id, 'note', t)}
                  multiline
                  maxLength={500}
                />
                <Button title="Save note" variant="outline" disabled={!noteDirty || working} onPress={() => saveNote(b)} />
              </Panel>
            )}

            {open && (
              <Panel title="Parts & labour" hint="Shown on the receipt">
                <JobItems booking={b} items={itemsOf(items, b.id)} ctx={ctx} />
              </Panel>
            )}

            {(isStaff || !!b.discount_kind) && (
              <Panel title="Discount" hint="One per job">
                <JobDiscount booking={b} items={itemsOf(items, b.id)} ctx={ctx} />
              </Panel>
            )}

            {!isWalkIn(b) && (
              <Panel title="Bike issues" hint="Rider concerns and shop findings">
                <JobIssues booking={b} ctx={ctx} />
              </Panel>
            )}

            <Panel title="Photos" hint={isWalkIn(b) ? 'Kept with the job' : 'Visible to the customer'}>
              <JobPhotos booking={b} photos={photosOf(photos, b.id)} items={itemsOf(items, b.id)} ctx={ctx} />
            </Panel>

            {b.status === 'In Progress' && (
              <Panel title="Report a delay">
                <TextField placeholder="e.g. Waiting for parts" accessibilityLabel="Delay reason" value={form.delay} onChangeText={(t) => setField(b.id, 'delay', t)} maxLength={120} />
                <Button title="Mark delayed" variant="outline" icon="time-outline" disabled={working} onPress={() => markDelayed(b)} />
              </Panel>
            )}

            {open && (
              <Panel title="Complete this job">
                <View style={f.twoCol}>
                  <TextField
                    label="Final odometer (km)"
                    placeholder={isWalkIn(b) ? 'e.g. 12500' : `Now ${b.motorcycles?.odometer ?? 0}`}
                    value={form.odo}
                    onChangeText={(t) => setField(b.id, 'odo', digitsOnly(t).slice(0, 7))}
                    keyboardType="numeric"
                    style={{ flex: 1 }}
                  />
                  <TextField
                    label="Final price (₱)"
                    placeholder={String(completionEstimate(b).price)}
                    value={form.price}
                    onChangeText={(t) => setField(b.id, 'price', t.replace(/[^0-9.]/g, ''))}
                    keyboardType="numeric"
                    style={{ flex: 1 }}
                  />
                </View>
                <Button title="Mark completed" variant="success" icon="checkmark" size="md" block disabled={working} onPress={() => markCompleted(b)} />
              </Panel>
            )}

            {isStaff && cancellingId !== b.id && (
              <View style={f.actionLinks}>
                {b.status === 'Pending' && <ActionLink label="Reschedule" onPress={() => setMoving(b)} disabled={working} />}
                {canNoShow(b) && <ActionLink label="Mark as no-show" danger onPress={() => markNoShow(b)} disabled={working} />}
                <ActionLink label="Cancel booking" danger onPress={() => setCancellingId(b.id)} disabled={working} />
              </View>
            )}
            {isStaff && cancellingId === b.id && (
              <Card tone="danger">
                <TextField
                  label="Reason (sent to the customer)"
                  placeholder="e.g. Shop closed, customer request"
                  value={form.cancel}
                  onChangeText={(t) => setField(b.id, 'cancel', t)}
                  maxLength={200}
                />
                <ButtonRow style={{ marginTop: 0 }}>
                  <Button title="Cancel booking" variant="danger" disabled={working} onPress={() => cancelJob(b)} />
                  <Button title="Keep it" variant="outline" onPress={() => setCancellingId(null)} />
                </ButtonRow>
              </Card>
            )}
          </Card>
        );
      })}

      {moving && <RescheduleSheet booking={moving} ctx={ctx} onClose={() => setMoving(null)} />}
      {walkIn && <WalkInSheet ctx={ctx} onClose={() => setWalkIn(false)} />}
    </View>
  );
}

function ActionLink({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button">
      <Text style={[f.link, danger && { color: colors.dangerInk }]}>{label}</Text>
    </Pressable>
  );
}

// Icon + main line + faint second line, for the job summary.
// onPress makes the main line a link (used for tap-to-call).
function Meta({ icon, text, sub, onPress }: { icon: ComponentProps<typeof Ionicons>['name']; text: string; sub?: string; onPress?: () => void }) {
  return (
    <View style={f.metaRow}>
      <Ionicons name={icon} size={16} color={colors.hint} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        {onPress ? (
          <Pressable onPress={onPress} accessibilityRole="link" hitSlop={6}>
            <Text style={[f.metaText, f.metaLink]}>{text}</Text>
          </Pressable>
        ) : (
          <Text style={f.metaText}>{text}</Text>
        )}
        {!!sub && <Text style={f.metaSub}>{sub}</Text>}
      </View>
    </View>
  );
}

// One action block inside a job card, separated by a hairline.
function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={f.panel}>
      <View style={f.panelHead}>
        <Text style={f.panelTitle}>{title}</Text>
        {!!hint && <Text style={f.panelHint}>{hint}</Text>}
      </View>
      {children}
    </View>
  );
}

const f = StyleSheet.create({
  focused: { borderColor: colors.accentInk, borderWidth: 2 },
  chipScroll: { marginHorizontal: -spacing.mdl, marginBottom: spacing.md },
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.mdl },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  when: { ...type.caption, color: colors.sub, fontWeight: '600', flex: 1 },
  title: { ...type.title, fontSize: 18, marginTop: spacing.sm },
  meta: { marginTop: spacing.smd, gap: spacing.sm },
  metaRow: { flexDirection: 'row', gap: spacing.sm },
  metaText: { ...type.label, fontWeight: '500' },
  metaLink: { color: colors.accentInk },
  metaSub: { ...type.caption, marginTop: 1 },
  banner: { marginTop: spacing.smd },
  assignRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  assignLabel: { ...type.caption, color: colors.sub },
  assignText: { ...type.label, flex: 1 },
  link: { ...type.label, color: colors.accentInk },
  pickList: { marginTop: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, overflow: 'hidden' },
  pickEmpty: { ...type.subhead, padding: spacing.smd },
  pickItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.smd, paddingHorizontal: spacing.smd + 2 },
  pickDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  pickText: { ...type.label, fontWeight: '500' },
  panel: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm + 2 },
  panelTitle: type.label,
  panelHint: type.caption,
  twoCol: { flexDirection: 'row', gap: spacing.smd },
  actionLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.mdl, rowGap: spacing.sm, marginTop: spacing.md },
});
