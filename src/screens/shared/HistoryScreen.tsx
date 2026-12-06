import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { labelFromKey, peso } from '../../lib/format';
import type { AppCtx } from '../../lib/types';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { StatusBadge } from '../../ui/StatusBadge';
import { colors, spacing, type } from '../../ui/theme';
import { HistoryDetail } from './HistoryDetail';

// History tab (used by every role). Tap a row to see all the details.
export function HistoryScreen({ ctx }: { ctx: AppCtx }) {
  const { isStaff, isMechanic, closedBookings } = ctx;
  const isWorker = isStaff || isMechanic;
  const list = closedBookings;

  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? (list.find((b) => b.id === openId) ?? null) : null;

  return (
    <View>
      <ScreenHeader
        title={isStaff ? 'Finished jobs' : isMechanic ? 'My finished jobs' : 'Service history'}
        subtitle={isWorker ? 'Completed, cancelled and missed bookings.' : 'Your completed, cancelled and missed bookings.'}
      />

      {list.length === 0 ? (
        <EmptyState icon="receipt-outline" title="Nothing here yet" text="Finished repairs will show up here." />
      ) : (
        <ListGroup>
          {list.map((b) => (
            <ListRow
              key={b.id}
              title={b.service_title}
              subtitle={isWorker ? `${b.profiles?.full_name ?? '-'} · ${b.motorcycles?.plate ?? ''}` : `${b.motorcycles?.model ?? ''} · ${b.motorcycles?.plate ?? ''}`}
              meta={`${labelFromKey(b.service_date)} · ${b.ticket}`}
              right={
                b.status === 'Completed' ? (
                  <View style={s.right}>
                    <Text style={s.price}>{peso(b.final_price ?? b.price)}</Text>
                    <Text style={s.done}>Completed</Text>
                  </View>
                ) : (
                  <StatusBadge status={b.status} />
                )
              }
              onPress={() => setOpenId(b.id)}
              accessibilityLabel={`${b.service_title}, ${b.status}, ${labelFromKey(b.service_date)}`}
            />
          ))}
        </ListGroup>
      )}

      <HistoryDetail booking={opened} ctx={ctx} onClose={() => setOpenId(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  right: { alignItems: 'flex-end' },
  price: type.bodyStrong,
  done: { ...type.caption, color: colors.successInk, marginTop: spacing.xs / 2 },
});
