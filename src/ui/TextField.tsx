import { useState } from 'react';
import type { ComponentProps } from 'react';
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, isDark, radius, shadows, spacing, type } from './theme';
import { t } from '../lib/i18n';

type IconName = ComponentProps<typeof Ionicons>['name'];

type Props = Omit<TextInputProps, 'style' | 'secureTextEntry'> & {
  label?: string;
  hint?: string; // small helper line under the input (e.g. a character count)
  icon?: IconName; // leading icon inside the field
  secure?: boolean; // password field with a show/hide toggle
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>; // e.g. a taller minHeight for long notes
};

// Labelled text input used in every form in the app.
export function TextField({ label, hint, icon, secure, style, inputStyle, multiline, onFocus, onBlur, ...input }: Props) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={[s.wrap, style]}>
      {!!label && <Text style={s.label}>{label}</Text>}
      <View style={[s.box, multiline && s.boxMultiline, focused && s.boxFocused]}>
        {icon && <Ionicons name={icon} size={18} color={colors.hint} style={s.icon} />}
        <TextInput
          keyboardAppearance={isDark ? 'dark' : 'light'}
          placeholderTextColor={colors.hint}
          accessibilityLabel={label}
          {...input}
          secureTextEntry={secure && hidden}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[s.input, multiline && s.multiline, inputStyle]}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button" accessibilityLabel={hidden ? t('Show password') : t('Hide password')}>
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.hint} />
          </Pressable>
        )}
      </View>
      {!!hint && <Text style={s.hint}>{hint}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  label: { ...type.label, color: colors.sub, marginBottom: spacing.xs + 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.smd,
  },
  boxMultiline: { alignItems: 'flex-start' },
  boxFocused: { borderColor: colors.brand, boxShadow: shadows.focus },
  icon: { marginRight: spacing.sm },
  // outlineStyle removes the browser focus ring on web; the border shows focus instead
  input: { flex: 1, paddingVertical: spacing.smd - 1, fontSize: 15, color: colors.ink, ...({ outlineStyle: 'none' } as object) },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  hint: { ...type.caption, textAlign: 'right', marginTop: spacing.xs },
});
