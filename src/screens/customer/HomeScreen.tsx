import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtDateTime, labelFromKey } from '../../lib/format';
import type { AppCtx } from '../../lib/types';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { StatusBadge } from '../../ui/StatusBadge';
import { styles } from '../../ui/styles';
import { colors, radius, shadows, spacing, type } from '../../ui/theme';

// "Brake inspection & fluids" -> "Brake inspection"
const shortTitle = (t: string) => (t.length > 18 ? t.split(/\s+/).slice(0, 2).join(' ') : t);

// Customer tab: Home (dashboard)
export function HomeScreen({ ctx }: { ctx: AppCtx }) {
  const { profile, bikes, activeBookings, notices, services, go } = ctx;
  const [bikeIdx, setBikeIdx] = useState(0);

  const bike = bikes.length > 0 ? bikes[bikeIdx % bikes.length] : null;
  const latestActive = activeBookings[0];
  const quick = services.filter((s) => s.active);
  const firstName = profile.full_name.trim().split(/\s+/)[0];
  const kmLeft = bike ? bike.next_service_km - bike.odometer : 0;

  return (
    <View>
      <Text style={s.hello}>Hello, {firstName}</Text>
      <Text style={s.title}>Your Motorcycles</Text>

      {bike ? (
        <View style={s.hero}>
          <View style={s.heroTop}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={s.model} numberOfLines={1}>{bike.model}</Text>
              <Text style={s.plate}>{bike.plate}</Text>
            </View>
            <Button
              title={bikes.length > 1 ? 'Change bike' : 'My garage'}
              onPress={() => (bikes.length > 1 ? setBikeIdx((i) => (i + 1) % bikes.length) : go('garage'))}
            />
          </View>

          <Image source={require('../../../assets/images/pcx.jpg')} style={s.photo} resizeMode="contain" />

          {bikes.length > 1 && (
            <View style={s.dots}>
              {bikes.map((b, i) => (
                <View key={b.id} style={[s.dot, i === bikeIdx % bikes.length && s.dotOn]} />
              ))}
            </View>
          )}

          <View style={s.metrics}>
            <View style={s.metric}>
              <Text style={s.metricLabel}>Odometer</Text>
              <Text style={s.metricValue}>{bike.odometer.toLocaleString()} km</Text>
            </View>
            <View style={s.metric}>
              <Text style={s.metricLabel}>Next service</Text>
              <Text style={[s.metricValue, kmLeft <= 500 && { color: colors.danger }]}>{bike.next_service_km.toLocaleString()} km</Text>
            </View>
          </View>

          {quick.length > 0 && (
            <>
              <Text style={s.chipsLabel}>Quick book</Text>
              <View style={s.chips}>
                {quick.map((q) => (
                  <Chip key={q.id} label={shortTitle(q.title)} onPress={() => go('book', { serviceId: q.id })} />
                ))}
              </View>
            </>
          )}

          <Button title="Book a repair" icon="calendar-outline" size="lg" block onPress={() => go('book')} style={s.bookBtn} />

          <Text style={[s.caption, kmLeft <= 500 && { color: colors.warning }]}>
            {kmLeft > 500
              ? `Next service in ${kmLeft.toLocaleString()} km`
              : kmLeft > 0
              ? `Service due in ${kmLeft.toLocaleString()} km. Book ahead to get your preferred time.`
              : 'Service overdue. Please book a service soon.'}
          </Text>
        </View>
      ) : (
        <View style={s.hero}>
          <Image source={require('../../../assets/images/pcx.jpg')} style={[s.photo, { opacity: 0.35 }]} resizeMode="contain" />
          <Text style={s.model}>No motorcycle yet</Text>
          <Text style={[s.plate, { marginBottom: spacing.md }]}>Add your motorcycle so the shop knows what to service.</Text>
          <Button title="Add motorcycle" icon="add" size="lg" block onPress={() => go('garage')} style={s.bookBtn} />
        </View>
      )}

      <Text style={styles.sectionTitle}>Current repair</Text>
      {latestActive ? (
        <Pressable
          style={({ pressed }) => [styles.statusSneakCard, pressed && { opacity: 0.7 }]}
          onPress={() => go('track')}
          accessibilityRole="button"
          accessibilityHint="Opens repair status"
        >
          <View style={styles.rowBetween}>
            <Text style={styles.sneakCardTitle}>{latestActive.service_title}</Text>
            <StatusBadge status={latestActive.status} />
          </View>
          <Text style={styles.sneakCardSub}>
            {latestActive.motorcycles?.model} · {labelFromKey(latestActive.service_date)}, {latestActive.time_slot}
          </Text>
          <Text style={styles.viewLinkText}>See progress</Text>
        </Pressable>
      ) : (
        <EmptyState
          title="No repair in progress"
          text="When you book a service, you can follow its progress here."
          actionLabel={bikes.length === 0 ? undefined : 'Book a repair'}
          onAction={() => go('book')}
        />
      )}

      <Text style={styles.sectionTitle}>Recent updates</Text>
      {notices.length === 0 ? (
        <Text style={styles.helperText}>No updates yet.</Text>
      ) : (
        notices.slice(0, 3).map((n) => (
          <View key={n.id} style={styles.logRow}>
            <Text style={styles.logSubject}>{n.subject}</Text>
            <Text style={styles.logMeta}>{fmtDateTime(n.created_at)}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const s = StyleSheet.create({
  hello: { ...type.body, fontWeight: '600', color: colors.sub },
  title: { ...type.hero, marginTop: 2, marginBottom: spacing.md + 2 },
  hero: { backgroundColor: colors.card, borderRadius: radius.xl, borderCurve: 'continuous', padding: spacing.mdl, marginBottom: spacing.lg + 2, boxShadow: shadows.soft },
  heroTop: { flexDirection: 'row', alignItems: 'center' },
  model: { ...type.title, fontSize: 20, fontWeight: '900' },
  plate: { ...type.caption, fontWeight: '700', marginTop: 3 },
  photo: { width: '100%', height: 200, marginVertical: spacing.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', marginBottom: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: colors.muted, marginHorizontal: 3 },
  dotOn: { width: 18, backgroundColor: colors.primary },
  metrics: { flexDirection: 'row', marginTop: spacing.xs + 2 },
  metric: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: spacing.smd, marginRight: spacing.sm },
  metricLabel: { ...type.overline, color: colors.sub, fontWeight: '700', letterSpacing: 0 },
  metricValue: { ...type.headline, marginTop: spacing.xs },
  chipsLabel: { ...type.caption, fontWeight: '800', color: colors.sub, marginTop: spacing.md + 2, marginBottom: spacing.smd - 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bookBtn: { marginTop: spacing.smd },
  caption: { ...type.caption, fontSize: 11, textAlign: 'center', marginTop: spacing.smd },
});
