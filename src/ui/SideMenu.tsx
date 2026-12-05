import { useEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import { Animated, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { logout } from '../lib/auth';
import { initialsOf } from '../lib/format';
import type { Profile, Screen } from '../lib/types';
import { colors } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
export type MenuItem = { key: Screen; label: string; icon: IconName };

type Props = {
  visible: boolean;
  onClose: () => void;
  profile: Profile;
  items: MenuItem[];
  active: Screen;
  onSelect: (key: Screen) => void;
  onOpenProfile: () => void;
};

// Hamburger menu: a panel that slides in from the left.
export function SideMenu({ visible, onClose, profile, items, active, onSelect, onOpenProfile }: Props) {
  const { width } = useWindowDimensions();
  const panelW = Math.min(310, width * 0.84);

  const [x] = useState(() => new Animated.Value(-panelW));
  const [mounted, setMounted] = useState(visible);
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Mount the modal (and reset the logout confirmation) as soon as it opens.
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
      setConfirmLogout(false);
    }
  }

  useEffect(() => {
    const native = Platform.OS !== 'web';
    if (visible) {
      Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: native }).start();
    } else {
      Animated.timing(x, { toValue: -panelW, duration: 180, useNativeDriver: native }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={s.root}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose}>
          <View style={s.backdrop} />
        </TouchableOpacity>

        <Animated.View style={[s.panel, { width: panelW, transform: [{ translateX: x }] }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            <View style={s.profileBox}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{initialsOf(profile.full_name)}</Text>
              </View>
              <Text style={s.name} numberOfLines={1}>{profile.full_name}</Text>
              <Text style={s.email} numberOfLines={1}>{profile.email}</Text>
              <View style={s.rolePill}>
                <Text style={s.roleText}>{profile.role.toUpperCase()}</Text>
              </View>
            </View>

            <Text style={s.section}>Menu</Text>
            {items.map((it) => {
              const on = active === it.key;
              return (
                <TouchableOpacity key={it.key} style={[s.item, on && s.itemOn]} onPress={() => onSelect(it.key)}>
                  <Ionicons name={it.icon} size={22} color={on ? colors.accentInk : colors.sub} />
                  <Text style={[s.itemText, on && s.itemTextOn]}>{it.label}</Text>
                </TouchableOpacity>
              );
            })}

            <Text style={s.section}>Account</Text>
            <TouchableOpacity style={s.item} onPress={onOpenProfile}>
              <Ionicons name="person-circle-outline" size={22} color={colors.ink} />
              <Text style={s.itemText}>Profile & settings</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.item, s.logout, confirmLogout && { backgroundColor: colors.danger }]}
              onPress={() => (confirmLogout ? logout() : setConfirmLogout(true))}
            >
              <Ionicons name="log-out-outline" size={22} color={confirmLogout ? colors.onPrimary : colors.danger} />
              <Text style={[s.itemText, { color: confirmLogout ? colors.onPrimary : colors.danger }]}>
                {confirmLogout ? 'Tap again to log out' : 'Log out'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.backdrop },
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: colors.card, borderTopRightRadius: 30, borderBottomRightRadius: 30, paddingTop: 60, paddingHorizontal: 16 },
  profileBox: { backgroundColor: colors.bg, borderRadius: 24, padding: 18, marginBottom: 8 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarText: { color: colors.onPrimary, fontWeight: '800', fontSize: 20 },
  name: { fontSize: 18, fontWeight: '800', color: colors.ink },
  email: { fontSize: 12, color: colors.sub, marginTop: 2 },
  rolePill: { alignSelf: 'flex-start', backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginTop: 10, borderWidth: 1, borderColor: colors.line },
  roleText: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: colors.ink },
  section: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: colors.hint, textTransform: 'uppercase', marginTop: 18, marginBottom: 6, marginLeft: 6 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 14, borderRadius: 18, marginBottom: 2 },
  itemOn: { backgroundColor: colors.accentSoft },
  itemTextOn: { color: colors.accentInk, fontWeight: '800' },
  itemText: { fontSize: 15, fontWeight: '700', color: colors.ink, marginLeft: 14 },
  logout: { marginTop: 6 },
});
