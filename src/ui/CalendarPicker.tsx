import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pad } from '../lib/format';
import { t } from '../lib/i18n';
import { IconButton } from './IconButton';
import { colors, radius, spacing, type } from './theme';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
};

type Props = {
  value: string | null; // selected date as "YYYY-MM-DD"
  onChange: (key: string) => void;
  minKey: string; // first date that can be picked
  maxKey: string; // last date that can be picked
  closedWeekdays?: number[]; // 0 = Sunday ... 6 = Saturday
  fullKeys?: Set<string>; // dates with no free time left
  closedKeys?: Set<string>; // one-off closed days (holidays)
  fullSelectable?: boolean; // full days can still be picked (to join a slot's waitlist)
};

// A month calendar. Days that cannot be booked are greyed out.
export function CalendarPicker({ value, onChange, minKey, maxKey, closedWeekdays = [], fullKeys, closedKeys, fullSelectable }: Props) {
  const min = parseKey(minKey);
  const max = parseKey(maxKey);
  const start = value ? parseKey(value) : min;

  const [view, setView] = useState({ y: start.y, m: start.m });

  const viewIndex = view.y * 12 + view.m;
  const canPrev = viewIndex > min.y * 12 + min.m;
  const canNext = viewIndex < max.y * 12 + max.m;

  const shift = (delta: number) => {
    const idx = viewIndex + delta;
    setView({ y: Math.floor(idx / 12), m: idx % 12 });
  };

  const now = new Date();
  const todayKey = keyOf(now.getFullYear(), now.getMonth(), now.getDate());

  const blanks = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array.from({ length: blanks }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    <View style={s.box}>
      <View style={s.header}>
        <Text style={s.monthTitle}>
          {MONTH_NAMES[view.m]} {view.y}
        </Text>
        <View style={s.nav}>
          <IconButton icon="chevron-back" size={34} iconSize={18} disabled={!canPrev} onPress={() => shift(-1)} accessibilityLabel="Previous month" />
          <IconButton icon="chevron-forward" size={34} iconSize={18} disabled={!canNext} onPress={() => shift(1)} accessibilityLabel="Next month" />
        </View>
      </View>

      <View style={s.weekRow}>
        {WEEKDAY_LABELS.map((l, i) => (
          <View key={i} style={s.cell}>
            <Text style={s.weekLabel}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={s.grid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={`b${i}`} style={s.cell} />;
          const key = keyOf(view.y, view.m, d);
          const dow = new Date(view.y, view.m, d).getDay();
          const full = !!fullKeys?.has(key);
          const unavailable = key < minKey || key > maxKey || closedWeekdays.includes(dow) || (full && !fullSelectable) || !!closedKeys?.has(key);
          const selected = value === key;
          return (
            <View key={key} style={s.cell}>
              <Pressable
                disabled={unavailable}
                onPress={() => onChange(key)}
                style={({ pressed }) => [s.day, pressed && s.dayPressed, selected && s.daySelected]}
                accessibilityRole="button"
                accessibilityLabel={`${MONTH_NAMES[view.m]} ${d}${full ? `, ${t('fully booked')}` : ''}`}
                accessibilityState={{ selected, disabled: unavailable }}
              >
                <Text style={[s.dayText, (unavailable || full) && s.dayTextOff, full && !unavailable && s.dayTextFull, selected && s.dayTextSelected]}>{d}</Text>
                {key === todayKey && !selected && <View style={s.todayDot} />}
              </Pressable>
            </View>
          );
        })}
      </View>

      <Text style={s.legend}>
        {fullSelectable
          ? t('Greyed-out days are past or closed. Struck-through days are fully booked; pick one to join the waitlist.')
          : t('Greyed-out days are past, closed or fully booked.')}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.smd },
  nav: { flexDirection: 'row', gap: spacing.sm },
  monthTitle: type.headline,
  weekRow: { flexDirection: 'row', marginBottom: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', alignItems: 'center', justifyContent: 'center', height: 44 },
  weekLabel: { ...type.caption, fontWeight: '600' },
  day: { width: 38, height: 38, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  dayPressed: { backgroundColor: colors.pressed },
  daySelected: { backgroundColor: colors.primary },
  dayText: { fontSize: 15, fontWeight: '500', color: colors.ink },
  dayTextOff: { color: colors.faint },
  dayTextFull: { color: colors.hint, textDecorationLine: 'line-through' },
  dayTextSelected: { color: colors.onPrimary, fontWeight: '600' },
  todayDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accentInk },
  legend: { ...type.caption, textAlign: 'center', marginTop: spacing.sm },
});
