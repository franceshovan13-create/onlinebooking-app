import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { fmtDateTime, getSteps, labelFromKey, peso } from '../../lib/format';
import { t } from '../../lib/i18n';
import { slotLabel } from '../../lib/schedule';
import { itemLabel, itemsOf, lineTotal, pendingOf, receiptTotals } from '../../lib/receipt';
import { discountLabel } from '../../lib/discount';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Approval, Booking, BookingItem, WaitlistEntry } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button, ButtonRow } from '../../ui/Button';
import { Card, Divider } from '../../ui/Card';
import { InfoRow, ListGroup, ListRow } from '../../ui/List';
import { Section } from '../../ui/Section';
import { EmptyState } from '../../ui/EmptyState';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { ApprovalBadge, StatusBadge } from '../../ui/StatusBadge';
import { colors, radius, spacing, type } from '../../ui/theme';
import { RescheduleSheet } from '../shared/RescheduleSheet';
import { PhotoStrip } from '../../ui/JobPhotos';
import { photosOf } from '../../lib/photos';

// Customer tab: Status (live repair progress)
export function StatusScreen({ ctx }: { ctx: AppCtx }) {
  const { activeBookings, bikes, notices, items, photos, waitlist, say, sync, go, openThread } = ctx;
  const [working, setWorking] = useState(false);
  const [moving, setMoving] = useState<Booking | null>(null);

  const cancelBooking = async (id: string, ticket: string) => {
    if (working) return;
    const sure = await confirmAction(t('Cancel this booking?'), t('Booking {ticket} will be cancelled and the time slot released. This cannot be undone.', { ticket }), t('Cancel booking'), true);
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
        ? await confirmAction(t('Approve this item?'), t('{item} ({cost}) will be added to your bill. You can’t change your answer later.', { item: itemLabel(item), cost }), t('Approve'))
        : await confirmAction(t('Decline this item?'), t('The shop will not do {item} ({cost}). You can’t change your answer later.', { item: itemLabel(item), cost }), t('Decline'), true);
    if (!sure) return;
    setWorking(true);
    const { error } = await supabase.from('booking_items').update({ approval }).eq('id', item.id);
    setWorking(false);
    if (error) return say('error', error.message);
    say('ok', approval === 'approved' ? t('{item} approved.', { item: item.description }) : t('{item} declined. The shop has been told.', { item: item.description }));
    await sync();
  };

  return (
    <View>
      <ScreenHeader title={t('Repair status')} subtitle={t('Updates appear here automatically.')} />

      {activeBookings.length === 0 ? (
        <EmptyState
          icon="pulse-outline"
          title={t('No active repairs')}
          text={t('Your finished repairs are saved in History.')}
          actionLabel={bikes.length ? t('Book a repair') : undefined}
          onAction={() => go('book')}
        />
      ) : (
        // the booking a notification was opened for comes first, outlined
        [...activeBookings].sort((a, b) => Number(b.id === ctx.focusBookingId) - Number(a.id === ctx.focusBookingId)).map((b) => {
          const lastNotice = notices.find((n) => n.booking_id === b.id);
          const steps = getSteps(b.status);
          const extras = itemsOf(items, b.id);
          const waiting = pendingOf(extras);
          const jobPhotos = photosOf(photos, b.id);
          // Photos linked to an item show next to it; the rest show together.
          const loosePhotos = jobPhotos.filter((p) => !p.item_id || !extras.some((i) => i.id === p.item_id));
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

              {!!b.discount_kind && extras.length === 0 && (
                <View style={s.discount}>
                  <Ionicons name="pricetag-outline" size={14} color={colors.accentInk} />
                  <Text style={s.discountText}>{discountLabel(b)}</Text>
                </View>
              )}

              {b.status === 'Delayed' && <Banner type="error" title={t('Delayed')} text={b.delay_reason || t('The shop will update you soon.')} style={{ marginTop: spacing.smd }} />}
              {!!b.mechanic_notes && <Banner type="info" title={t('Note from the mechanic')} text={b.mechanic_notes} style={{ marginTop: spacing.smd }} />}

              {waiting.length > 0 && (
                <Banner
                  type="warning"
                  title={t('Your approval is needed')}
                  text={
                    waiting.length > 1
                      ? t('The mechanic recommends {n} extra items. Approve or decline below; nothing is added to your bill until you approve.', { n: waiting.length })
                      : t('The mechanic recommends an extra item. Approve or decline below; nothing is added to your bill until you approve.')
                  }
                  style={{ marginTop: spacing.smd }}
                />
              )}

              {extras.length > 0 && (
                <View style={s.extras}>
                  <Text style={s.extrasTitle}>{t('Parts & labour so far')}</Text>
                  {b.services.map((sv) => (
                    <InfoRow key={sv.id} label={sv.title} value={peso(sv.price)} />
                  ))}
                  {extras.map((i) => (
                    <View key={i.id} style={s.extraItem}>
                      <View style={s.extraRow}>
                        <Text style={[s.extraLabel, i.approval === 'declined' && s.struck]}>{itemLabel(i)}</Text>
                        <Text style={[s.extraPrice, i.approval === 'declined' && s.struck]}>{peso(lineTotal(i))}</Text>
                      </View>
                      <PhotoStrip photos={jobPhotos.filter((p) => p.item_id === i.id)} ctx={ctx} size={60} />
                      {i.approval === 'pending' ? (
                        <ButtonRow style={{ marginTop: spacing.xs }}>
                          <Button title={t('Approve')} size="sm" icon="checkmark" disabled={working} onPress={() => answer(i, 'approved')} />
                          <Button title={t('Decline')} size="sm" variant="dangerOutline" disabled={working} onPress={() => answer(i, 'declined')} />
                        </ButtonRow>
                      ) : (
                        <ApprovalBadge approval={i.approval} />
                      )}
                    </View>
                  ))}
                  {receiptTotals(b, extras).discount > 0 && <InfoRow label={discountLabel(b)} value={`−${peso(receiptTotals(b, extras).discount)}`} />}
                  <InfoRow label={t('Estimated total')} value={peso(receiptTotals(b, extras).total)} strong />
                </View>
              )}

              {loosePhotos.length > 0 && (
                <View style={s.extras}>
                  <Text style={s.extrasTitle}>{t('Photos from the shop')}</Text>
                  <PhotoStrip photos={loosePhotos} ctx={ctx} />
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
                    <Text style={[s.stepText, !step.done && { color: colors.hint }]}>{t(step.task)}</Text>
                  </View>
                );
              })}

              <Text style={s.meta}>
                {t('Updated {when}', { when: fmtDateTime(b.updated_at) })}
                {lastNotice ? ` · ${lastNotice.subject}` : ''}
              </Text>

              <Button title={t('Message the shop')} variant="soft" icon="chatbubbles-outline" size="md" block onPress={() => openThread(b.id)} style={{ marginTop: spacing.md }} />
              {b.status === 'Pending' && (
                <ButtonRow style={{ marginTop: spacing.sm }}>
                  <Button title={t('Reschedule')} variant="outline" icon="calendar-outline" disabled={working} onPress={() => setMoving(b)} />
                  <Button title={t('Cancel booking')} variant="dangerOutline" loading={working} onPress={() => cancelBooking(b.id, b.ticket)} />
                </ButtonRow>
              )}
            </Card>
          );
        })
      )}

      {waitlist.length > 0 && <Waitlist entries={waitlist} ctx={ctx} />}

      {moving && <RescheduleSheet booking={moving} ctx={ctx} onClose={() => setMoving(null)} />}
    </View>
  );
}

// Full time slots the customer asked to be told about.
function Waitlist({ entries, ctx }: { entries: WaitlistEntry[]; ctx: AppCtx }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = async (w: WaitlistEntry) => {
    setRemoving(w.id);
    const { error } = await supabase.from('slot_waitlist').delete().eq('id', w.id);
    setRemoving(null);
    if (error) return ctx.say('error', error.message);
    await ctx.sync();
  };
  return (
    <Section title={t('Waiting for a spot')}>
      <Text style={s.waitHint}>{t('We’ll notify you as soon as one of these times opens up. First to book gets it.')}</Text>
      <ListGroup>
        {entries.map((w) => (
          <ListRow
            key={w.id}
            icon="hourglass-outline"
            title={labelFromKey(w.service_date)}
            subtitle={slotLabel(w.time_slot)}
            right={<Button title={t('Remove')} size="sm" variant="outline" loading={removing === w.id} onPress={() => remove(w)} />}
          />
        ))}
      </ListGroup>
    </Section>
  );
}

const s = StyleSheet.create({
  waitHint: { ...type.subhead, marginBottom: spacing.sm },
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
  discount: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  discountText: { ...type.caption, color: colors.accentInk, fontWeight: '600' },
});
