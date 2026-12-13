import type { ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, type } from './theme';
import { t } from '../lib/i18n';

// A native sheet: slides up as an iOS page sheet; full screen on Android and web.
// Use it for panels the user opens and dismisses (profile, notifications).
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* the iOS page sheet already sits below the status bar */}
      <SafeAreaView style={s.root} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
        <View style={s.header}>
          <Text style={s.title} accessibilityRole="header">
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Close ${title.toLowerCase()}`}>
            {({ pressed }) => <Text style={[s.done, pressed && { opacity: 0.6 }]}>{t('Done')}</Text>}
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.mdl,
    paddingTop: spacing.mdl,
    paddingBottom: spacing.md,
  },
  title: type.title,
  done: { ...type.bodyStrong, color: colors.accentInk },
  body: { paddingHorizontal: spacing.mdl, paddingBottom: spacing.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
