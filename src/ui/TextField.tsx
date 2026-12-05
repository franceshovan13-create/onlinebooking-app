import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, spacing, type } from './theme';

type Props = Omit<TextInputProps, 'style'> & {
  label?: string;
  hint?: string; // small helper line under the input (e.g. a character count)
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>; // e.g. a taller minHeight for long notes
};

// Labelled text input used in every form inside the app.
export function TextField({ label, hint, style, inputStyle, multiline, ...input }: Props) {
  return (
    <View style={[s.wrap, style]}>
      {!!label && <Text style={s.label}>{label}</Text>}
      <TextInput
        placeholderTextColor={colors.hint}
        accessibilityLabel={label}
        {...input}
        multiline={multiline}
        style={[s.input, multiline && s.multiline, inputStyle]}
      />
      {!!hint && <Text style={s.hint}>{hint}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: spacing.smd },
  label: { ...type.label, fontSize: 12, color: colors.primaryMuted, marginBottom: spacing.xs + 2 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingVertical: spacing.smd,
    paddingHorizontal: spacing.md - 2,
    fontSize: 14,
    color: colors.ink,
  },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  hint: { ...type.caption, textAlign: 'right', marginTop: spacing.xs },
});
