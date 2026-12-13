import { useState } from 'react';
import type { ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import { digitsOnly, fmtDateTime, labelFromKey, peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Motorcycle } from '../../lib/types';
import { isPaid } from '../../lib/receipt';
import { loyaltyProgress } from '../../lib/discount';
import { Banner } from '../../ui/Banner';
import { serviceReminder } from '../../ui/BikeCard';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { fadeScreen, PressableScale, riseIn } from '../../ui/motion';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { ServiceGauge } from '../../ui/ServiceGauge';
import { Section } from '../../ui/Section';
import { StatusBadge } from '../../ui/StatusBadge';
import { colors, isDark, radius, spacing, type } from '../../ui/theme';
import { t } from '../../lib/i18n';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? t('Good morning') : h < 18 ? t('Good afternoon') : t('Good evening');
};

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Icon for a Quick book card, picked from words in the service name.
const serviceIcon = (title: string): McIcon => {
  const t = title.toLowerCase();
  if (/tire|tyre|vulcaniz|wheel/.test(t)) return 'tire';
  if (/battery|charging|electric/.test(t)) return 'car-battery';
  if (/fuel|inject|throttle|\bfi\b/.test(t)) return 'fuel';
  if (/cvt|belt|clutch|transmission/.test(t)) return 'cog-outline';
  if (/oil|lube|grease/.test(t)) return 'oil';
  if (/chain|sprocket/.test(t)) return 'link-variant';
  if (/brake/.test(t)) return 'car-brake-alert';
  if (/spark|tune/.test(t)) return 'wrench';
  return 'wrench-outline';
};

// Card titles drop bracketed asides ("FI (Fuel Injector) & ..." -> "FI & ...").
const shortTitle = (title: string) => title.replace(/\s*\([^)]*\)/g, '').trim();

// Customer tab: Home (dashboard)
export function HomeScreen({ ctx }: { ctx: AppCtx }) {
  const { profile, bikes, activeBookings, completedBookings, notices, services, go } = ctx;
  // Finished repairs waiting to be paid (newest first).
  const unpaid = completedBookings.filter((b) => !isPaid(b));
  const loyalty = loyaltyProgress(profile.id, ctx.bookings, ctx.settings);
  const [bikeIdx, setBikeIdx] = useState(0);
  const [editingOdo, setEditingOdo] = useState(false);

  const bike = bikes.length > 0 ? bikes[bikeIdx % bikes.length] : null;
  const latestActive = activeBookings[0];
  const quick = services.filter((s) => s.active);
  const firstName = profile.full_name.trim().split(/\s+/)[0];
  const reminder = bike ? serviceReminder(bike) : null;

  return (
    <View>
      <ScreenHeader eyebrow={`${greeting()}, ${firstName}`} title={t('Your garage')} />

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
              <Pressable
                onPress={() => {
                  setEditingOdo(false);
                  setBikeIdx((i) => (i + 1) % bikes.length);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('Switch motorcycle, showing {n} of {total}', { n: (bikeIdx % bikes.length) + 1, total: bikes.length })}
                style={({ pressed }) => [s.switch, pressed && { opacity: 0.7 }]}
              >
                <MaterialCommunityIcons name="motorbike" size={14} color={colors.onPrimary} />
                <Text style={s.switchText}>
                  {t('{n} of {total}', { n: (bikeIdx % bikes.length) + 1, total: bikes.length })}
                </Text>
                <Ionicons name="swap-horizontal" size={14} color={colors.onPrimary} />
              </Pressable>
            )}
          </View>

          <ServiceGauge bike={bike} />

          {editingOdo ? (
            /* mounted only while open, so the input starts from the current reading */
            <Animated.View entering={riseIn}>
              <OdometerEditor bike={bike} ctx={ctx} onDone={() => setEditingOdo(false)} />
            </Animated.View>
          ) : (
          <Animated.View entering={fadeScreen} style={s.readings}>
            <Pressable
              onPress={() => setEditingOdo(true)}
              accessibilityRole="button"
              accessibilityLabel={t('Odometer {km} km. Update odometer', { km: bike.odometer.toLocaleString() })}
              style={({ pressed }) => [s.reading, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.readingLabel}>{t('Odometer')}</Text>
              <View style={s.odoRow}>
                <Text style={s.readingValue}>{bike.odometer.toLocaleString()} km</Text>
                <View style={s.editBadge}>
                  <Ionicons name="pencil" size={11} color={colors.onAccent} />
                </View>
              </View>
            </Pressable>
            <View style={s.readingDivider} />
            <View style={s.reading}>
              <Text style={s.readingLabel}>{t('Service at')}</Text>
              <Text style={s.readingValue}>{bike.next_service_km.toLocaleString()} km</Text>
            </View>
          </Animated.View>
          )}

          {reminder && (
            <View style={s.reminder}>
              <Ionicons name="time-outline" size={16} color={colors.onPrimaryWarn} />
              <Text style={s.reminderText}>{reminder}</Text>
            </View>
          )}

          <Button title={t('Book a repair')} icon="calendar-outline" variant="accent" size="md" block onPress={() => go('book')} style={{ marginTop: spacing.mdl }} />
        </View>
      ) : (
        <EmptyState
          icon="bicycle-outline"
          title={t('Add your motorcycle')}
          text={t('Register your motorcycle so the shop knows what to service.')}
          actionLabel={t('Add motorcycle')}
          onAction={() => go('garage')}
        />
      )}

      {unpaid.length > 0 && (
        <Pressable onPress={() => go('history', { bookingId: unpaid[0].id })} accessibilityRole="button" accessibilityHint={t('Opens the receipt, where you can pay online')}>
          {({ pressed }) => (
            <Banner
              type="warning"
              title={t('Payment due')}
              text={t('{ticket}: {amount}. Tap to pay online with GCash, Maya or a card, or pay at the shop.', {
                ticket: unpaid[0].ticket,
                amount: peso(Number(unpaid[0].final_price ?? unpaid[0].price)),
              })}
              style={[{ marginTop: spacing.lg }, pressed && { opacity: 0.8 }]}
            />
          )}
        </Pressable>
      )}

      <Section title={t('Current repair')}>
        {latestActive ? (
          <Pressable onPress={() => go('track')} accessibilityRole="button" accessibilityHint={t('Opens repair status')}>
            {({ pressed }) => (
              <Card style={[s.repairCard, pressed && { backgroundColor: colors.pressed }]}>
                <View style={{ flex: 1 }}>
                  <View style={s.repairHead}>
                    <Text style={s.repairTitle}>{latestActive.service_title}</Text>
                    <StatusBadge status={latestActive.status} />
                  </View>
                  <Text style={s.repairSub}>
                    {latestActive.motorcycles?.model} · {labelFromKey(latestActive.service_date)}, {latestActive.time_slot}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.hint} />
              </Card>
            )}
          </Pressable>
        ) : (
          <Text style={s.muted}>{t('No repair in progress. When you book a service, you can follow it here.')}</Text>
        )}
      </Section>

      {quick.length > 0 && bikes.length > 0 && (
        <Section title={t('Quick book')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.quickRow} style={s.quickScroll}>
            {quick.map((q) => (
              <PressableScale
                key={q.id}
                onPress={() => go('book', { serviceId: q.id })}
                accessibilityRole="button"
                accessibilityLabel={t('Book {service}', { service: q.title })}
                style={({ pressed }) => [s.quick, pressed && { backgroundColor: colors.pressed }]}
              >
                <View style={s.quickIcon}>
                  <MaterialCommunityIcons name={serviceIcon(q.title)} size={18} color={colors.accentInk} />
                </View>
                <Text style={s.quickTitle} numberOfLines={2}>
                  {shortTitle(q.title)}
                </Text>
                <Text style={s.quickPrice}>{peso(q.price)}</Text>
              </PressableScale>
            ))}
          </ScrollView>
        </Section>
      )}

      {loyalty && (
        <Section title={t('Loyalty card')}>
          <Card>
            <View style={s.stamps} accessible accessibilityLabel={t('{n} of {total} visits stamped', { n: loyalty.stamps, total: loyalty.every - 1 })}>
              {Array.from({ length: loyalty.every }, (_, i) => {
                const reward = i === loyalty.every - 1;
                const filled = i < loyalty.stamps;
                return (
                  <View key={i} style={[s.stamp, filled && s.stampOn, reward && s.stampReward]}>
                    <Ionicons name={reward ? 'gift-outline' : filled ? 'checkmark' : 'ellipse-outline'} size={reward ? 16 : 14} color={filled ? colors.onAccent : reward ? colors.accentInk : colors.muted} />
                  </View>
                );
              })}
            </View>
            <Text style={s.loyaltyText}>
              {loyalty.nextIsReward
                ? t('Your next completed visit gets {n}% off. Thank you for coming back!', { n: loyalty.percent })
                : loyalty.left === 1
                  ? t('1 more visit, then your next one gets {n}% off.', { n: loyalty.percent })
                  : t('{left} more visits, then your next one gets {n}% off.', { left: loyalty.left, n: loyalty.percent })}
            </Text>
          </Card>
        </Section>
      )}

      <Section title={t('Recent updates')} actionLabel={notices.length > 0 ? t('See all') : undefined} onAction={ctx.openNotices}>
        {notices.length === 0 ? (
          <Text style={s.muted}>{t('No updates yet.')}</Text>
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

// Inline odometer input on the dark card. Riders can only raise the reading;
// the shop still sets the next service mark after each job.
function OdometerEditor({ bike, ctx, onDone }: { bike: Motorcycle; ctx: AppCtx; onDone: () => void }) {
  const [value, setValue] = useState(String(bike.odometer));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const km = parseInt(value, 10);
    if (!value || Number.isNaN(km)) return setError(t('Enter the reading on your odometer.'));
    if (km < bike.odometer) return setError(t("The reading can't go below {km} km.", { km: bike.odometer.toLocaleString() }));
    if (km === bike.odometer) return onDone();
    setSaving(true);
    const { error: err } = await supabase.from('motorcycles').update({ odometer: km }).eq('id', bike.id);
    setSaving(false);
    if (err) return setError(err.message);
    onDone();
    ctx.say('ok', t('Odometer updated.'));
    await ctx.sync();
  };

  return (
    <View style={s.odoEdit}>
      <Text style={s.readingLabel}>{t('Current odometer (km)')}</Text>
      <View style={s.odoEditRow}>
        <TextInput
          keyboardAppearance={isDark ? 'dark' : 'light'}
          value={value}
          onChangeText={(t) => {
            setError('');
            setValue(digitsOnly(t).slice(0, 7));
          }}
          keyboardType="number-pad"
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={save}
          accessibilityLabel={t('Current odometer in kilometres')}
          style={s.odoInput}
        />
        <Button title={t('Save')} variant="accent" size="sm" loading={saving} onPress={save} />
        <Pressable onPress={onDone} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Cancel')}>
          {({ pressed }) => <Text style={[s.odoCancel, pressed && { opacity: 0.6 }]}>{t('Cancel')}</Text>}
        </Pressable>
      </View>
      {!!error && <Text style={s.odoError}>{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  // dark hero card
  bikeCard: { backgroundColor: colors.dark, borderRadius: radius.xl, borderCurve: 'continuous', padding: spacing.md + 2, marginBottom: spacing.lg },
  bikeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  model: { ...type.title, color: colors.onPrimary },
  plate: { ...type.caption, color: colors.onPrimaryMuted, fontWeight: '600', letterSpacing: 0.5, marginTop: 2 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 1, borderRadius: radius.full, backgroundColor: colors.onPrimaryFill },
  switchText: { ...type.caption, color: colors.onPrimary, fontWeight: '600' },
  readings: { flexDirection: 'row', marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.onPrimaryLine },
  reading: { flex: 1, alignItems: 'center' },
  readingDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.onPrimaryLine },
  readingLabel: { ...type.caption, color: colors.onPrimaryMuted },
  readingValue: { ...type.headline, fontWeight: '700', color: colors.onPrimary },
  odoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, marginTop: 2 },
  editBadge: { width: 20, height: 20, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  odoEdit: { marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.onPrimaryLine },
  odoEditRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs + 2 },
  odoInput: { flex: 1, minWidth: 0, height: 40, paddingHorizontal: spacing.smd, borderRadius: radius.md, backgroundColor: colors.card, ...type.bodyStrong, fontVariant: ['tabular-nums'] },
  odoCancel: { ...type.label, color: colors.onPrimaryMuted },
  odoError: { ...type.caption, color: colors.onPrimaryWarn, marginTop: spacing.xs + 2 },
  reminder: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md, padding: spacing.smd, borderRadius: radius.md, backgroundColor: colors.onPrimaryFill },
  reminderText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.onPrimaryWarn },
  repairCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, marginBottom: 0 },
  repairHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  repairTitle: { ...type.bodyStrong, flex: 1 },
  repairSub: { ...type.subhead, fontSize: 13, marginTop: spacing.xs },
  muted: { ...type.subhead },
  quickScroll: { marginHorizontal: -spacing.mdl },
  quickRow: { paddingHorizontal: spacing.mdl, gap: spacing.sm },
  quick: { width: 148, height: 132, padding: spacing.smd, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  quickIcon: { width: 34, height: 34, borderRadius: radius.full, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  quickTitle: { ...type.label, lineHeight: 18, height: 36 },
  quickPrice: { ...type.label, fontWeight: '700', marginTop: 'auto' },
  stamps: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stamp: { width: 30, height: 30, borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  stampOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  stampReward: { borderColor: colors.accentInk, borderStyle: 'dashed' },
  loyaltyText: { ...type.subhead, marginTop: spacing.smd },
});
