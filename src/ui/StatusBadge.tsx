import { Text, View } from 'react-native';
import type { Status } from '../lib/types';
import { styles } from './styles';
import { statusColors } from './theme';

export function StatusBadge({ status }: { status: Status }) {
  const color = statusColors[status];
  return (
    <View style={[styles.statusBadge, { backgroundColor: color + '1A' }]}>
      <Text style={[styles.statusBadgeText, { color }]}>{status}</Text>
    </View>
  );
}
