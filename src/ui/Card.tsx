import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from './theme';

// White rounded surface with a hairline border.
// tone="muted" is a recessed box inside a card (forms, summaries); tone="danger" a red one.
export function Card({ children, tone = 'default', style }: { children: ReactNode; tone?: 'default' | 'muted' | 'danger'; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.base, tone === 'muted' && s.muted, tone === 'danger' && s.danger, style]}>{children}</View>;
}

// Thin line between parts of a card.
export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[s.divider, style]} />;
}

const s = StyleSheet.create({
  base: {
    backgroundColor: colors.card,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.smd,
  },
  muted: { backgroundColor: colors.bg, borderColor: colors.bg, padding: spacing.smd + 2, borderRadius: radius.md, marginTop: spacing.smd, marginBottom: 0 },
  danger: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerLine, padding: spacing.smd + 2, borderRadius: radius.md, marginTop: spacing.smd, marginBottom: 0 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: spacing.smd },
});
