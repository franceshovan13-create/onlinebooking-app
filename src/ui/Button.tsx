import type { ComponentProps, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, shadows, spacing } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const variants = {
  primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
  accent: { bg: colors.accentInk, fg: colors.onPrimary, border: colors.accentInk }, // the one key action of a flow (confirm booking)
  secondary: { bg: colors.primaryMuted, fg: colors.onPrimary, border: colors.primaryMuted },
  soft: { bg: colors.soft, fg: colors.ink, border: colors.soft },
  outline: { bg: colors.card, fg: colors.ink, border: colors.line },
  success: { bg: colors.success, fg: colors.onPrimary, border: colors.success },
  warning: { bg: colors.warning, fg: colors.onPrimary, border: colors.warning },
  danger: { bg: colors.danger, fg: colors.onPrimary, border: colors.danger },
  dangerOutline: { bg: colors.card, fg: colors.danger, border: colors.dangerLine },
} as const;

const sizes = {
  sm: { paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md - 2, fontSize: 12, icon: 16 },
  md: { paddingVertical: spacing.md - 2, paddingHorizontal: spacing.mdl, fontSize: 15, icon: 18 },
  lg: { paddingVertical: spacing.md + 1, paddingHorizontal: spacing.lg + 2, fontSize: 16, icon: 18 }, // main call to action on full-page screens (raised)
} as const;

export type ButtonVariant = keyof typeof variants;

type Props = {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: keyof typeof sizes;
  icon?: IconName;
  iconRight?: boolean; // put the icon after the title (e.g. a forward arrow)
  loading?: boolean;
  disabled?: boolean;
  block?: boolean; // full width
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

// The app's one button. sm = inline action inside a card, md = main call to action,
// lg = the big raised button at the bottom of full-page screens (login, welcome, booking).
export function Button({ title, onPress, variant = 'primary', size = 'sm', icon, iconRight, loading, disabled, block, style, accessibilityLabel }: Props) {
  const v = variants[variant];
  const z = sizes[size];
  const inactive = !!(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        s.base,
        {
          backgroundColor: v.bg,
          borderColor: v.border,
          paddingVertical: z.paddingVertical,
          paddingHorizontal: z.paddingHorizontal,
          alignSelf: block ? 'stretch' : 'flex-start',
          boxShadow: size === 'lg' && !disabled ? (variant === 'accent' ? shadows.accent : shadows.raised) : undefined,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style, // callers may adjust layout (margins, flex), merged last
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} style={{ height: z.fontSize + 4 }} />
      ) : (
        <View style={s.row}>
          {icon && !iconRight && <Ionicons name={icon} size={z.icon} color={v.fg} style={{ marginRight: spacing.xs + 2 }} />}
          <Text style={[s.text, { color: v.fg, fontSize: z.fontSize }]}>{title}</Text>
          {icon && iconRight && <Ionicons name={icon} size={z.icon} color={v.fg} style={{ marginLeft: spacing.sm }} />}
        </View>
      )}
    </Pressable>
  );
}

// Lays buttons out in a wrapping row with even gaps.
export function ButtonRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.buttonRow, style]}>{children}</View>;
}

const s = StyleSheet.create({
  base: { borderRadius: radius.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { fontWeight: '800' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.smd },
});
