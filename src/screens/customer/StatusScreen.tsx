import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { fmtDateTime, getSteps, labelFromKey, peso } from '../../lib/format';
import { extrasTotal, itemLabel, itemsOf, lineTotal, pendingOf } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Approval, Booking, BookingItem } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button, ButtonRow } from '../../ui/Button';
import { Card, Divider } from '../../ui/Card';
import { InfoRow } from '../../ui/List';
import { EmptyState } from '../../ui/EmptyState';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { ApprovalBadge, StatusBadge } from '../../ui/StatusBadge';
import { colors, radius, spacing, type } from '../../ui/theme';
import { RescheduleSheet } from '../shared/RescheduleSheet';

// Customer tab: Status (live repair progress)
export function StatusScreen({ ctx }: { ctx: AppCtx }) {
  const { activeBookings, bikes, notices, items, say, sync, go } = ctx;
  const [working, setWorking] = useState(false);
  const [moving, setMoving] = useState<Booking | null>(null);

  const cancelBooking = async (id: string, ticket: string) => {
    if (working) return;
    const sure = await confirmAction('Cancel this booking?', `Booking ${ticket} will be cancelled and the time slot released. This cannot be undone.`, 'Cancel booking', true);
    if (!sure) return;
    setWorking(true);
    const { error } = await supabase.from('bookings').update({ status: 'Cancelled' }).eq('id', id);
    setWorking(false);
    if (error) say('error', error.message);
    await sync();
  };

  // Approve or decline an extra part or labour line (once).
  const answer = async (item: BookingItem, approval: Approval) => {
    if (working) return;
    const cost = peso(lineTotal(item));
    const sure =
      approval === 'approved'
        ? await confirmAction('Approve this item?', `${itemLabel(item)} (${cost}) will be added to your bill. You can’t change your answer later.`, 'Approve')
        : await confirmAction('Decline this item?', `The shop will not do ${itemLabel(item)} (${cost}). You can’t change your answer later.`, 'Decline', true);
    if (!sure) return;
    setWorking(true);
    const { error } = await supabase.from('booking_items').update({ approval }).eq('id', item.id);
    setWorking(false);
    if (error) return say('error', error.message);
    say('ok', approval === 'approved' ? `${item.description} approved.` : `${item.description} declined. The shop has been told.`);
    await sync();
  };

  return (
    <View>
      <ScreenHeader title="Repair status" subtitle="Updates appear here automatically." />

      {activeBookings.length === 0 ? (
        <EmptyState
          icon="pulse-outline"
          title="No active repairs"
          text="Your finished repairs are saved in History."
          actionLabel={bikes.length ? 'Book a repair' : undefined}
          onAction={() => go('book')}
        />
      ) : (
        // the booking a notification was opened for comes first, outlined
        [...activeBookings].sort((a, b) => Number(b.id === ctx.focusBookingId) - Number(a.id === ctx.focusBookingId)).map((b) => {
          const lastNotice = notices.find((n) => n.booking_id === b.id);
          const steps = getSteps(b.status);
          const extras = itemsOf(items, b.id);
          const waiting = pendingOf(extras);
          return (
            <Card key={b.id} style={[{ marginBottom: spacing.md }, b.id === ctx.focusBookingId && s.focused]}>
              <View style={s.head}>
                <Text style={s.ticket}>{b.ticket}</Text>
                <StatusBadge status={b.status} />
              </View>
              <Text style={s.title}>{b.service_title}</Text>
              <Text style={s.sub}>
                {b.motorcycles?.model} · {labelFromKey(b.service_date)}, {b.time_slot}
              </Text>

              {b.status === 'Delayed' && <Banner type="error" title="Delayed" text={b.delay_reason || 'The shop will update you soon.'} style={{ marginTop: spacing.smd }} />}
              {!!b.mechanic_notes && <Banner type="info" title="Note from the mechanic" text={b.mechanic_notes} style={{ marginTop: spacing.smd }} />}

              {waiting.length > 0 && (
                <Banner
                  type="warning"
                  title="Your approval is needed"
                  text={`The mechanic recommends ${waiting.length > 1 ? `${waiting.length} extra items` : 'an extra item'}. Approve or decline below; nothing is added to your bill until you approve.`}
                  style={{ marginTop: spacing.smd }}
                />
              )}

              {extras.length > 0 && (
                <View style={s.extras}>
                  <Text style={s.extrasTitle}>Parts & labour so far</Text>
                  {b.services.map((sv) => (
                    <InfoRow key={sv.id} label={sv.title} value={peso(sv.price)} />
                  ))}
                  {extras.map((i) => (
                    <View key={i.id} style={s.extraItem}>
                      <View style={s.extraRow}>
                        <Text style={[s.extraLabel, i.approval === 'declined' && s.struck]}>{itemLabel(i)}</Text>
                        <Text style={[s.extraPrice, i.approval === 'declined' && s.struck]}>{peso(lineTotal(i))}</Text>
                      </View>
                      {i.approval === 'pending' ? (
                        <ButtonRow style={{ marginTop: spacing.xs }}>
                          <Button title="Approve" size="sm" icon="checkmark" disabled={working} onPress={() => answer(i, 'approved')} />
                          <Button title="Decline" size="sm" variant="dangerOutline" disabled={working} onPress={() => answer(i, 'declined')} />
                        </ButtonRow>
                      ) : (
                        <ApprovalBadge approval={i.approval} />
                      )}
                    </View>
                  ))}
                  <InfoRow label="Estimated total" value={peso(Number(b.price) + extrasTotal(extras))} strong />
                </View>
              )}

              <Divider style={{ marginVertical: spacing.md }} />

              {steps.map((step, i) => {
                const delayed = step.id === 'delayed';
                const tint = delayed ? colors.danger : colors.accent;
                return (
                  <View key={step.id} style={s.step}>
                    <View style={s.rail}>
                      <View style={[s.node, step.done && { backgroundColor: tint, borderColor: tint }]}>
                        {step.done && <Ionicons name={delayed ? 'alert' : 'checkmark'} size={11} color={delayed ? colors.onPrimary : colors.onAccent} />}
                      </View>
                      {i < steps.length - 1 && <View style={[s.line, steps[i + 1].done && { backgroundColor: colors.accent }]} />}
                    </View>
                    <Text style={[s.stepText, !step.done && { color: colors.hint }]}>{step.task}</Text>
                  </View>
                );
              })}

              <Text style={s.meta}>
                Updated {fmtDateTime(b.updated_at)}
                {lastNotice ? ` · ${lastNotice.subject}` : ''}
              </Text>

              {b.status === 'Pending' && (
                <ButtonRow style={{ marginTop: spacing.md }}>
                  <Button title="Reschedule" variant="outline" icon="calendar-outline" disabled={working} onPress={() => setMoving(b)} />
                  <Button title="Cancel booking" variant="dangerOutline" loading={working} onPress={() => cancelBooking(b.id, b.ticket)} />
                </ButtonRow>
              )}
            </Card>
          );
        })
      )}

      {moving && <RescheduleSheet booking={moving} ctx={ctx} onClose={() => setMoving(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  focused: { borderColor: colors.accentInk, borderWidth: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticket: { ...type.caption, fontWeight: '600', letterSpacing: 0.5 },
  title: { ...type.title, fontSize: 18, marginTop: spacing.sm },
  sub: { ...type.subhead, marginTop: 2 },
  step: { flexDirection: 'row', minHeight: 36 },
  rail: { width: 20, alignItems: 'center', marginRight: spacing.smd },
  node: { width: 18, height: 18, borderRadius: radius.full, borderWidth: 2, borderColor: colors.muted, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  stepText: { ...type.label, fontWeight: '500', paddingTop: 1, flex: 1 },
  meta: { ...type.caption, marginTop: spacing.sm },
  extras: { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  extrasTitle: { ...type.overline, marginBottom: spacing.xs },
  extraItem: { paddingVertical: spacing.sm, gap: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  extraRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.smd },
  extraLabel: { ...type.label, fontWeight: '500', flex: 1 },
  extraPrice: type.label,
  struck: { color: colors.hint, textDecorationLine: 'line-through' },
});
