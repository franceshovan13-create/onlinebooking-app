import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Motorcycle } from '../lib/types';
import { Banner } from './Banner';
import { Card } from './Card';
import { colors, radius, spacing, type } from './theme';

// Service reminder text for a motorcycle, or null when the next service is far off.
export const serviceReminder = (bike: Motorcycle) => {
  const kmLeft = bike.next_service_km - bike.odometer;
  if (kmLeft > 500) return null;
  return kmLeft > 0 ? `Service due in ${kmLeft.toLocaleString()} km. Book ahead to get your preferred time.` : 'Service overdue. Please book a service soon.';
};

// Motorcycle summary: photo, model, plate and the two readings.
// Pass children to add actions at the bottom of the card.
export function BikeCard({ bike, children }: { bike: Motorcycle; children?: ReactNode }) {
  const reminder = serviceReminder(bike);
  return (
    <Card style={{ marginBottom: spacing.md }}>
      <View style={s.photoWrap}>
        <Image source={require('../../assets/images/pcx.jpg')} style={s.photo} resizeMode="contain" />
      </View>
      <View style={s.head}>
        <Text style={s.model} numberOfLines={1}>
          {bike.model}
        </Text>
        <View style={s.plate}>
          <Text style={s.plateText}>{bike.plate}</Text>
        </View>
      </View>
      <BikeStats bike={bike} />
      {reminder && <Banner type="warning" text={reminder} style={{ marginTop: spacing.smd }} />}
      {children}
    </Card>
  );
}

// Odometer and next service side by side.
export function BikeStats({ bike }: { bike: Motorcycle }) {
  const due = bike.next_service_km - bike.odometer <= 500;
  return (
    <View style={s.stats}>
      <View style={s.stat}>
        <Text style={s.statLabel}>Odometer</Text>
        <Text style={s.statValue}>{bike.odometer.toLocaleString()} km</Text>
      </View>
      <View style={s.statDivider} />
      <View style={s.stat}>
        <Text style={s.statLabel}>Next service</Text>
        <Text style={[s.statValue, due && { color: colors.danger }]}>{bike.next_service_km.toLocaleString()} km</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  photoWrap: { backgroundColor: colors.bg, borderRadius: radius.md, marginBottom: spacing.smd, overflow: 'hidden' },
  photo: { width: '100%', height: 150 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  model: { ...type.headline, flex: 1 },
  plate: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  plateText: { ...type.caption, color: colors.ink, fontWeight: '600', letterSpacing: 0.5 },
  stats: { flexDirection: 'row', marginTop: spacing.smd, paddingTop: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  stat: { flex: 1 },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginHorizontal: spacing.md },
  statLabel: { ...type.caption },
  statValue: { ...type.bodyStrong, marginTop: 2 },
});
