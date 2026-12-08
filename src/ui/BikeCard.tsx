import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SERVICE_INTERVAL_KM } from '../lib/constants';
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

// Motorcycle summary: icon, model, plate, the two readings and service progress.
// Pass children to add actions at the bottom of the card.
export function BikeCard({ bike, children }: { bike: Motorcycle; children?: ReactNode }) {
  const reminder = serviceReminder(bike);
  return (
    <Card style={{ marginBottom: spacing.md }}>
      <View style={s.head}>
        <View style={s.iconTile}>
          <MaterialCommunityIcons name="motorbike" size={26} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.model} numberOfLines={1}>
            {bike.model}
          </Text>
          <View style={s.plate}>
            <Text style={s.plateText}>{bike.plate}</Text>
          </View>
        </View>
      </View>
      <BikeStats bike={bike} />
      <ServiceBar bike={bike} />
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
