import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fmtDateTime, labelFromKey, peso } from '../../lib/format';
import type { AppCtx } from '../../lib/types';
import { serviceReminder } from '../../ui/BikeCard';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { ServiceGauge } from '../../ui/ServiceGauge';
import { Section } from '../../ui/Section';
import { StatusBadge } from '../../ui/StatusBadge';
import { colors, radius, spacing, type } from '../../ui/theme';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

// Customer tab: Home (dashboard)
export function HomeScreen({ ctx }: { ctx: AppCtx }) {
  const { profile, bikes, activeBookings, notices, services, go } = ctx;
  const [bikeIdx, setBikeIdx] = useState(0);

  const bike = bikes.length > 0 ? bikes[bikeIdx % bikes.length] : null;
  const latestActive = activeBookings[0];
  const quick = services.filter((s) => s.active);
  const firstName = profile.full_name.trim().split(/\s+/)[0];
  const reminder = bike ? serviceReminder(bike) : null;

  return (
    <View>
      <ScreenHeader eyebrow={`${greeting()}, ${firstName}`} title="Your garage" />

      {bike ? (
        <View style={s.bikeCard}>
          <View style={s.bikeHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.model} numberOfLines={1}>
                {bike.model}
              </Text>
              <Text style={s.plate}>{bike.plate}</Text>
            </View>
            {bikes.length > 1 && (
              <Pressable onPress={() => setBikeIdx((i) => (i + 1) % bikes.length)} hitSlop={8} accessibilityRole="button" style={s.switch}>
                <Text style={s.switchText}>
                  {(bikeIdx % bikes.length) + 1} of {bikes.length}
                </Text>
                <Ionicons name="swap-horizontal" size={14} color={colors.onPrimary} />
              </Pressable>
            )}
          </View>

          <ServiceGauge bike={bike} />

          <View style={s.readings}>
            <View style={s.reading}>
              <Text style={s.readingLabel}>Odometer</Text>
              <Text style={s.readingValue}>{bike.odometer.toLocaleString()} km</Text>
            </View>
            <View style={s.readingDivider} />
            <View style={s.reading}>
              <Text style={s.readingLabel}>Service at</Text>
              <Text style={s.readingValue}>{bike.next_service_km.toLocaleString()} km</Text>
            </View>
          </View>

          {reminder && (
            <View style={s.reminder}>
              <Ionicons name="time-outline" size={16} color={colors.onPrimaryWarn} />
              <Text style={s.reminderText}>{reminder}</Text>
            </View>
          )}

          <Button title="Book a repair" icon="calendar-outline" variant="accent" size="md" block onPress={() => go('book')} style={{ marginTop: spacing.mdl }} />
        </View>
      ) : (
        <EmptyState
          icon="bicycle-outline"
          title="Add your motorcycle"
          text="Register your motorcycle so the shop knows what to service."
          actionLabel="Add motorcycle"
          onAction={() => go('garage')}
        />
      )}

      <Section title="Current repair" actionLabel={latestActive ? 'Details' : undefined} onAction={() => go('track')}>
        {latestActive ? (
          <Pressable onPress={() => go('track')} accessibilityRole="button" accessibilityHint="Opens repair status" style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <Card style={{ marginBottom: 0 }}>
              <View style={s.repairHead}>
                <Text style={s.repairTitle}>{latestActive.service_title}</Text>
                <StatusBadge status={latestActive.status} />
              </View>
              <Text style={s.repairSub}>
                {latestActive.motorcycles?.model} · {labelFromKey(latestActive.service_date)}, {latestActive.time_slot}
              </Text>
            </Card>
          </Pressable>
        ) : (
          <Text style={s.muted}>No repair in progress. When you book a service, you can follow it here.</Text>
        )}
      </Section>

      {quick.length > 0 && bikes.length > 0 && (
        <Section title="Quick book">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.quickRow} style={s.quickScroll}>
            {quick.map((q) => (
              <Pressable
                key={q.id}
                onPress={() => go('book', { serviceId: q.id })}
                accessibilityRole="button"
                accessibilityLabel={`Book ${q.title}`}
                style={({ pressed }) => [s.quick, pressed && { backgroundColor: colors.pressed }]}
              >
                <Text style={s.quickTitle} numberOfLines={2}>
                  {q.title}
                </Text>
                <Text style={s.quickPrice}>{peso(q.price)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      )}

      <Section title="Recent updates">
        {notices.length === 0 ? (
          <Text style={s.muted}>No updates yet.</Text>
        ) : (
          <ListGroup>
            {notices.slice(0, 3).map((n) => (
              <ListRow key={n.id} icon="notifications-outline" title={n.subject} meta={fmtDateTime(n.created_at)} />
            ))}
          </ListGroup>
        )}
      </Section>
    </View>
  );
}

const s = StyleSheet.create({
  // dark hero card
  bikeCard: { backgroundColor: colors.primary, borderRadius: radius.xl, borderCurve: 'continuous', padding: spacing.md + 2, marginBottom: spacing.lg },
  bikeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  model: { ...type.title, color: colors.onPrimary },
  plate: { ...type.caption, color: colors.onPrimaryMuted, fontWeight: '600', letterSpacing: 0.5, marginTop: 2 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 1, borderRadius: radius.full, backgroundColor: colors.onPrimaryFill },
  switchText: { ...type.caption, color: colors.onPrimary, fontWeight: '600' },
  readings: { flexDirection: 'row', marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.onPrimaryLine },
  reading: { flex: 1, alignItems: 'center' },
  readingDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.onPrimaryLine },
  readingLabel: { ...type.caption, color: colors.onPrimaryMuted },
  readingValue: { ...type.headline, fontWeight: '700', color: colors.onPrimary, marginTop: 2 },
  reminder: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md, padding: spacing.smd, borderRadius: radius.md, backgroundColor: colors.onPrimaryFill },
  reminderText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.onPrimaryWarn },
  repairHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  repairTitle: { ...type.bodyStrong, flex: 1 },
  repairSub: { ...type.subhead, fontSize: 13, marginTop: spacing.xs },
  muted: { ...type.subhead },
  quickScroll: { marginHorizontal: -spacing.mdl },
  quickRow: { paddingHorizontal: spacing.mdl, gap: spacing.sm },
  quick: { width: 140, minHeight: 84, justifyContent: 'space-between', padding: spacing.smd, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  quickTitle: { ...type.label },
  quickPrice: { ...type.label, fontWeight: '700', marginTop: spacing.sm },
});
