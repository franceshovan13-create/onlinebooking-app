import type { ComponentProps, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableScale } from './motion';
import { colors, radius, spacing } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// pressedBg: a darker fill while pressed (variants without one dim instead)
type Variant = { bg: string; fg: string; border: string; pressedBg?: string; borderless?: boolean };

const variants = {
  primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary, pressedBg: colors.primaryPressed },
  brand: { bg: colors.brand, fg: colors.onBrand, border: colors.brand, pressedBg: colors.brandPressed, borderless: true }, // onboarding and sign-in calls to action
  accent: { bg: colors.accent, fg: colors.onAccent, border: colors.accent }, // the one key action of a flow (confirm booking)
  secondary: { bg: colors.primaryMuted, fg: colors.onPrimary, border: colors.primaryMuted },
  soft: { bg: colors.soft, fg: colors.ink, border: colors.soft },
  outline: { bg: colors.card, fg: colors.ink, border: colors.line },
  success: { bg: colors.success, fg: colors.onPrimary, border: colors.success },
  warning: { bg: colors.warning, fg: colors.onPrimary, border: colors.warning },
  danger: { bg: colors.danger, fg: colors.onPrimary, border: colors.danger },
  dangerOutline: { bg: colors.card, fg: colors.dangerInk, border: colors.dangerLine },
} satisfies Record<string, Variant>;

const sizes = {
  sm: { height: 36, paddingHorizontal: spacing.smd + 2, fontSize: 14, icon: 16 },
  md: { height: 46, paddingHorizontal: spacing.md, fontSize: 15, icon: 18 },
  lg: { height: 52, paddingHorizontal: spacing.lg, fontSize: 16, icon: 18 }, // main call to action on full-page screens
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

// The app's one button. sm = inline action inside a card, md = main action of a form,
// lg = the big button at the bottom of full-page screens (login, welcome, booking).
export function Button({ title, onPress, variant = 'primary', size = 'sm', icon, iconRight, loading, disabled, block, style, accessibilityLabel }: Props) {
  const v: Variant = variants[variant];
  const z = sizes[size];
  const inactive = !!(disabled || loading);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        s.base,
        {
          backgroundColor: pressed && v.pressedBg ? v.pressedBg : v.bg,
          borderColor: pressed && v.pressedBg ? v.pressedBg : v.border,
          borderWidth: v.borderless ? 0 : 1,
          height: z.height,
          paddingHorizontal: z.paddingHorizontal,
          alignSelf: block ? 'stretch' : 'flex-start',
          opacity: disabled ? 0.4 : pressed && !v.pressedBg ? 0.8 : 1,
        },
        style, // callers may adjust layout (margins, flex), merged last
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={s.row}>
          {icon && !iconRight && <Ionicons name={icon} size={z.icon} color={v.fg} style={{ marginRight: spacing.xs + 2 }} />}
          <Text style={[s.text, { color: v.fg, fontSize: z.fontSize }]} numberOfLines={1}>
            {title}
          </Text>
          {icon && iconRight && <Ionicons name={icon} size={z.icon} color={v.fg} style={{ marginLeft: spacing.xs + 2 }} />}
        </View>
      )}
    </PressableScale>
  );
}

// Lays buttons out in a wrapping row with even gaps.
export function ButtonRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.buttonRow, style]}>{children}</View>;
}

const s = StyleSheet.create({
  // outlineStyle: no browser focus ring on web (it drew a coloured outline around the button after a tap)
  base: { borderRadius: radius.md, borderCurve: 'continuous', borderWidth: 1, alignItems: 'center', justifyContent: 'center', ...({ outlineStyle: 'none' } as object) },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { fontWeight: '600' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.smd },
});
