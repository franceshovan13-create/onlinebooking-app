import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FLEX_WINDOWS, TIME_SLOTS } from '../lib/constants';
import { t } from '../lib/i18n';
import { PressableScale } from './motion';
import { colors, radius, spacing, type } from './theme';

const GROUPS = [
  { title: 'Morning', list: TIME_SLOTS.filter((x) => x.endsWith('AM')) },
  { title: 'Afternoon', list: TIME_SLOTS.filter((x) => x.endsWith('PM')) },
];

type Props = {
  value: string | null;
  onChange: (slot: string) => void;
  isTaken: (slot: string) => boolean;
  // When set, full slots stay tappable (to join their waitlist) and slots the
  // user already waits for are labelled.
  onTakenPress?: (slot: string) => void;
  isWaiting?: (slot: string) => boolean;
};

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
export function TimeSlotGrid({ value, onChange, isTaken, onTakenPress, isWaiting }: Props) {
  const fullLabel = (slot: string) => (isWaiting?.(slot) ? t('Waitlisted') : onTakenPress ? t('Full · notify me') : t('Full'));
  const press = (slot: string) => (isTaken(slot) ? onTakenPress?.(slot) : onChange(slot));
  return (
    <View>
      <Text style={s.groupTitle}>{t('Flexible drop-off window')}</Text>
      <View style={s.grid}>
        {FLEX_WINDOWS.map((w) => {
          const taken = isTaken(w.value);
          const selected = value === w.value;
          return (
            <View key={w.value} style={s.halfCell}>
              <PressableScale
                disabled={taken && !onTakenPress}
                onPress={() => press(w.value)}
                style={({ pressed }) => [s.window, selected && s.on, taken && s.taken, pressed && !selected && s.pressed]}
                accessibilityRole="radio"
                accessibilityLabel={`${t(w.title)}, ${w.range}${taken ? `, ${fullLabel(w.value)}` : ''}`}
                accessibilityState={{ checked: selected, disabled: taken }}
              >
                <Ionicons name={w.value.startsWith('8') ? 'sunny-outline' : 'partly-sunny-outline'} size={18} color={selected ? colors.onSelected : taken ? colors.hint : colors.accentInk} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.windowTitle, selected && s.textOn, taken && s.textTaken]} numberOfLines={1}>
                    {t(w.title)}
                  </Text>
                  <Text style={[s.windowRange, selected && s.rangeOn, taken && s.textTakenPlain]} numberOfLines={1}>
                    {taken ? fullLabel(w.value) : w.range}
                  </Text>
                </View>
                {selected && <Check />}
              </PressableScale>
            </View>
          );
        })}
      </View>

      <Text style={[s.or, { marginTop: spacing.mdl }]}>{t('Or pick an exact time')}</Text>
      {GROUPS.map((g) => (
        <View key={g.title} style={{ marginTop: spacing.smd }}>
          <Text style={s.groupTitle}>{t(g.title)}</Text>
          <View style={s.grid}>
            {g.list.map((slot) => {
              const taken = isTaken(slot);
              const selected = value === slot;
              return (
                <View key={slot} style={s.thirdCell}>
                  <PressableScale
                    disabled={taken && !onTakenPress}
                    onPress={() => press(slot)}
                    style={({ pressed }) => [s.slot, selected && s.on, taken && s.taken, pressed && !selected && s.pressed]}
                    accessibilityRole="radio"
                    accessibilityLabel={taken ? `${slot}, ${fullLabel(slot)}` : slot}
                    accessibilityState={{ checked: selected, disabled: taken }}
                  >
                    <Text style={[s.slotText, selected && s.textOn, taken && s.textTaken]}>{slot}</Text>
                    {taken && <Text style={[s.full, isWaiting?.(slot) && s.waiting]} numberOfLines={1}>{fullLabel(slot)}</Text>}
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
  waiting: { color: colors.accentInk },
  full: { ...type.caption, fontSize: 10, fontWeight: '600', color: colors.hint, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 1 },
});
