import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CLOSED_WEEKDAYS, MAX_ADVANCE_DAYS, ALL_SLOTS } from '../../lib/constants';
import { labelFromKey } from '../../lib/format';
import { closedDays, dayKeyFromToday, fullDays } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Section } from '../../ui/Section';
import { Sheet } from '../../ui/Sheet';
import { TimeSlotGrid } from '../../ui/TimeSlotGrid';
import { spacing, type } from '../../ui/theme';
import { t } from '../../lib/i18n';

// Move a pending booking to another date and time. Customers can pick from
// tomorrow, staff from today. Mount it only while open so it starts fresh.
export function RescheduleSheet({ booking, ctx, onClose }: { booking: Booking; ctx: AppCtx; onClose: () => void }) {
  const { isStaff, takenSlots, closures, say, sync } = ctx;

  const minKey = dayKeyFromToday(isStaff ? 0 : 1);
  const maxKey = dayKeyFromToday(MAX_ADVANCE_DAYS);

  const [date, setDate] = useState<string | null>(booking.service_date >= minKey ? booking.service_date : null);
  const [time, setTime] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  // This booking's own slot counts as free, so it can move within the same day.
  const taken = takenSlots.filter((t) => !(t.service_date === booking.service_date && t.time_slot === booking.time_slot));
  const isTaken = (slot: string) => taken.some((t) => t.service_date === date && t.time_slot === slot);
  const freeCount = date ? ALL_SLOTS.filter((t) => !isTaken(t)).length : 0;
  const unchanged = date === booking.service_date && time === booking.time_slot;

  const save = async () => {
    if (working || !date || !time || unchanged) return;
    setWorking(true);
    setError('');
    const { error: e } = await supabase.from('bookings').update({ service_date: date, time_slot: time }).eq('id', booking.id);
    setWorking(false);
    if (e) {
      setError(e.code === '23505' ? t('Sorry, that time was just taken. Please choose another.') : e.message);
      setTime(null);
      await sync();
      return;
    }
    say('ok', t('{ticket} moved to {when}.', { ticket: booking.ticket, when: `${labelFromKey(date)}, ${time}` }));
    await sync();
    onClose();
  };

  return (
    <Sheet visible title={t('Reschedule')} onClose={onClose}>
      <Text style={s.current}>
        {booking.ticket} · {booking.service_title}
      </Text>
      <Text style={s.sub}>
        Now booked for {labelFromKey(booking.service_date)}, {booking.time_slot}
      </Text>

      {!!error && <Banner type="error" text={error} style={{ marginTop: spacing.md }} />}

      <Section title={t('New date')} style={{ marginTop: spacing.mdl }}>
        <CalendarPicker
          value={date}
          onChange={(key) => {
            if (key !== date) setTime(null);
            setDate(key);
          }}
          minKey={minKey}
          maxKey={maxKey}
          closedWeekdays={CLOSED_WEEKDAYS}
          fullKeys={fullDays(taken)}
          closedKeys={closedDays(closures)}
        />
      </Section>

      {date && (
        <Section title={t('New time')}>
          <Text style={s.sub}>
            {labelFromKey(date)} · {freeCount} of {ALL_SLOTS.length} times available
          </Text>
          <TimeSlotGrid value={time} onChange={setTime} isTaken={isTaken} />
        </Section>
      )}

      <View style={{ marginTop: spacing.lg }}>
        <Button title={t('Move booking')} icon="calendar-outline" size="lg" block loading={working} disabled={!date || !time || unchanged} onPress={save} />
        <Text style={s.hint}>{isStaff ? 'The customer is notified of the new time.' : 'The shop is notified of the new time.'}</Text>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  current: type.bodyStrong,
  sub: { ...type.subhead, marginTop: 2 },
  hint: { ...type.caption, textAlign: 'center', marginTop: spacing.sm },
});
