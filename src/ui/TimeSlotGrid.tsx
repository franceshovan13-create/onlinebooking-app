import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FLEX_WINDOWS, TIME_SLOTS } from '../lib/constants';
import { PressableScale } from './motion';
import { colors, radius, spacing, type } from './theme';

const GROUPS = [
  { title: 'Morning', list: TIME_SLOTS.filter((t) => t.endsWith('AM')) },
  { title: 'Afternoon', list: TIME_SLOTS.filter((t) => t.endsWith('PM')) },
];

type Props = { value: string | null; onChange: (slot: string) => void; isTaken: (slot: string) => boolean };

// Small round check shown on the selected window or time.
function Check() {
  return (
    <View style={s.check}>
      <Ionicons name="checkmark" size={11} color={colors.selected} />
    </View>
  );
}

// Flexible drop-off windows on top, then the exact 30-minute times in an even
// 3-column grid per half day. Full slots are greyed out, struck through and labelled.
export function TimeSlotGrid({ value, onChange, isTaken }: Props) {
  return (
    <View>
      <Text style={s.groupTitle}>Flexible drop-off window</Text>
      <View style={s.grid}>
        {FLEX_WINDOWS.map((w) => {
          const taken = isTaken(w.value);
          const selected = value === w.value;
          return (
            <View key={w.value} style={s.halfCell}>
              <PressableScale
                disabled={taken}
                onPress={() => onChange(w.value)}
                style={({ pressed }) => [s.window, selected && s.on, taken && s.taken, pressed && !selected && s.pressed]}
                accessibilityRole="radio"
                accessibilityLabel={`${w.title}, ${w.range}${taken ? ', full' : ''}`}
                accessibilityState={{ checked: selected, disabled: taken }}
              >
                <Ionicons name={w.value.startsWith('8') ? 'sunny-outline' : 'partly-sunny-outline'} size={18} color={selected ? colors.onSelected : taken ? colors.hint : colors.accentInk} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.windowTitle, selected && s.textOn, taken && s.textTaken]} numberOfLines={1}>
                    {w.title}
                  </Text>
                  <Text style={[s.windowRange, selected && s.rangeOn, taken && s.textTakenPlain]} numberOfLines={1}>
                    {taken ? 'Full' : w.range}
                  </Text>
                </View>
                {selected && <Check />}
              </PressableScale>
            </View>
          );
        })}
      </View>

      <Text style={[s.or, { marginTop: spacing.mdl }]}>Or pick an exact time</Text>
      {GROUPS.map((g) => (
        <View key={g.title} style={{ marginTop: spacing.smd }}>
          <Text style={s.groupTitle}>{g.title}</Text>
          <View style={s.grid}>
            {g.list.map((t) => {
              const taken = isTaken(t);
              const selected = value === t;
              return (
                <View key={t} style={s.thirdCell}>
                  <PressableScale
                    disabled={taken}
                    onPress={() => onChange(t)}
                    style={({ pressed }) => [s.slot, selected && s.on, taken && s.taken, pressed && !selected && s.pressed]}
                    accessibilityRole="radio"
                    accessibilityLabel={taken ? `${t}, full` : t}
                    accessibilityState={{ checked: selected, disabled: taken }}
                  >
                    <Text style={[s.slotText, selected && s.textOn, taken && s.textTaken]}>{t}</Text>
                    {taken && <Text style={s.full}>Full</Text>}
                    {selected && (
                      <View style={s.slotCheck}>
                        <Check />
                      </View>
                    )}
                  </PressableScale>
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const GAP = spacing.sm;

const s = StyleSheet.create({
  groupTitle: { ...type.overline, marginBottom: spacing.sm },
  or: { ...type.label, color: colors.sub, marginBottom: spacing.xs },
  // Cells carry half the gap as padding on each side, so every column is exactly the same width
  // and a short last row lines up under the columns above it.
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -GAP / 2 },
  halfCell: { width: '50%', padding: GAP / 2 },
  thirdCell: { width: '33.3333%', padding: GAP / 2 },
  window: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 60,
    paddingHorizontal: spacing.smd,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  windowTitle: { ...type.label },
  windowRange: { ...type.caption, color: colors.sub, marginTop: 2 },
  slot: { height: 48, borderRadius: radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  slotText: { ...type.label, fontWeight: '500' },
  slotCheck: { position: 'absolute', top: 4, right: 4 },
  check: { width: 16, height: 16, borderRadius: radius.full, backgroundColor: colors.onSelected, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: colors.selected, borderColor: colors.selected },
  pressed: { backgroundColor: colors.pressed },
  taken: { backgroundColor: colors.soft, borderColor: colors.soft },
  textOn: { color: colors.onSelected, fontWeight: '700' },
  rangeOn: { color: colors.onSelected },
  textTaken: { color: colors.hint, textDecorationLine: 'line-through' },
  textTakenPlain: { color: colors.hint },
  full: { ...type.caption, fontSize: 10, fontWeight: '600', color: colors.hint, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 1 },
});
