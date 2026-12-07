import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, type } from './theme';

// A titled group of content on a screen, with an optional link on the right ("See all").
export function Section({
  title,
  actionLabel,
  onAction,
  children,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.wrap, style]}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          {title}
        </Text>
        {!!actionLabel && (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
            {({ pressed }) => <Text style={[s.action, pressed && { opacity: 0.6 }]}>{actionLabel}</Text>}
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm + 2 },
  title: type.overline,
  action: { ...type.label, color: colors.accentInk },
});
