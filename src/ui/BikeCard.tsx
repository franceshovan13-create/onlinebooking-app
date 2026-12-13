import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SERVICE_INTERVAL_KM } from '../lib/constants';
import { BIKE_BUCKET, usePhotoUrls } from '../lib/photos';
import type { Motorcycle } from '../lib/types';
import { Banner } from './Banner';
import { Card } from './Card';
import { colors, radius, spacing, type } from './theme';
import { t } from '../lib/i18n';

// Service reminder text for a motorcycle, or null when the next service is far off.
export const serviceReminder = (bike: Motorcycle) => {
  const kmLeft = bike.next_service_km - bike.odometer;
  if (kmLeft > 500) return null;
  return kmLeft > 0 ? t('Service due in {km} km. Book ahead to get your preferred time.', { km: kmLeft.toLocaleString() }) : t('Service overdue. Please book a service soon.');
};

// A motorcycle's photo: a stored one (path), a just-picked one (localUri,
// shown before it is uploaded) or, with neither, a quiet motorbike icon.
export function BikePhoto({ path, localUri, style }: { path?: string; localUri?: string; style?: StyleProp<ViewStyle> }) {
  const urls = usePhotoUrls(path && !localUri ? [path] : [], BIKE_BUCKET);
  const uri = localUri || (path ? urls[path] : '');
  return (
    <View style={[s.photo, style]}>
      {uri ? (
        <Image source={localUri ? { uri } : { uri, cacheKey: path }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
      ) : (
        <MaterialCommunityIcons name="motorbike" size={40} color={colors.accentLine} />
      )}
    </View>
  );
}

// Motorcycle summary: photo (or icon), model, plate, the two readings and
// service progress. Pass children to add actions at the bottom of the card,
// and onPress to make the whole card open something (e.g. the editor).
export function BikeCard({ bike, children, onPress, pressLabel }: { bike: Motorcycle; children?: ReactNode; onPress?: () => void; pressLabel?: string }) {
  const reminder = serviceReminder(bike);
  const card = (
    <Card style={{ marginBottom: spacing.md }}>
      {!!bike.photo_path && <BikePhoto path={bike.photo_path} style={s.cover} />}
      <View style={s.head}>
        {!bike.photo_path && (
          <View style={s.iconTile}>
            <MaterialCommunityIcons name="motorbike" size={26} color={colors.ink} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.model} numberOfLines={1}>
            {bike.model}
          </Text>
          <View style={s.plate}>
            <Text style={s.plateText}>{bike.plate}</Text>
          </View>
        </View>
        {onPress && <MaterialCommunityIcons name="chevron-right" size={22} color={colors.hint} />}
      </View>
      <BikeStats bike={bike} />
      <ServiceBar bike={bike} />
      {reminder && <Banner type="warning" text={reminder} style={{ marginTop: spacing.smd }} />}
      {children}
    </Card>
  );
  if (!onPress) return card;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={pressLabel ?? t('Edit {bike}', { bike: `${bike.model} (${bike.plate})` })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
      {card}
    </Pressable>
  );
}

// Odometer and next service side by side.
export function BikeStats({ bike }: { bike: Motorcycle }) {
  const due = bike.next_service_km - bike.odometer <= 500;
  return (
    <View style={s.stats}>
      <View style={s.stat}>
        <Text style={s.statLabel}>{t('Odometer')}</Text>
        <Text style={s.statValue}>{bike.odometer.toLocaleString()} km</Text>
      </View>
      <View style={s.statDivider} />
      <View style={s.stat}>
        <Text style={s.statLabel}>{t('Next service')}</Text>
        <Text style={[s.statValue, due && { color: colors.danger }]}>{bike.next_service_km.toLocaleString()} km</Text>
      </View>
    </View>
  );
}

// Share of the service interval already ridden (empty = just serviced, full = due).
function ServiceBar({ bike }: { bike: Motorcycle }) {
  const kmLeft = bike.next_service_km - bike.odometer;
  const ridden = Math.min(1, Math.max(0, 1 - kmLeft / SERVICE_INTERVAL_KM));
  return (
    <View style={s.bar} accessible accessibilityLabel={`${Math.round(ridden * 100)} percent of the service interval ridden`}>
      <View style={[s.barFill, { width: `${ridden * 100}%` }, kmLeft <= 500 && { backgroundColor: colors.danger }]} />
    </View>
  );
}

const s = StyleSheet.create({
  photo: { backgroundColor: colors.accentSoft, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cover: { width: '100%', aspectRatio: 16 / 9, marginBottom: spacing.smd },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd },
  iconTile: { width: 52, height: 52, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, alignItems: 'center', justifyContent: 'center' },
  model: { ...type.headline },
  plate: { alignSelf: 'flex-start', marginTop: spacing.xs, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  plateText: { ...type.caption, color: colors.ink, fontWeight: '600', letterSpacing: 0.5 },
  stats: { flexDirection: 'row', marginTop: spacing.smd, paddingTop: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  stat: { flex: 1 },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginHorizontal: spacing.md },
  statLabel: { ...type.caption },
  statValue: { ...type.bodyStrong, marginTop: 2 },
  bar: { height: 4, borderRadius: radius.full, backgroundColor: colors.soft, marginTop: spacing.smd, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.accent },
});
