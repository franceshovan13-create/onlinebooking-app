import type { ComponentProps, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tones = {
  outline: { bg: colors.card, border: colors.line, fg: colors.ink }, // back buttons on full-page screens
  soft: { bg: colors.soft, border: colors.soft, fg: colors.ink }, // header and in-card buttons
  primary: { bg: colors.primary, border: colors.primary, fg: colors.onPrimary },
} as const;

type Props = {
  icon: IconName;
  accessibilityLabel: string; // required: the button has no visible text
  onPress?: () => void;
  tone?: keyof typeof tones;
  size?: number; // diameter
  iconSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode; // overlays such as an unread badge
};

// Round icon-only button (back, bell, previous/next).
export function IconButton({ icon, accessibilityLabel, onPress, tone = 'soft', size = 40, iconSize = 20, disabled, style, children }: Props) {
  const t = tones[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        s.base,
        { width: size, height: size, backgroundColor: t.bg, borderColor: t.border, opacity: disabled ? 0.3 : pressed ? 0.7 : 1 },
        style,
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={t.fg} />
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: { borderRadius: radius.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
