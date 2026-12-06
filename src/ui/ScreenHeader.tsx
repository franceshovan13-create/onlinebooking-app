import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, type } from './theme';

// Title block at the top of every tab screen. `eyebrow` is a small line above the title.
export function ScreenHeader({ title, subtitle, eyebrow, right }: { title: string; subtitle?: string; eyebrow?: string; right?: ReactNode }) {
  return (
    <View style={s.wrap}>
      <View style={{ flex: 1 }}>
        {!!eyebrow && <Text style={s.eyebrow}>{eyebrow}</Text>}
        <Text style={s.title} accessibilityRole="header">
          {title}
        </Text>
        {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.smd, marginBottom: spacing.mdl },
  eyebrow: { ...type.subhead, marginBottom: 2 },
  title: type.display,
  subtitle: { ...type.subhead, marginTop: spacing.xs },
});
