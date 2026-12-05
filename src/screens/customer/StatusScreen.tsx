import { useState } from 'react';
import { Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { fmtDateTime, getSteps, labelFromKey } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx } from '../../lib/types';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { StatusBadge } from '../../ui/StatusBadge';
import { styles } from '../../ui/styles';
import { colors, spacing } from '../../ui/theme';

// Customer tab: Status (live repair progress)
export function StatusScreen({ ctx }: { ctx: AppCtx }) {
  const { activeBookings, bikes, notices, say, sync, go } = ctx;
  const [working, setWorking] = useState(false);

  const cancelBooking = async (id: string, ticket: string) => {
    if (working) return;
    const sure = await confirmAction('Cancel this booking?', `Booking ${ticket} will be cancelled and the time slot released. This cannot be undone.`, 'Cancel booking', true);
    if (!sure) return;
    setWorking(true);
    const { error } = await supabase.from('bookings').update({ status: 'Cancelled' }).eq('id', id);
    setWorking(false);
    if (error) say('error', error.message);
    await sync();
  };

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>Repair status</Text>
      <Text style={styles.screenSubDescription}>Updates appear here automatically.</Text>

      {activeBookings.length === 0 ? (
        <EmptyState
          title="No active repairs"
          text="Your finished repairs are saved in History."
          actionLabel={bikes.length ? 'Book a repair' : undefined}
          onAction={() => go('book')}
        />
      ) : (
        activeBookings.map((b) => {
          const lastNotice = notices.find((n) => n.booking_id === b.id);
          return (
            <View key={b.id} style={styles.trackingBlock}>
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.trackingHeroBike}>{b.motorcycles?.model}</Text>
                  <StatusBadge status={b.status} />
                </View>
                <Text style={styles.trackingHeroTask}>{b.service_title}</Text>
                <Text style={styles.trackingHeroTask}>{labelFromKey(b.service_date)}, {b.time_slot}</Text>
                <Text style={styles.timestampText}>{b.ticket} · Updated {fmtDateTime(b.updated_at)}</Text>

                {b.status === 'Delayed' && (
                  <View style={styles.delayBox}>
                    <Text style={styles.delayText}>Delayed: {b.delay_reason || 'The shop will update you soon.'}</Text>
                  </View>
                )}
                {!!b.mechanic_notes && (
                  <View style={styles.emailLogIndicatorBox}>
                    <Text style={styles.emailLogText}>Mechanic note: {b.mechanic_notes}</Text>
                  </View>
                )}
                {lastNotice && <Text style={styles.timestampText}>Latest: {lastNotice.subject}</Text>}
              </View>

              {getSteps(b.status).map((step) => (
                <View key={step.id} style={styles.timelineItemRow}>
                  <View style={[styles.timelineStatusNode, { backgroundColor: step.done ? colors.primary : colors.muted }]} />
                  <View style={styles.timelineContentCard}>
                    <Text style={[styles.timelineTaskText, { color: step.done ? colors.ink : colors.hint }]}>{step.task}</Text>
                  </View>
                </View>
              ))}

              {b.status === 'Pending' && (
                <Button
                  title="Cancel booking"
                  variant="dangerOutline"
                  size="md"
                  block
                  loading={working}
                  onPress={() => cancelBooking(b.id, b.ticket)}
                  style={{ marginTop: spacing.sm }}
                />
              )}
            </View>
          );
        })
      )}
    </View>
  );
}
