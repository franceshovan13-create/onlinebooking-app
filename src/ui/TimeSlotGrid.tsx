import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TIME_SLOTS } from '../lib/constants';
import { colors, radius, spacing, type } from './theme';

const GROUPS = [
  { title: 'Morning', list: TIME_SLOTS.filter((t) => t.endsWith('AM')) },
  { title: 'Afternoon', list: TIME_SLOTS.filter((t) => t.endsWith('PM')) },
];

// The shop's time slots grouped into morning and afternoon. Taken slots are struck through.
export function TimeSlotGrid({ value, onChange, isTaken }: { value: string | null; onChange: (slot: string) => void; isTaken: (slot: string) => boolean }) {
  return (
    <View>
      {GROUPS.map((g) => (
        <View key={g.title} style={{ marginTop: spacing.md }}>
          <Text style={s.groupTitle}>{g.title}</Text>
          <View style={s.grid}>
            {g.list.map((t) => {
              const taken = isTaken(t);
              const selected = value === t;
              return (
                <Pressable
                  key={t}
                  disabled={taken}
                  style={({ pressed }) => [s.slot, selected && s.slotOn, taken && s.slotTaken, pressed && !selected && { backgroundColor: colors.pressed }]}
                  onPress={() => onChange(t)}
                  accessibilityRole="radio"
                  accessibilityLabel={taken ? `${t}, booked` : t}
                  accessibilityState={{ checked: selected, disabled: taken }}
                >
                  <Text style={[s.slotText, selected && { color: colors.onPrimary }, taken && s.slotTextTaken]}>{t}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  groupTitle: { ...type.overline, marginBottom: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slot: { minWidth: 100, height: 44, paddingHorizontal: spacing.smd, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  slotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotTaken: { backgroundColor: colors.soft, borderColor: colors.soft },
  slotText: { ...type.label, fontWeight: '500' },
  slotTextTaken: { color: colors.hint, textDecorationLine: 'line-through' },
});
