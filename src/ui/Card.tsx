import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, shadows, spacing } from './theme';

// White rounded surface. tone="muted" is a recessed box inside a card (forms, summaries).
export function Card({ children, tone = 'default', style }: { children: ReactNode; tone?: 'default' | 'muted' | 'danger'; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.base, tone === 'muted' && s.muted, tone === 'danger' && s.danger, style]}>{children}</View>;
}

const s = StyleSheet.create({
  base: {
    backgroundColor: colors.card,
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.smd,
    boxShadow: shadows.card,
  },
  muted: { backgroundColor: colors.bg, padding: spacing.smd + 2, borderRadius: radius.md, marginTop: spacing.smd, marginBottom: 0, boxShadow: undefined },
  danger: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerLine, padding: spacing.smd + 2, borderRadius: radius.md, marginTop: spacing.smd, marginBottom: 0, boxShadow: undefined },
});
