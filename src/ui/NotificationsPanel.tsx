import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fmtDateTime } from '../lib/format';
import type { Notice } from '../lib/types';
import { Sheet } from './Sheet';
import { colors, radius, spacing, type } from './theme';

// Notification list that opens from the bell.
export function NotificationsPanel({ visible, onClose, notices }: { visible: boolean; onClose: () => void; notices: Notice[] }) {
  return (
    <Sheet visible={visible} title="Notifications" onClose={onClose}>
      {notices.length === 0 ? (
        <Text style={s.empty}>No notifications yet. Updates about your repairs will show up here.</Text>
      ) : (
        <View style={s.group}>
          {notices.map((n, i) => (
            <View key={n.id} style={[s.row, i > 0 && s.divider]}>
              <View style={s.iconBox}>
                <Ionicons name="notifications-outline" size={18} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.subject}>{n.subject}</Text>
                <Text style={s.time}>{fmtDateTime(n.created_at)}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  empty: { ...type.subhead, paddingVertical: spacing.mdl, lineHeight: 20 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, paddingVertical: spacing.smd },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  iconBox: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  subject: { ...type.bodyStrong, fontSize: 13, lineHeight: 18 },
  time: { ...type.caption, fontSize: 11, marginTop: 2 },
});
