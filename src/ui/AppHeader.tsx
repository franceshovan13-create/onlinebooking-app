import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton } from './IconButton';
import { colors, radius, spacing, type } from './theme';

type Props = {
  initials: string;
  tag?: string; // role label under the logo, e.g. STAFF
  showBell: boolean;
  unread: number;
  onMenu: () => void;
  onBell: () => void;
  onAvatar: () => void;
};

// Top bar: hamburger menu (left), logo (centre), bell + profile (right)
export function AppHeader({ initials, tag, showBell, unread, onMenu, onBell, onAvatar }: Props) {
  return (
    <View style={s.bar}>
      <View style={[s.side, { alignItems: 'flex-start' }]}>
        <IconButton icon="menu" iconSize={24} size={44} onPress={onMenu} accessibilityLabel="Open menu" />
      </View>

      <View style={s.center}>
        <Image source={require('../../assets/images/logo-dark.png')} style={s.logo} resizeMode="contain" />
        <View>
          <Text style={s.brand}>MOTOCARE</Text>
          {!!tag && <Text style={s.staffTag}>{tag}</Text>}
        </View>
      </View>

      <View style={[s.side, { flexDirection: 'row', justifyContent: 'flex-end' }]}>
        {showBell && (
          <IconButton
            icon="notifications-outline"
            iconSize={22}
            size={44}
            onPress={onBell}
            accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            style={{ marginRight: spacing.sm }}
          >
            {unread > 0 && (
              <View style={s.badge}>
                <Text style={s.badgeText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            )}
          </IconButton>
        )}
        <Pressable
          style={({ pressed }) => [s.avatar, pressed && { opacity: 0.7 }]}
          onPress={onAvatar}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          hitSlop={4}
        >
          <Text style={s.avatarText}>{initials}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.smd - 2, backgroundColor: colors.bg },
  side: { width: 104 },
  center: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 34, height: 34, marginRight: spacing.sm },
  brand: { ...type.bodyStrong, fontWeight: '900', letterSpacing: 3 },
  staffTag: { ...type.overline, fontSize: 9, marginTop: 1 },
  avatar: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...type.label, color: colors.onPrimary, fontWeight: '800' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: radius.full, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs, borderWidth: 2, borderColor: colors.bg },
  badgeText: { color: colors.onPrimary, fontSize: 9, fontWeight: '800' },
});
