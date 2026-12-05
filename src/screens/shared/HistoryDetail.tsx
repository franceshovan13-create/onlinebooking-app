import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fmtDateTime, labelFromKey, peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Notice } from '../../lib/types';
import { IconButton } from '../../ui/IconButton';
import { colors, radius, spacing, statusColors, type } from '../../ui/theme';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={[s.rowValue, strong && { fontWeight: '900' }]}>{value}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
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
            <Text style={s.topTitle} accessibilityRole="header">Service details</Text>
            <View style={{ width: 46 }} />
          </View>

          {b && (
            <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
              {/* hero */}
              <View style={s.hero}>
                <View style={s.heroTop}>
                  <Text style={s.heroTicket}>{b.ticket}</Text>
                  <View style={s.heroStatus}>
                    <View style={[s.statusDot, { backgroundColor: statusColors[b.status] }]} />
                    <Text style={s.heroStatusText}>{b.status}</Text>
                  </View>
                </View>
                <Text style={s.heroTitle}>{b.service_title}</Text>
                <Text style={s.heroSub}>{labelFromKey(b.service_date)} · {b.time_slot}</Text>
                {completed && (
                  <View style={s.heroTotalBox}>
                    <Text style={s.heroTotalLabel}>Total</Text>
                    <Text style={s.heroTotal}>{peso(finalPrice)}</Text>
                  </View>
                )}
              </View>

              <Section title="Motorcycle">
                <Row label="Model" value={b.motorcycles?.model ?? '-'} />
                <Row label="Plate number" value={b.motorcycles?.plate ?? '-'} />
                {completed && b.final_odometer !== null && <Row label="Odometer at service" value={`${b.final_odometer.toLocaleString()} km`} />}
              </Section>

              {isWorker && (
                <Section title="Customer">
                  <Row label="Name" value={b.profiles?.full_name ?? '-'} />
                  <Row label="Email" value={b.profiles?.email ?? '-'} />
                </Section>
              )}

              {isWorker && b.mechanic && (
                <Section title="Mechanic">
                  <Row label="Assigned to" value={b.mechanic.full_name} />
                </Section>
              )}

              {!completed && !!b.cancel_reason && (
                <Section title="Reason for cancelling">
                  <Text style={s.noteText}>{b.cancel_reason}</Text>
                </Section>
              )}

              <Section title="Schedule">
                <Row label="Appointment date" value={labelFromKey(b.service_date)} />
                <Row label="Appointment time" value={b.time_slot} />
                <Row label="Booked on" value={fmtDateTime(b.created_at)} />
                <Row label={completed ? 'Completed on' : 'Cancelled on'} value={fmtDateTime(b.updated_at)} />
              </Section>

              <Section title="Price">
                <Row label="Estimated price" value={peso(b.price)} />
                {completed ? <Row label="Final price" value={peso(finalPrice)} strong /> : <Row label="Final price" value="Not charged" />}
              </Section>

              {!!b.mechanic_notes && (
                <Section title="Mechanic's notes">
                  <Text style={s.noteText}>{b.mechanic_notes}</Text>
                </Section>
              )}

              {!!b.notes && (
                <Section title={isWorker ? "Customer's notes" : 'Your notes'}>
                  <Text style={s.noteText}>{b.notes}</Text>
                </Section>
              )}

              {activity.length > 0 && (
                <Section title="Activity">
                  {activity.map((n, i) => (
                    <View key={n.id} style={s.activityRow}>
                      <View style={s.activityLeft}>
                        <View style={s.activityDot} />
                        {i < activity.length - 1 && <View style={s.activityLine} />}
                      </View>
                      <View style={{ flex: 1, paddingBottom: 14 }}>
                        <Text style={s.activityText}>{n.subject}</Text>
                        <Text style={s.activityTime}>{fmtDateTime(n.created_at)}</Text>
                      </View>
                    </View>
                  ))}
                </Section>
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
  frame: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.mdl, paddingTop: spacing.smd, paddingBottom: spacing.sm },
  topTitle: type.headline,
  body: { paddingHorizontal: spacing.mdl, paddingTop: spacing.sm, paddingBottom: spacing.xl + 8 },
  hero: { backgroundColor: colors.primary, borderRadius: radius.xl, borderCurve: 'continuous', padding: spacing.mdl + 2, marginBottom: spacing.md },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroTicket: { ...type.caption, color: colors.onPrimaryMuted, fontWeight: '800', letterSpacing: 1.5 },
  heroStatus: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.onPrimaryFill, borderRadius: radius.full, paddingHorizontal: spacing.smd - 2, paddingVertical: spacing.xs + 1 },
  statusDot: { width: 8, height: 8, borderRadius: radius.full, marginRight: spacing.xs + 2 },
  heroStatusText: { ...type.overline, color: colors.onPrimary, letterSpacing: 0 },
  heroTitle: { ...type.display, color: colors.onPrimary, fontSize: 24, marginTop: spacing.md - 2 },
  heroSub: { ...type.subhead, color: colors.onPrimaryMuted, fontWeight: '600', marginTop: spacing.xs + 2 },
  heroTotalBox: { marginTop: spacing.mdl, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.onPrimaryLine, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  heroTotalLabel: { ...type.label, color: colors.onPrimaryMuted },
  heroTotal: { ...type.hero, color: colors.onPrimary, fontSize: 30, lineHeight: 36 },
  section: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, padding: spacing.md + 2, marginBottom: spacing.md - 2 },
  sectionTitle: { ...type.caption, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginBottom: spacing.xs + 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.smd - 2, borderBottomWidth: 1, borderBottomColor: colors.soft },
  rowLabel: { ...type.subhead, fontWeight: '600', marginRight: spacing.md },
  rowValue: { ...type.bodyStrong, flex: 1, textAlign: 'right' },
  noteText: { ...type.body, fontWeight: '400', lineHeight: 21, marginTop: spacing.xs },
  activityRow: { flexDirection: 'row', marginTop: spacing.sm },
  activityLeft: { width: 22, alignItems: 'center' },
  activityDot: { width: 10, height: 10, borderRadius: radius.full, backgroundColor: colors.primary, marginTop: spacing.xs },
  activityLine: { flex: 1, width: 2, backgroundColor: colors.line, marginTop: spacing.xs },
  activityText: { ...type.label, fontWeight: '600' },
  activityTime: { ...type.caption, fontSize: 11, marginTop: 2 },
});
