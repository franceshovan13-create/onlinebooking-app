import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fmtDateTime, formatPhone, isWalkIn, labelFromKey, peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Notice } from '../../lib/types';
import { Card } from '../../ui/Card';
import { IconButton } from '../../ui/IconButton';
import { InfoRow } from '../../ui/List';
import { StatusBadge } from '../../ui/StatusBadge';
import { colors, radius, spacing, type } from '../../ui/theme';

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
  const finalPrice = b ? (b.final_price ?? b.price) : 0;

  return (
    <Modal visible={!!b} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={s.frame}>
          <View style={s.topBar}>
            <IconButton icon="arrow-back" onPress={onClose} accessibilityLabel="Back" />
            <Text style={s.topTitle} accessibilityRole="header">
              Service details
            </Text>
            <View style={{ width: 40 }} />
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
                  <Text style={s.totalLabel}>{completed ? 'Total paid' : 'Not charged'}</Text>
                  <Text style={[s.total, !completed && { color: colors.hint }]}>{peso(completed ? finalPrice : 0)}</Text>
                </View>
              </View>

              <Block title="Motorcycle">
                <InfoRow label="Model" value={b.motorcycles?.model ?? '-'} />
                <InfoRow label="Plate number" value={b.motorcycles?.plate ?? '-'} />
                {completed && b.final_odometer !== null && <InfoRow label="Odometer at service" value={`${b.final_odometer.toLocaleString()} km`} />}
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
                <Block title="Reason for cancelling">
                  <Text style={s.note}>{b.cancel_reason}</Text>
                </Block>
              )}

              <Block title="Schedule">
                <InfoRow label="Appointment" value={`${labelFromKey(b.service_date)}, ${b.time_slot}`} />
                <InfoRow label="Booked on" value={fmtDateTime(b.created_at)} />
                <InfoRow label={completed ? 'Completed on' : b.status === 'No-show' ? 'Marked as no-show' : 'Cancelled on'} value={fmtDateTime(b.updated_at)} />
              </Block>

              <Block title="Price">
                <InfoRow label="Estimated" value={peso(b.price)} />
                <InfoRow label="Final" value={completed ? peso(finalPrice) : 'Not charged'} strong={completed} />
              </Block>

              {!!b.mechanic_notes && (
                <Block title="Mechanic's notes">
                  <Text style={s.note}>{b.mechanic_notes}</Text>
                </Block>
              )}

              {!!b.notes && (
                <Block title={isWorker ? "Customer's notes" : 'Your notes'}>
                  <Text style={s.note}>{b.notes}</Text>
                </Block>
              )}

              {activity.length > 0 && (
                <Block title="Activity">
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
      </SafeAreaView>
    </Modal>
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
  totalLabel: { ...type.subhead },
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
});
