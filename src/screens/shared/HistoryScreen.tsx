import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { labelFromKey, peso, toDay } from '../../lib/format';
import { isPaid } from '../../lib/receipt';
import type { AppCtx, Booking } from '../../lib/types';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Stars } from '../../ui/Stars';
import { StatusBadge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, spacing, type } from '../../ui/theme';
import { HistoryDetail } from './HistoryDetail';
import { t } from '../../lib/i18n';

type Range = 'any' | 'month' | 'lastMonth' | 'quarter' | 'year';

// First and last day (YYYY-MM-DD) of each range, by the appointment date.
function rangeBounds(r: Range): [string, string] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const key = (d: Date) => toDay(d).key;
  switch (r) {
    case 'month':
      return [key(new Date(y, m, 1)), key(new Date(y, m + 1, 0))];
    case 'lastMonth':
      return [key(new Date(y, m - 1, 1)), key(new Date(y, m, 0))];
    case 'quarter': // this month and the two before it
      return [key(new Date(y, m - 2, 1)), key(new Date(y, m + 1, 0))];
    case 'year':
      return [key(new Date(y, 0, 1)), key(new Date(y, 11, 31))];
    default:
      return ['', '9999-12-31'];
  }
}

const RANGES: { key: Range; label: string }[] = [
  { key: 'any', label: 'Any time' },
  { key: 'month', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'quarter', label: 'Last 3 months' },
  { key: 'year', label: 'This year' },
];

// Text a booking can be found by: ticket, services, customer, mobile, bike.
const searchText = (b: Booking) =>
  [b.ticket, b.service_title, b.profiles?.full_name, b.profiles?.phone, b.motorcycles?.model, b.motorcycles?.plate, b.mechanic?.full_name, b.status]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

// History tab (used by every role). Search, filter by date, tap a row to see all the details.
export function HistoryScreen({ ctx }: { ctx: AppCtx }) {
  const { isStaff, isMechanic, closedBookings, reviews } = ctx;
  const isWorker = isStaff || isMechanic;
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<Range>('any');
  const unpaid = closedBookings.filter((b) => b.status === 'Completed' && !isPaid(b));

  const q = query.trim().toLowerCase();
  const [from, to] = rangeBounds(range);
  const filtering = !!q || range !== 'any';
  const list = (isStaff && unpaidOnly ? unpaid : closedBookings).filter(
    (b) => b.service_date >= from && b.service_date <= to && (!q || q.split(/\s+/).every((word) => searchText(b).includes(word)))
  );
  const listTotal = list.filter((b) => b.status === 'Completed').reduce((sum, b) => sum + Number(b.final_price ?? b.price), 0);

  // Opens straight away when arriving from a notification.
  const [openId, setOpenId] = useState<string | null>(ctx.focusBookingId);
  const opened = openId ? (list.find((b) => b.id === openId) ?? null) : null;

  return (
    <View>
      <ScreenHeader
        title={isStaff ? t('Finished jobs') : isMechanic ? t('My finished jobs') : t('Service history')}
        subtitle={isWorker ? t('Completed, cancelled and missed bookings.') : t('Your completed, cancelled and missed bookings.')}
      />

      <TextField
        icon="search"
        placeholder={isWorker ? t('Ticket, customer, plate or service') : t('Ticket, service or plate')}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={t('Search history')}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll} contentContainerStyle={s.chips}>
        {isStaff && <Chip label={t('Unpaid')} count={unpaid.length} selected={unpaidOnly} onPress={() => setUnpaidOnly((v) => !v)} />}
        {RANGES.map((x) => (
          <Chip key={x.key} label={t(x.label)} selected={range === x.key} onPress={() => setRange(x.key)} />
        ))}
      </ScrollView>

      {filtering && list.length > 0 && (
        <Text style={s.summary}>
          {list.length} booking{list.length === 1 ? '' : 's'}
          {listTotal > 0 ? ` · ${peso(listTotal)} completed` : ''}
          {range !== 'any' ? ` · ${labelFromKey(from)} – ${labelFromKey(to)}` : ''}
        </Text>
      )}

      {list.length === 0 ? (
        filtering ? (
          <EmptyState icon="search-outline" title={t('No matches')} text={t('Try another search or date range.')} />
        ) : unpaidOnly && isStaff ? (
          <EmptyState icon="wallet-outline" title={t('Everything is paid')} text={t('Completed jobs that haven’t been paid will show up here.')} />
        ) : (
          <EmptyState icon="receipt-outline" title={t('Nothing here yet')} text={t('Finished repairs will show up here.')} />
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
                      <Text style={s.unpaid}>{t('Unpaid')}</Text>
                    ) : review ? (
                      <View style={s.stars}>
                        <Stars value={review.rating} size={12} />
                      </View>
                    ) : isWorker ? (
                      <Text style={s.done}>{t('Completed')}</Text>
                    ) : (
                      <Text style={s.rate}>{t('Rate this service')}</Text>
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
  chipScroll: { marginHorizontal: -spacing.mdl, marginBottom: spacing.md, flexGrow: 0 },
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.mdl },
  summary: { ...type.caption, color: colors.sub, marginBottom: spacing.sm },
  done: { ...type.caption, color: colors.successInk, marginTop: spacing.xs / 2 },
  unpaid: { ...type.caption, color: colors.warning, fontWeight: '600', marginTop: spacing.xs / 2 },
  rate: { ...type.caption, color: colors.accentInk, fontWeight: '600', marginTop: spacing.xs / 2 },
  stars: { marginTop: spacing.xs },
});
