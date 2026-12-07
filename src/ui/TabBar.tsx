import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Screen } from '../lib/types';
import { colors, radius, spacing } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
// `primary` marks the flow's main action (Book): its icon sits in a filled dark square (emerald when active).
export type Tab = { key: Screen; label: string; icon: IconName; iconOff: IconName; primary?: boolean };

type Props = {
  tabs: Tab[];
  active: Screen;
  onSelect: (key: Screen) => void;
};

// Flat bottom bar with a hairline on top.
export function TabBar({ tabs, active, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = active === t.key;
        return (
          <Pressable
            key={t.key}
            style={({ pressed }) => [s.tab, pressed && { opacity: 0.6 }]}
            onPress={() => onSelect(t.key)}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on }}
          >
            {t.primary ? (
              <View style={[s.primaryIcon, on && s.primaryIconOn]}>
                <Ionicons name={t.icon} size={22} color={on ? colors.onAccent : colors.onPrimary} />
              </View>
            ) : (
              <Ionicons name={on ? t.icon : t.iconOff} size={22} color={on ? colors.accentInk : colors.hint} />
            )}
            <Text style={[s.label, on && s.labelOn]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', minHeight: 50 },
  label: { fontSize: 11, fontWeight: '500', color: colors.hint, marginTop: 3 },
  labelOn: { color: colors.accentInk, fontWeight: '600' },
  primaryIcon: { width: 32, height: 26, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryIconOn: { backgroundColor: colors.accent },
});
