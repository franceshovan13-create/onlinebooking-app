import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { pad } from '../lib/format';
import { colors } from './theme';


const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
};

type Props = {
  value: string | null;            // selected date as "YYYY-MM-DD"
  onChange: (key: string) => void;
  minKey: string;                  // first date that can be picked
  maxKey: string;                  // last date that can be picked
  closedWeekdays?: number[];       // 0 = Sunday ... 6 = Saturday
  fullKeys?: Set<string>;          // dates with no free time left
};

// A month calendar. Days that cannot be booked are greyed out.
export function CalendarPicker({ value, onChange, minKey, maxKey, closedWeekdays = [], fullKeys }: Props) {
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
  const cells: (number | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <View style={s.box}>
      <View style={s.header}>
        <TouchableOpacity style={[s.navBtn, !canPrev && { opacity: 0.3 }]} disabled={!canPrev} onPress={() => shift(-1)} accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={s.monthTitle}>
          {MONTH_NAMES[view.m]} {view.y}
        </Text>
        <TouchableOpacity style={[s.navBtn, !canNext && { opacity: 0.3 }]} disabled={!canNext} onPress={() => shift(1)} accessibilityLabel="Next month">
          <Ionicons name="chevron-forward" size={20} color={colors.ink} />
        </TouchableOpacity>
      </View>

      <View style={s.weekRow}>
        {WEEKDAY_LABELS.map((l) => (
          <View key={l} style={s.cell}>
            <Text style={s.weekLabel}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={s.grid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={`b${i}`} style={s.cell} />;
          const key = keyOf(view.y, view.m, d);
          const dow = new Date(view.y, view.m, d).getDay();
          const unavailable = key < minKey || key > maxKey || closedWeekdays.includes(dow) || !!fullKeys?.has(key);
          const selected = value === key;
          return (
            <View key={key} style={s.cell}>
              <TouchableOpacity
                disabled={unavailable}
                onPress={() => onChange(key)}
                style={[s.day, selected && s.daySelected]}
                accessibilityState={{ selected, disabled: unavailable }}
              >
                <Text style={[s.dayText, unavailable && s.dayTextOff, selected && s.dayTextSelected]}>{d}</Text>
                {key === todayKey && !selected && <View style={s.todayDot} />}
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      <Text style={s.legend}>Greyed-out days are not available (past, closed, or fully booked).</Text>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  navBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', alignItems: 'center', justifyContent: 'center', height: 46 },
  weekLabel: { fontSize: 11, fontWeight: '800', color: colors.hint },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: colors.primary },
  dayText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  dayTextOff: { color: colors.faint, fontWeight: '500' },
  dayTextSelected: { color: colors.onPrimary },
  todayDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.hint },
  legend: { fontSize: 11, color: colors.hint, textAlign: 'center', marginTop: 10 },
});
