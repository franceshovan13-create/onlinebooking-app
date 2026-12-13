import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fmtDateTime, formatPhone, isWalkIn, labelFromKey, peso } from '../../lib/format';
import { confirmAction } from '../../lib/confirm';
import { payOnline } from '../../lib/functions';
import { discountLabel } from '../../lib/discount';
import { t } from '../../lib/i18n';
import { approvedOf, isPaid, itemLabel, itemsOf, lineTotal, PAYMENT_METHODS, paymentLabel, receiptTotals, shareReceipt } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Notice, PaymentMethod } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { IconButton } from '../../ui/IconButton';
import { InfoRow } from '../../ui/List';
import { Stars, ratingLabel } from '../../ui/Stars';
import { Badge, StatusBadge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, statusBarStyle, type } from '../../ui/theme';
import { AuditTrail } from '../staff/AuditLog';
import { MessageThread } from './MessageThread';
import { JobPhotos, PhotoStrip } from '../../ui/JobPhotos';
import { photosOf } from '../../lib/photos';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.block}>
      <Text style={s.blockTitle}>{title}</Text>
      <Card style={s.blockCard}>{children}</Card>
    </View>
  );
}

// Full-page details of one finished job. Opens from the History list.
export function HistoryDetail({ booking, ctx, onClose }: { booking: Booking | null; ctx: AppCtx; onClose: () => void }) {
  const b = booking;
  const isWorker = ctx.isStaff || ctx.isMechanic;

  // Load this booking's activity (staff can read every notification for it;
  // customers and mechanics see the ones sent to them).
  const [loadedActivity, setLoadedActivity] = useState<{ bookingId: string; list: Notice[] } | null>(null);
  const bookingId = b?.id;
  useEffect(() => {
    if (!bookingId) return;
    let active = true;
    supabase
      .from('notifications')
      .select('*')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (active && data) setLoadedActivity({ bookingId, list: data as Notice[] });
      });
    return () => {
      active = false;
    };
  }, [bookingId]);
  const activity = loadedActivity && loadedActivity.bookingId === bookingId ? loadedActivity.list : [];
  const completed = b?.status === 'Completed';
  const extras = b ? itemsOf(ctx.items, b.id) : [];
  const totals = b ? receiptTotals(b, extras) : { subtotal: 0, discount: 0, discountLabel: '', total: 0, adjustment: 0 };
  const finalPrice = totals.total;
  const paid = b ? isPaid(b) : false;
  const totalLabel = paid ? t('Total paid') : t('Amount due');
  // The conversation opens on top of this page (one modal inside the other).
  const [chatOpen, setChatOpen] = useState(false);
  const review = b ? ctx.reviews.find((r) => r.booking_id === b.id) : undefined;
  const jobPhotos = b ? photosOf(ctx.photos, b.id) : [];
  // Staff and the job's mechanic can still add "after" photos to a completed job.
  const canPhoto = !!b && completed && (ctx.isStaff || (ctx.isMechanic && b.assigned_mechanic_id === ctx.profile.id));

  // Kept with the booking it belongs to, so it doesn't show on the next one opened.
  const [failed, setFailed] = useState<{ bookingId: string; text: string } | null>(null);
  const shareError = failed && failed.bookingId === bookingId ? failed.text : '';
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (!b || sharing) return;
    setSharing(true);
    setFailed(null);
    try {
      await shareReceipt(b, extras, isWorker ? undefined : review);
    } catch (e) {
      setFailed({ bookingId: b.id, text: e instanceof Error ? e.message : t('Could not create the receipt.') });
    }
    setSharing(false);
  };

  return (
    <Modal visible={!!b} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safe}>
        <StatusBar barStyle={statusBarStyle} />
        <View style={s.frame}>
          <View style={s.topBar}>
            <IconButton icon="arrow-back" onPress={onClose} accessibilityLabel={t('Back')} />
            <Text style={s.topTitle} accessibilityRole="header">
              {t('Service details')}
            </Text>
            {b ? <IconButton icon="chatbubbles-outline" onPress={() => setChatOpen(true)} accessibilityLabel={t('Messages')} /> : <View style={{ width: 40 }} />}
          </View>

          {b && (
            <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
              <View style={s.hero}>
                <View style={s.heroTop}>
                  <Text style={s.ticket}>{b.ticket}</Text>
                  <StatusBadge status={b.status} />
                </View>
                <Text style={s.heroTitle}>{b.service_title}</Text>
                <Text style={s.heroSub}>
                  {labelFromKey(b.service_date)} · {b.time_slot}
                </Text>
                <View style={s.totalRow}>
                  <View style={s.totalLeft}>
                    <Text style={s.totalLabel}>{completed ? totalLabel : t('Not charged')}</Text>
                    {completed && <Badge label={paid ? `${t('Paid')} · ${t(paymentLabel(b.payment_method))}` : t('Unpaid')} color={paid ? colors.successInk : colors.warning} />}
                  </View>
                  <Text style={[s.total, !completed && { color: colors.hint }]}>{peso(completed ? finalPrice : 0)}</Text>
                </View>
              </View>

              <Block title={t('Motorcycle')}>
                <InfoRow label={t('Model')} value={b.motorcycles?.model ?? '-'} />
                <InfoRow label={t('Plate number')} value={b.motorcycles?.plate ?? '-'} />
                {completed && b.final_odometer !== null && <InfoRow label={t('Odometer at service')} value={`${b.final_odometer.toLocaleString()} km`} />}
              </Block>

              {isWorker && (
                <Block title="Customer">
                  <InfoRow label="Name" value={b.profiles?.full_name ?? '-'} />
                  <InfoRow label="Email" value={b.profiles?.email || (isWalkIn(b) ? 'Walk-in guest (no account)' : '-')} />
                  <InfoRow label="Mobile" value={b.profiles?.phone ? formatPhone(b.profiles.phone) : '-'} />
                  <InfoRow label="Address" value={b.profiles?.address || '-'} />
                  {b.mechanic && <InfoRow label="Mechanic" value={b.mechanic.full_name} />}
                </Block>
              )}

              {!completed && !!b.cancel_reason && (
                <Block title={t('Reason for cancelling')}>
                  <Text style={s.note}>{b.cancel_reason}</Text>
                </Block>
              )}

              <Block title={t('Schedule')}>
                <InfoRow label={t('Appointment')} value={`${labelFromKey(b.service_date)}, ${b.time_slot}`} />
                <InfoRow label={t('Booked on')} value={fmtDateTime(b.created_at)} />
                <InfoRow label={completed ? t('Completed on') : b.status === 'No-show' ? t('Marked as no-show') : t('Cancelled on')} value={fmtDateTime(b.updated_at)} />
              </Block>

              {completed ? (
                <>
                  <Block title={t('Receipt')}>
                    {b.services.map((sv) => (
                      <InfoRow key={sv.id} label={sv.title} value={peso(sv.price)} />
                    ))}
                    {approvedOf(extras).map((i) => (
                      <InfoRow key={i.id} label={itemLabel(i)} value={peso(lineTotal(i))} />
                    ))}
                    {(approvedOf(extras).length > 0 || totals.adjustment !== 0 || totals.discount > 0) && <InfoRow label={t('Subtotal')} value={peso(totals.subtotal)} />}
                    {totals.discount > 0 && <InfoRow label={totals.discountLabel} value={`−${peso(totals.discount)}`} />}
                    {totals.adjustment !== 0 && (
                      <InfoRow label={totals.adjustment < 0 ? t('Other discount') : t('Adjustment')} value={`${totals.adjustment < 0 ? '−' : '+'}${peso(Math.abs(totals.adjustment))}`} />
                    )}
                    <InfoRow label={totalLabel} value={peso(totals.total)} strong />
                  </Block>
                  <Payment booking={b} ctx={ctx} />
                  {!!shareError && <Banner type="error" text={shareError} style={{ marginBottom: spacing.smd }} />}
                  <Button title={t('Save or share receipt')} icon="share-outline" variant="outline" size="md" block loading={sharing} onPress={share} style={{ marginBottom: spacing.mdl }} />
                </>
              ) : (
                <Block title={t('Price')}>
                  <InfoRow label={t('Estimated')} value={peso(b.price)} />
                  {!!b.discount_kind && <InfoRow label={t('Discount')} value={discountLabel(b)} />}
                  <InfoRow label={t('Final')} value={t('Not charged')} />
                </Block>
              )}

              {review && (
                <Block title={isWorker ? 'Customer rating' : t('Your rating')}>
                  <View style={s.ratingHead}>
                    <Stars value={review.rating} size={20} />
                    <Text style={s.ratingLabel}>{t(ratingLabel(review.rating))}</Text>
                  </View>
                  {!!review.comment && <Text style={s.note}>{review.comment}</Text>}
                  <Text style={s.ratingDate}>{fmtDateTime(review.created_at)}</Text>
                </Block>
              )}
              {completed && !review && !isWorker && <RateService booking={b} ctx={ctx} />}

              {(jobPhotos.length > 0 || canPhoto) && (
                <Block title={t('Photos')}>
                  <View style={{ paddingVertical: spacing.sm }}>
                    {canPhoto ? <JobPhotos booking={b} photos={jobPhotos} items={extras} ctx={ctx} /> : <PhotoStrip photos={jobPhotos} ctx={ctx} />}
                  </View>
                </Block>
              )}

              {!!b.mechanic_notes && (
                <Block title={t("Mechanic's notes")}>
                  <Text style={s.note}>{b.mechanic_notes}</Text>
                </Block>
              )}

              {!!b.notes && (
                <Block title={isWorker ? "Customer's notes" : t('Your notes')}>
                  <Text style={s.note}>{b.notes}</Text>
                </Block>
              )}

              {ctx.isStaff && <AuditTrail bookingId={b.id} ctx={ctx} />}

              {activity.length > 0 && (
                <Block title={t('Activity')}>
                  {activity.map((n, i) => (
                    <View key={n.id} style={s.activityRow}>
                      <View style={s.activityLeft}>
                        <View style={s.activityDot} />
                        {i < activity.length - 1 && <View style={s.activityLine} />}
                      </View>
                      <View style={{ flex: 1, paddingBottom: i < activity.length - 1 ? spacing.md : 0 }}>
                        <Text style={s.activityText}>{n.subject}</Text>
                        <Text style={s.activityTime}>{fmtDateTime(n.created_at)}</Text>
                      </View>
                    </View>
                  ))}
                </Block>
              )}
            </ScrollView>
          )}
        </View>
        {b && chatOpen && <MessageThread booking={b} ctx={ctx} onClose={() => setChatOpen(false)} />}
      </SafeAreaView>
    </Modal>
  );
}

// Payment on a completed job. Staff record how it was paid (or undo a
// mistake); the customer can pay online (GCash, Maya, card); everyone else
// sees whether it has been paid.
function Payment({ booking, ctx }: { booking: Booking; ctx: AppCtx }) {
  const [working, setWorking] = useState(false);
  const paid = isPaid(booking);
  const isOwner = !!booking.customer_id && booking.customer_id === ctx.profile.id;

  const pay = async () => {
    if (working) return;
    setWorking(true);
    try {
      const result = await payOnline(booking.id);
      if (result === 'paid') ctx.say('ok', t('Payment sent. {ticket} will show as paid in a moment.', { ticket: booking.ticket }));
    } catch (e) {
      ctx.say('error', e instanceof Error ? e.message : t('Could not start the payment.'));
    }
    setWorking(false);
    await ctx.sync();
  };

  const save = async (method: PaymentMethod | '') => {
    if (working) return;
    const amount = peso(booking.final_price ?? booking.price);
    const sure = method
      ? await confirmAction('Record payment?', `${booking.ticket}: ${amount} paid by ${paymentLabel(method)}.${booking.customer_id ? ' The customer will get a confirmation.' : ''}`, 'Record payment')
      : await confirmAction('Mark as unpaid?', `${booking.ticket} will show as not paid yet. Use this only to fix a mistake.`, 'Mark unpaid', true);
    if (!sure) return;
    setWorking(true);
    const { error } = await supabase.from('bookings').update({ payment_method: method }).eq('id', booking.id);
    setWorking(false);
    if (error) return ctx.say('error', error.message);
    ctx.say('ok', method ? `Payment for ${booking.ticket} recorded.` : `${booking.ticket} marked as unpaid.`);
    await ctx.sync();
  };

  return (
    <Block title={t('Payment')}>
      <InfoRow label={t('Status')} value={paid ? t('Paid') : t('Not paid yet')} strong={!paid} />
      {paid && booking.payment_method !== 'other' && (
        <InfoRow label={t('Method')} value={`${t(paymentLabel(booking.payment_method))}${booking.payment_ref ? ` · ${t('online')}` : ''}`} />
      )}
      {paid && booking.paid_at && <InfoRow label={t('Paid on')} value={fmtDateTime(booking.paid_at)} />}
      {isOwner && !paid && (
        <View style={s.payPanel}>
          <Text style={s.payHint}>{t('Pay now with GCash, Maya or a card, or pay at the shop when you pick up your motorcycle.')}</Text>
          <Button title={t('Pay online')} icon="card-outline" variant="accent" size="md" block loading={working} onPress={pay} />
        </View>
      )}
      {ctx.isStaff && !paid && (
        <View style={s.payPanel}>
          <Text style={s.payHint}>Record the payment when the customer pays:</Text>
          <ButtonRow style={{ marginTop: 0 }}>
            {PAYMENT_METHODS.map((m) => (
              <Button key={m.key} title={m.label} size="sm" variant={m.key === 'cash' ? 'primary' : 'outline'} disabled={working} onPress={() => save(m.key)} />
            ))}
          </ButtonRow>
        </View>
      )}
      {ctx.isStaff && paid && !booking.payment_ref && (
        <View style={s.payPanel}>
          <Button title="Mark as unpaid" size="sm" variant="dangerOutline" disabled={working} onPress={() => save('')} />
        </View>
      )}
    </Block>
  );
}

// Customer: rate a completed service once (1-5 stars and an optional comment).
function RateService({ booking, ctx }: { booking: Booking; ctx: AppCtx }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  const send = async () => {
    if (working || rating === 0) return;
    setWorking(true);
    setError('');
    const { error: e } = await supabase.from('booking_reviews').insert({ booking_id: booking.id, rating, comment: comment.trim() });
    setWorking(false);
    if (e) return setError(e.code === '23505' ? t('You have already rated this service.') : e.message);
    await ctx.sync();
  };

  return (
    <Block title={t('Rate this service')}>
      <Text style={[s.note, { paddingBottom: 0 }]}>{t('How did we do? Your rating helps the shop improve.')}</Text>
      <View style={s.ratingPick}>
        <Stars value={rating} onChange={setRating} size={32} />
        <Text style={s.ratingLabel}>{rating ? t(ratingLabel(rating)) : t('Tap a star')}</Text>
      </View>
      <TextField placeholder={t('Tell us more (optional)')} accessibilityLabel={t('Comment')} value={comment} onChangeText={setComment} multiline maxLength={500} />
      {!!error && <Banner type="error" text={error} style={{ marginTop: spacing.sm }} />}
      <Button title={t('Send rating')} icon="star" variant="accent" size="md" block disabled={rating === 0} loading={working} onPress={send} style={{ marginVertical: spacing.smd }} />
      <Text style={s.ratingDate}>{t('Ratings can’t be changed once sent.')}</Text>
    </Block>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.mdl, paddingVertical: spacing.sm },
  topTitle: type.headline,
  body: { paddingHorizontal: spacing.mdl, paddingTop: spacing.sm, paddingBottom: spacing.xl + 8 },
  hero: { paddingVertical: spacing.md, marginBottom: spacing.sm },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticket: { ...type.caption, fontWeight: '600', letterSpacing: 0.5 },
  heroTitle: { ...type.display, marginTop: spacing.sm },
  heroSub: { ...type.subhead, marginTop: spacing.xs },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: spacing.mdl, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  totalLeft: { gap: spacing.xs },
  totalLabel: { ...type.subhead },
  payPanel: { paddingVertical: spacing.sm, gap: spacing.sm },
  payHint: type.caption,
  total: { ...type.hero, fontSize: 28, lineHeight: 34 },
  block: { marginBottom: spacing.mdl },
  blockTitle: { ...type.overline, marginBottom: spacing.sm },
  blockCard: { paddingVertical: spacing.xs + 2, marginBottom: 0 },
  note: { ...type.body, paddingVertical: spacing.sm },
  activityRow: { flexDirection: 'row', paddingTop: spacing.sm },
  activityLeft: { width: 18, alignItems: 'center', marginRight: spacing.sm },
  activityDot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: colors.accent, marginTop: 5 },
  activityLine: { flex: 1, width: 1, backgroundColor: colors.line, marginTop: spacing.xs },
  activityText: { ...type.label, fontWeight: '500' },
  activityTime: { ...type.caption, marginTop: 2 },
  ratingHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  ratingPick: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, paddingVertical: spacing.md },
  ratingLabel: { ...type.label, color: colors.sub },
  ratingDate: { ...type.caption, paddingBottom: spacing.sm },
});
