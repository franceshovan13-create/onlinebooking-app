import type { ComponentProps } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, type } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tones = {
  error: { bg: colors.dangerSoft, border: colors.dangerLine, fg: colors.dangerInk, icon: 'alert-circle' },
  ok: { bg: colors.successSoft, border: colors.successLine, fg: colors.successInk, icon: 'checkmark-circle' },
  warning: { bg: colors.warningSoft, border: colors.warningLine, fg: colors.warning, icon: 'time' },
  info: { bg: colors.infoSoft, border: colors.infoLine, fg: colors.info, icon: 'information-circle' },
} as const satisfies Record<string, { bg: string; border: string; fg: string; icon: IconName }>;

export type BannerType = keyof typeof tones;

// Tinted message box: errors, confirmations, delays, notes. `title` adds a bold first line.
export function Banner({ type: tone, title, text, style }: { type: BannerType; title?: string; text: string; style?: StyleProp<ViewStyle> }) {
  const t = tones[tone];
  return (
    <View style={[s.box, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      <Ionicons name={t.icon} size={18} color={t.fg} style={s.icon} />
      <View style={{ flex: 1 }}>
        {!!title && <Text style={[s.title, { color: t.fg }]}>{title}</Text>}
        <Text style={[s.text, { color: t.fg }]}>{text}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.smd, borderRadius: radius.md, borderWidth: 1 },
  icon: { marginRight: spacing.sm, marginTop: 1 },
  title: { ...type.label, marginBottom: 2 },
  text: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
});
