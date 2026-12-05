import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { TIME_SLOTS } from '../../lib/constants';
import { digitsOnly, labelFromKey, peso, toDay } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { StatusBadge } from '../../ui/StatusBadge';
import { styles } from '../../ui/styles';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing } from '../../ui/theme';

type JobForm = { delay: string; odo: string; price: string; note: string | null; cancel: string };
const EMPTY_FORM: JobForm = { delay: '', odo: '', price: '', note: null, cancel: '' };

type Filter = 'all' | 'today' | 'upcoming' | 'overdue' | 'unassigned';

// Jobs board. Staff (front desk) see every open booking, assign mechanics and
// cancel. Mechanics see only the jobs assigned to them.
export function JobsScreen({ ctx }: { ctx: AppCtx }) {
  const { activeBookings, people, isStaff, isMechanic, say, sync } = ctx;

  const [jobForms, setJobForms] = useState<Record<string, JobForm>>({});
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const mechanics = people.filter((p) => p.role === 'mechanic' || p.role === 'staff');

  const todayKey = toDay(new Date()).key;
  // Overdue = still Pending after its booked day (likely a no-show).
  const isOverdue = (b: Booking) => b.status === 'Pending' && b.service_date < todayKey;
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

  const sortKey = (b: Booking) => `${b.service_date}-${String(TIME_SLOTS.indexOf(b.time_slot)).padStart(2, '0')}`;
  const jobsSorted = [...activeBookings].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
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

  const markCompleted = async (b: Booking) => {
    const f = getForm(b.id);
    if (!f.odo) return say('error', 'Enter the final odometer reading.');
    const odo = parseInt(f.odo, 10);
    const price = f.price.trim() === '' ? b.price : Number(f.price);
    if (!Number.isFinite(price) || price < 0) return say('error', 'Enter a valid final price.');
    const sure = await confirmAction(
      'Complete this job?',
      `${b.ticket}: final odometer ${odo.toLocaleString()} km, final price ${peso(price)}. The customer will be told the motorcycle is ready. This cannot be undone.`,
      'Mark completed'
    );
    if (!sure) return;
    const ok = await update(b.id, {
      status: 'Completed',
      final_odometer: odo,
      final_price: price,
      mechanic_notes: (f.note ?? b.mechanic_notes).trim(),
    });
    if (ok) {
      clearForm(b.id);
      say('ok', `Job ${b.ticket} completed.`);
    }
  };

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>{isMechanic ? 'My jobs' : 'Jobs'}</Text>
      <Text style={styles.screenSubDescription}>
        {isMechanic ? 'Jobs assigned to you, earliest first. Customers see your updates instantly.' : 'Open bookings, earliest first. Customers see changes instantly.'}
      </Text>

      <View style={f.chips}>
        {filters.map((x) => {
          const count = jobsSorted.filter((b) => matches(b, x.key)).length;
          return <Chip key={x.key} label={count > 0 ? `${x.label} (${count})` : x.label} selected={filter === x.key} onPress={() => setFilter(x.key)} />;
        })}
      </View>

      {jobsInOrder.length === 0 && (
        <EmptyState
          title={filter === 'all' ? 'No active jobs' : `Nothing in ${filters.find((x) => x.key === filter)?.label}`}
          text={isMechanic ? 'Jobs assigned to you will appear here automatically.' : 'New bookings will appear here automatically.'}
        />
      )}

      {jobsInOrder.map((b) => {
        const form = getForm(b.id);
        const noteValue = form.note ?? b.mechanic_notes;
        const noteDirty = form.note !== null && form.note.trim() !== b.mechanic_notes;
        const open = b.status === 'In Progress' || b.status === 'Delayed';
        return (
          <Card key={b.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.trackingHeroBike}>{b.service_title}</Text>
              <StatusBadge status={b.status} />
            </View>
            <Text style={styles.trackingHeroTask}>{b.profiles?.full_name} · {b.profiles?.email}</Text>
            <Text style={styles.trackingHeroTask}>
              {b.motorcycles?.model} ({b.motorcycles?.plate}) · {b.motorcycles?.odometer.toLocaleString()} km
            </Text>
            <Text style={styles.timestampText}>
              {labelFromKey(b.service_date)}, {b.time_slot} · {b.ticket} · Est. {peso(b.price)}
            </Text>

            {isStaff && (
              <View style={f.assignRow}>
                <Ionicons name="person-circle-outline" size={18} color={colors.sub} />
                <Text style={f.assignText}>{b.mechanic?.full_name ?? 'No mechanic assigned'}</Text>
                <Pressable onPress={() => setAssigningId(assigningId === b.id ? null : b.id)} disabled={working} hitSlop={8} accessibilityRole="button">
                  <Text style={f.link}>{assigningId === b.id ? 'Close' : b.assigned_mechanic_id ? 'Change' : 'Assign'}</Text>
                </Pressable>
              </View>
            )}
            {isStaff && assigningId === b.id && (
              <View style={f.pickList}>
                {mechanics.length === 0 && <Text style={[styles.helperText, { padding: spacing.smd, marginBottom: 0 }]}>No mechanics yet. Open Customers and make an account a mechanic.</Text>}
                {mechanics.map((m) => {
                  const current = m.id === b.assigned_mechanic_id;
                  return (
                    <Pressable
                      key={m.id}
                      style={({ pressed }) => [f.pickItem, pressed && { backgroundColor: colors.bg }]}
                      onPress={() => assign(b, m.id)}
                      disabled={working}
                      accessibilityRole="button"
                      accessibilityState={{ selected: current }}
                    >
                      <Text style={[f.pickText, current && { fontWeight: '900' }]}>
                        {m.full_name}
                        {m.role === 'staff' ? ' (staff)' : ''}
                      </Text>
                      {current && <Ionicons name="checkmark" size={18} color={colors.ink} />}
                    </Pressable>
                  );
                })}
                {!!b.assigned_mechanic_id && (
                  <Pressable style={f.pickItem} onPress={() => assign(b, null)} disabled={working} accessibilityRole="button">
                    <Text style={[f.pickText, { color: colors.sub }]}>Remove assignment</Text>
                  </Pressable>
                )}
              </View>
            )}

            {isOverdue(b) && (
              <View style={styles.delayBox}>
                <Text style={styles.delayText}>Overdue: booked for {labelFromKey(b.service_date)} but not started.</Text>
              </View>
            )}
            {!!b.notes && <Text style={styles.historyNotes}>Customer notes: {b.notes}</Text>}
            {b.status === 'Delayed' && (
              <View style={styles.delayBox}>
                <Text style={styles.delayText}>Delayed: {b.delay_reason}</Text>
              </View>
            )}

            {(b.status === 'Pending' || b.status === 'Delayed') && (
              <ButtonRow>
                <Button
                  title={b.status === 'Pending' ? 'Start work' : 'Resume work'}
                  icon="play"
                  disabled={working}
                  onPress={() => update(b.id, { status: 'In Progress' })}
                />
              </ButtonRow>
            )}

            {open && (
              <Card tone="muted">
                <TextField
                  label="Progress note (visible to the customer)"
                  placeholder="What has been done so far, parts replaced, advice..."
                  value={noteValue}
                  onChangeText={(t) => setField(b.id, 'note', t)}
                  multiline
                  maxLength={500}
                />
                <Button title="Save note" variant="outline" disabled={!noteDirty || working} onPress={() => saveNote(b)} />
              </Card>
            )}

            {b.status === 'In Progress' && (
              <Card tone="muted">
                <TextField label="Delay reason" placeholder="e.g. Waiting for parts" value={form.delay} onChangeText={(t) => setField(b.id, 'delay', t)} maxLength={120} />
                <Button title="Mark delayed" variant="warning" icon="time-outline" disabled={working} onPress={() => markDelayed(b)} />
              </Card>
            )}

            {open && (
              <Card tone="muted">
                <Text style={[styles.summaryTitle, { marginBottom: spacing.sm }]}>Complete this job</Text>
                <TextField
                  label="Final odometer (km)"
                  placeholder={`Current: ${b.motorcycles?.odometer ?? 0}`}
                  value={form.odo}
                  onChangeText={(t) => setField(b.id, 'odo', digitsOnly(t).slice(0, 7))}
                  keyboardType="numeric"
                />
                <TextField
                  label="Final price (₱)"
                  placeholder={String(b.price)}
                  value={form.price}
                  onChangeText={(t) => setField(b.id, 'price', t.replace(/[^0-9.]/g, ''))}
                  keyboardType="numeric"
                />
                <Button title="Mark completed" variant="success" icon="checkmark" disabled={working} onPress={() => markCompleted(b)} />
              </Card>
            )}

            {isStaff && cancellingId !== b.id && (
              <Pressable
                onPress={() => {
                  setCancellingId(b.id);
                  if (isOverdue(b) && !form.cancel) setField(b.id, 'cancel', 'No-show');
                }}
                style={{ marginTop: spacing.md, alignSelf: 'flex-start' }}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[f.link, { color: colors.danger }]}>{isOverdue(b) ? 'Mark as no-show' : 'Cancel booking'}</Text>
              </Pressable>
            )}
            {isStaff && cancellingId === b.id && (
              <Card tone="danger">
                <TextField
                  label="Reason (sent to the customer)"
                  placeholder="e.g. No-show, shop closed, customer request"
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
    </View>
  );
}

const f = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  assignRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, marginTop: spacing.smd, paddingTop: spacing.smd, borderTopWidth: 1, borderTopColor: colors.soft },
  assignText: { fontSize: 13, fontWeight: '700', color: colors.ink, flex: 1 },
  link: { fontSize: 13, fontWeight: '800', color: colors.ink },
  pickList: { marginTop: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, overflow: 'hidden' },
  pickItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.smd, paddingHorizontal: spacing.md - 2, borderBottomWidth: 1, borderBottomColor: colors.soft },
  pickText: { fontSize: 14, fontWeight: '600', color: colors.ink },
});
