import type { ReactNode } from 'react';
import { Image, Text, View } from 'react-native';
import type { Motorcycle } from '../lib/types';
import { Card } from './Card';
import { styles } from './styles';
import { spacing } from './theme';

// Motorcycle summary. Pass children to add actions at the bottom of the card.
export function BikeCard({ bike, children }: { bike: Motorcycle; children?: ReactNode }) {
  const kmLeft = bike.next_service_km - bike.odometer;
  return (
    <Card style={{ marginBottom: spacing.lg }}>
      <Image source={require('../../assets/images/pcx.jpg')} style={{ width: '100%', height: 150, marginBottom: 8 }} resizeMode="contain" />
      <View style={styles.rowBetween}>
        <Text style={styles.bikeModelName}>{bike.model}</Text>
        <View style={styles.badgeContainer}>
          <Text style={styles.activeBadgeText}>{bike.plate}</Text>
        </View>
      </View>
      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Odometer</Text>
          <Text style={styles.metricValue}>{bike.odometer.toLocaleString()} km</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Next service</Text>
          <Text style={kmLeft <= 500 ? styles.metricValueAlert : styles.metricValue}>
            {bike.next_service_km.toLocaleString()} km
          </Text>
        </View>
      </View>
      {kmLeft <= 500 && (
        <Text style={styles.reminderText}>
          {kmLeft > 0
            ? `Service due in ${kmLeft.toLocaleString()} km. Book ahead to get your preferred time.`
            : 'Service overdue. Please book a service soon.'}
        </Text>
      )}
      {children}
    </Card>
  );
}
