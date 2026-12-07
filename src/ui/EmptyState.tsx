import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Button';
import { colors, radius, spacing, type } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Centered placeholder for an empty list, with an optional action.
export function EmptyState({
  title,
  text,
  icon = 'file-tray-outline',
  actionLabel,
  onAction,
}: {
  title: string;
  text: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.box}>
      <View style={s.iconWrap}>
        <Ionicons name={icon} size={22} color={colors.sub} />
      </View>
      <Text style={s.title}>{title}</Text>
      <Text style={s.text}>{text}</Text>
      {actionLabel && <Button title={actionLabel} size="md" onPress={onAction} style={s.action} />}
    </View>
  );
}

const s = StyleSheet.create({
  box: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', marginBottom: spacing.lg },
  iconWrap: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.smd },
  title: { ...type.headline, textAlign: 'center' },
  text: { ...type.subhead, textAlign: 'center', marginTop: spacing.xs },
  action: { alignSelf: 'center', marginTop: spacing.md },
});
