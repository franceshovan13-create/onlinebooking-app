import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, spacing } from './theme';

// Selectable pill for filters.
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, selected && s.on, { opacity: pressed ? 0.75 : 1 }]}
    >
      <Text style={[s.text, selected && s.textOn]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { paddingHorizontal: spacing.md - 2, paddingVertical: spacing.sm, borderRadius: radius.full, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { fontSize: 12, fontWeight: '800', color: colors.ink },
  textOn: { color: colors.onPrimary },
});
