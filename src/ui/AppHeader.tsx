import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from './Avatar';
import { IconButton } from './IconButton';
import { colors, radius, spacing, type } from './theme';

type Props = {
  name: string; // signed-in user, for the avatar initials
  tag?: string; // role label next to the brand, e.g. Staff
  showBell: boolean;
  unread: number;
  onBell: () => void;
  onAvatar: () => void;
};

// Top bar: logo and brand (left), bell + profile (right).
export function AppHeader({ name, tag, showBell, unread, onBell, onAvatar }: Props) {
  return (
    <View style={s.bar}>
      <View style={s.brandRow}>
        <Image source={require('../../assets/images/logo-dark.png')} style={s.logo} resizeMode="contain" />
        <Text style={s.brand}>MotoCare</Text>
        {!!tag && (
          <View style={s.tag}>
            <Text style={s.tagText}>{tag}</Text>
          </View>
        )}
      </View>

      <View style={s.actions}>
        {showBell && (
          <IconButton
            icon="notifications-outline"
            onPress={onBell}
            accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          >
            {unread > 0 && (
              <View style={s.badge}>
                <Text style={s.badgeText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            )}
          </IconButton>
        )}
        <Pressable onPress={onAvatar} accessibilityRole="button" accessibilityLabel="Open profile" hitSlop={6} style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <Avatar name={name} size={36} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.mdl, paddingVertical: spacing.sm, backgroundColor: colors.bg },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 28, height: 28, marginRight: spacing.sm },
  brand: { ...type.headline, fontWeight: '700', letterSpacing: -0.2 },
  tag: { marginLeft: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.soft },
  tagText: { ...type.caption, color: colors.sub, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, borderRadius: radius.full, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 2, borderColor: colors.bg },
  badgeText: { color: colors.onPrimary, fontSize: 9, fontWeight: '700' },
});
