import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from './theme';

// Selectable pill for filters. `count` shows a small number after the label.
export function Chip({ label, selected, count, onPress }: { label: string; selected?: boolean; count?: number; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      onPress={onPress}
      style={({ pressed }) => [s.chip, selected && s.on, { opacity: pressed ? 0.75 : 1 }]}
    >
      <Text style={[s.text, selected && s.textOn]}>{label}</Text>
      {!!count && (
        <View style={[s.count, selected && s.countOn]}>
          <Text style={[s.countText, selected && s.textOn]}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', height: 34, paddingHorizontal: spacing.smd + 2, borderRadius: radius.full, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { fontSize: 13, fontWeight: '600', color: colors.ink },
  textOn: { color: colors.onPrimary },
  count: { marginLeft: spacing.xs + 2, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: radius.full, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  countOn: { backgroundColor: colors.onPrimaryFill },
  countText: { fontSize: 11, fontWeight: '700', color: colors.sub },
});
