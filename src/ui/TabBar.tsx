import type { ComponentProps } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Screen } from '../lib/types';
import { colors, shadows } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
export type Tab = { key: Screen; label: string; icon: IconName; iconOff: IconName };

type Props = {
  tabs: Tab[];
  active: Screen;
  onSelect: (key: Screen) => void;
  center?: { key: Screen; label: string }; // the big round "+" button in the middle
};

// Bottom bar with an optional floating button in the middle.
export function TabBar({ tabs, active, onSelect, center }: Props) {
  const mid = Math.floor(tabs.length / 2);
  const left = center ? tabs.slice(0, mid) : tabs;
  const right = center ? tabs.slice(mid) : [];

  const renderTab = (t: Tab) => {
    const on = active === t.key;
    return (
      <TouchableOpacity key={t.key} style={s.tab} onPress={() => onSelect(t.key)} accessibilityLabel={t.label}>
        <Ionicons name={on ? t.icon : t.iconOff} size={22} color={on ? colors.accentInk : colors.hint} />
        <Text style={[s.label, on && s.labelOn]}>{t.label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.bar}>
      {left.map(renderTab)}
      {center && (
        <View style={s.centerSlot}>
          <TouchableOpacity style={s.plus} onPress={() => onSelect(center.key)} accessibilityLabel={center.label}>
            <Ionicons name="add" size={34} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      )}
      {right.map(renderTab)}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 72,
    backgroundColor: colors.card,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 6,
    zIndex: 10,
    boxShadow: shadows.overlay,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  label: { fontSize: 11, fontWeight: '700', color: colors.hint, marginTop: 3 },
  labelOn: { color: colors.accentInk, fontWeight: '800' },
  centerSlot: { width: 84, alignItems: 'center', justifyContent: 'center', height: '100%' },
  plus: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Platform.OS === 'web' ? -34 : -38,
    borderWidth: 5,
    borderColor: colors.bg,
    boxShadow: shadows.accent,
  },
});
