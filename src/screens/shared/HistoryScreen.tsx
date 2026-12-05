import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { labelFromKey, peso } from '../../lib/format';
import type { AppCtx } from '../../lib/types';
import { EmptyState } from '../../ui/EmptyState';
import { StatusBadge } from '../../ui/StatusBadge';
import { styles } from '../../ui/styles';
import { HistoryDetail } from './HistoryDetail';
import { colors } from '../../ui/theme';

// History tab (used by both customers and staff). Tap a card to see all the details.
export function HistoryScreen({ ctx }: { ctx: AppCtx }) {
  const { isStaff, isMechanic, closedBookings } = ctx;
  const isWorker = isStaff || isMechanic;
  const list = closedBookings;

  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? list.find((b) => b.id === openId) ?? null : null;

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>{isStaff ? 'All finished jobs' : isMechanic ? 'My finished jobs' : 'Service history'}</Text>
      <Text style={styles.screenSubDescription}>
        {isWorker ? 'Completed and cancelled bookings. Tap one to see the details.' : 'Your completed and cancelled bookings. Tap one to see the details.'}
      </Text>

      {list.length === 0 ? (
        <EmptyState title="Nothing here yet" text="Finished repairs will show up here." />
      ) : (
        list.map((b) => (
          <TouchableOpacity key={b.id} activeOpacity={0.7} onPress={() => setOpenId(b.id)} style={[styles.card, { marginBottom: 12 }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.trackingHeroBike}>{b.service_title}</Text>
              {b.status === 'Completed' ? (
                <Text style={styles.serviceItemPrice}>{peso(b.final_price ?? b.price)}</Text>
              ) : (
                <StatusBadge status={b.status} />
              )}
            </View>
            {isWorker && <Text style={styles.trackingHeroTask}>{b.profiles?.full_name} · {b.profiles?.email}</Text>}
            <Text style={styles.trackingHeroTask}>
              {b.motorcycles?.model} ({b.motorcycles?.plate}) · {labelFromKey(b.service_date)}
            </Text>
            {b.status === 'Completed' && b.final_odometer !== null && (
              <Text style={styles.trackingHeroTask}>Odometer at service: {b.final_odometer.toLocaleString()} km</Text>
            )}
            <View style={[styles.rowBetween, { marginTop: 12 }]}>
              <Text style={styles.timestampText}>{b.ticket}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.viewLinkText}>View details</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.accentInk} style={{ marginLeft: 2, marginTop: 10 }} />
              </View>
            </View>
          </TouchableOpacity>
        ))
      )}

      <HistoryDetail booking={opened} ctx={ctx} onClose={() => setOpenId(null)} />
    </View>
  );
}
