import { StyleSheet, Text, View } from 'react-native';
import type { Approval, Status } from '../lib/types';
import { colors, radius, spacing, statusColors } from './theme';
import { t } from '../lib/i18n';

// Booking status pill: coloured dot + label on a light tint of the same colour.
export function StatusBadge({ status }: { status: Status }) {
  return <Badge label={t(status)} color={statusColors[status]} />;
}

// Customer approval of an extra part or labour line.
const APPROVAL: Record<Approval, { label: string; color: string }> = {
  pending: { label: 'Awaiting approval', color: colors.warning },
  approved: { label: 'Approved', color: colors.successInk },
  declined: { label: 'Declined', color: colors.dangerInk },
};
export function ApprovalBadge({ approval }: { approval: Approval }) {
  return <Badge label={t(APPROVAL[approval].label)} color={APPROVAL[approval].color} />;
}

// Generic version for other labels (e.g. "Active" / "Hidden" on services).
export function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[s.badge, { backgroundColor: color + '14' }]}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Text style={[s.text, { color }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full },
  dot: { width: 6, height: 6, borderRadius: radius.full, marginRight: 5 },
  text: { fontSize: 12, fontWeight: '600' },
});
