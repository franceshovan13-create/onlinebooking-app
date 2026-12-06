import { StyleSheet, Text, View } from 'react-native';
import { initialsOf } from '../lib/format';
import { colors, radius } from './theme';

// Round initials badge for a person.
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <View style={[s.circle, { width: size, height: size }]}>
      <Text style={[s.text, { fontSize: Math.round(size * 0.36) }]}>{initialsOf(name)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  circle: { borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.onPrimary, fontWeight: '700' },
});
