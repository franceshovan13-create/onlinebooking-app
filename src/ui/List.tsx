import { Children, isValidElement } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, type } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// A white rounded group of rows separated by hairlines (like iOS Settings).
export function ListGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[s.group, style]}>
      {rows.map((row, i) => (
        // The hairline is its own element so its inset never shifts the row:
        // every row keeps the full card width and the same padding.
        <View key={row.key ?? i}>
          {i > 0 && <View style={s.divider} />}
          {row}
        </View>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  meta?: string; // third, fainter line (dates, ticket numbers)
  value?: string; // right-aligned text
  valueStrong?: boolean;
  icon?: IconName;
  iconColor?: string;
  right?: ReactNode; // custom right side (badge, checkmark); replaces `value`
  onPress?: () => void;
  chevron?: boolean; // defaults to true when the row is pressable
  highlight?: boolean; // tinted background, e.g. an unread notification
  accessibilityLabel?: string;
};

// One row inside a ListGroup.
export function ListRow({ title, subtitle, meta, value, valueStrong, icon, iconColor = colors.accentInk, right, onPress, chevron, highlight, accessibilityLabel }: RowProps) {
  const showChevron = chevron ?? !!onPress;
  const content = (
    <>
      {icon && (
        <View style={[s.iconBox, highlight && s.iconBoxOnTint]}>
          <Ionicons name={icon} size={18} color={iconColor} />
        </View>
      )}
      <View style={s.body}>
        <Text style={s.title}>{title}</Text>
        {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
        {!!meta && <Text style={s.meta}>{meta}</Text>}
      </View>
      {right ?? (!!value && <Text style={[s.value, valueStrong && s.valueStrong]}>{value}</Text>)}
      {showChevron && <Ionicons name="chevron-forward" size={16} color={colors.hint} style={{ marginLeft: spacing.xs }} />}
    </>
  );

  if (!onPress) return <View style={[s.row, highlight && s.highlight]}>{content}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [s.row, highlight && s.highlight, pressed && s.pressed]}>
      {content}
    </Pressable>
  );
}

// Label on the left, value on the right. For detail and summary lists.
export function InfoRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.info}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={[s.infoValue, strong && s.infoStrong]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginBottom: spacing.smd },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.smd, paddingHorizontal: spacing.md, minHeight: 52 },
  pressed: { backgroundColor: colors.pressed },
  highlight: { backgroundColor: colors.accentSoft },
  iconBox: { width: 34, height: 34, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: spacing.smd },
  iconBoxOnTint: { backgroundColor: colors.card }, // keeps the icon box visible on the tint
  body: { flex: 1, marginRight: spacing.sm },
  title: { ...type.bodyStrong, fontSize: 14 },
  subtitle: { ...type.subhead, fontSize: 13, lineHeight: 18, marginTop: 1 },
  meta: { ...type.caption, marginTop: 2 },
  value: { ...type.subhead, color: colors.ink },
  valueStrong: { fontWeight: '700' },
  info: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: spacing.sm + 2 },
  infoLabel: { ...type.subhead, marginRight: spacing.md },
  infoValue: { ...type.subhead, color: colors.ink, fontWeight: '500', flex: 1, textAlign: 'right' },
  infoStrong: { ...type.headline, fontWeight: '700' },
});
