import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { labelFromKey, peso } from '../../lib/format';
import { isPaid } from '../../lib/receipt';
import type { AppCtx } from '../../lib/types';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Stars } from '../../ui/Stars';
import { StatusBadge } from '../../ui/StatusBadge';
import { colors, spacing, type } from '../../ui/theme';
import { HistoryDetail } from './HistoryDetail';

// History tab (used by every role). Tap a row to see all the details.
export function HistoryScreen({ ctx }: { ctx: AppCtx }) {
  const { isStaff, isMechanic, closedBookings, reviews } = ctx;
  const isWorker = isStaff || isMechanic;
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const unpaid = closedBookings.filter((b) => b.status === 'Completed' && !isPaid(b));
  const list = isStaff && unpaidOnly ? unpaid : closedBookings;

  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? (list.find((b) => b.id === openId) ?? null) : null;

  return (
    <View>
      <ScreenHeader
        title={isStaff ? 'Finished jobs' : isMechanic ? 'My finished jobs' : 'Service history'}
        subtitle={isWorker ? 'Completed, cancelled and missed bookings.' : 'Your completed, cancelled and missed bookings.'}
      />

      {isStaff && (
        <View style={s.chips}>
          <Chip label="All" selected={!unpaidOnly} onPress={() => setUnpaidOnly(false)} />
          <Chip label="Unpaid" count={unpaid.length} selected={unpaidOnly} onPress={() => setUnpaidOnly(true)} />
        </View>
      )}

      {list.length === 0 ? (
        unpaidOnly && isStaff ? (
          <EmptyState icon="wallet-outline" title="Everything is paid" text="Completed jobs that haven’t been paid will show up here." />
        ) : (
          <EmptyState icon="receipt-outline" title="Nothing here yet" text="Finished repairs will show up here." />
        )
      ) : (
        <ListGroup>
          {list.map((b) => {
            const review = reviews.find((r) => r.booking_id === b.id);
            return (
            <ListRow
              key={b.id}
              title={b.service_title}
              subtitle={isWorker ? `${b.profiles?.full_name ?? '-'} · ${b.motorcycles?.plate ?? ''}` : `${b.motorcycles?.model ?? ''} · ${b.motorcycles?.plate ?? ''}`}
              meta={`${labelFromKey(b.service_date)} · ${b.ticket}`}
              right={
                b.status === 'Completed' ? (
                  <View style={s.right}>
                    <Text style={s.price}>{peso(b.final_price ?? b.price)}</Text>
                    {isWorker && !isPaid(b) ? (
                      <Text style={s.unpaid}>Unpaid</Text>
                    ) : review ? (
                      <View style={s.stars}>
                        <Stars value={review.rating} size={12} />
                      </View>
                    ) : isWorker ? (
                      <Text style={s.done}>Completed</Text>
                    ) : (
                      <Text style={s.rate}>Rate this service</Text>
                    )}
                  </View>
                ) : (
                  <StatusBadge status={b.status} />
                )
              }
              onPress={() => setOpenId(b.id)}
              accessibilityLabel={`${b.service_title}, ${b.status}, ${labelFromKey(b.service_date)}${review ? `, rated ${review.rating} of 5` : ''}`}
            />
            );
          })}
        </ListGroup>
      )}

      <HistoryDetail booking={opened} ctx={ctx} onClose={() => setOpenId(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  right: { alignItems: 'flex-end' },
  price: type.bodyStrong,
  chips: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  done: { ...type.caption, color: colors.successInk, marginTop: spacing.xs / 2 },
  unpaid: { ...type.caption, color: colors.warning, fontWeight: '600', marginTop: spacing.xs / 2 },
  rate: { ...type.caption, color: colors.accentInk, fontWeight: '600', marginTop: spacing.xs / 2 },
  stars: { marginTop: spacing.xs },
});
