import { Text, View } from 'react-native';
import { Button } from './Button';
import { styles } from './styles';

export function EmptyState({
  title,
  text,
  actionLabel,
  onAction,
}: {
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {actionLabel && (
        <Button title={actionLabel} size="md" block onPress={onAction} style={{ marginTop: 14 }} />
      )}
    </View>
  );
}
