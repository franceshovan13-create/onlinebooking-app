import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from './theme';

const LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
export const ratingLabel = (n: number) => LABELS[Math.min(Math.max(Math.round(n), 1), 5) - 1];

// Five stars. With onChange it is a picker (tap a star to choose 1-5);
// without, it shows a rating (halves are rounded to the nearest star).
export function Stars({ value, onChange, size = 18 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  const shown = Math.round(value);
  return (
    <View style={s.row} accessibilityRole={onChange ? 'radiogroup' : 'image'} accessibilityLabel={onChange ? 'Rating' : `${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = <Ionicons name={n <= shown ? 'star' : 'star-outline'} size={size} color={n <= shown ? colors.star : colors.muted} />;
        if (!onChange) return <View key={n}>{icon}</View>;
        return (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            hitSlop={6}
            accessibilityRole="radio"
            accessibilityState={{ checked: n === shown }}
            accessibilityLabel={`${n} star${n > 1 ? 's' : ''}, ${LABELS[n - 1]}`}
            style={({ pressed }) => pressed && { opacity: 0.6 }}
          >
            {icon}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
