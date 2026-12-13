import { useState } from 'react';
import { ActionSheetIOS, Modal, Platform, Pressable, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../lib/i18n';
import { Button } from './Button';
import { ListGroup, ListRow } from './List';
import { riseIn } from './motion';
import { colors, isDark, radius, spacing, type } from './theme';

export type PhotoChoice = 'camera' | 'library' | 'remove';
type Request = { title: string; canRemove: boolean; resolve: (c: PhotoChoice | null) => void };

// "Take photo / Choose from gallery / Remove photo". `ask` resolves to the
// choice, or null when cancelled; render `sheet` once in the component.
// iOS uses the native action sheet; Android and web a small bottom sheet.
// Web has no camera option (the browser's file chooser offers it on phones)
// and opens the file chooser straight away when there is nothing to remove.
export function usePhotoSource() {
  const [req, setReq] = useState<Request | null>(null);

  const ask = (title: string, canRemove = false) =>
    new Promise<PhotoChoice | null>((resolve) => {
      if (Platform.OS === 'web' && !canRemove) return resolve('library');
      if (Platform.OS === 'ios') {
        const choices: PhotoChoice[] = canRemove ? ['camera', 'library', 'remove'] : ['camera', 'library'];
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title,
            options: [t('Take photo'), t('Choose from gallery'), ...(canRemove ? [t('Remove photo')] : []), t('Cancel')],
            cancelButtonIndex: choices.length,
            destructiveButtonIndex: canRemove ? 2 : undefined,
            userInterfaceStyle: isDark ? 'dark' : 'light',
          },
          (i) => resolve(choices[i] ?? null)
        );
        return;
      }
      setReq({ title, canRemove, resolve });
    });

  const finish = (choice: PhotoChoice | null) => {
    req?.resolve(choice);
    setReq(null);
  };

  const sheet = (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={() => finish(null)} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={() => finish(null)} accessibilityLabel={t('Cancel')} />
      {req && (
        <Animated.View entering={riseIn} style={s.panel}>
          <SafeAreaView edges={['bottom']} style={s.inner}>
            <Text style={s.title} accessibilityRole="header">
              {req.title}
            </Text>
            <ListGroup>
              {Platform.OS !== 'web' && <ListRow icon="camera-outline" title={t('Take photo')} chevron={false} onPress={() => finish('camera')} />}
              <ListRow icon="images-outline" title={t('Choose from gallery')} chevron={false} onPress={() => finish('library')} />
              {req.canRemove && <ListRow icon="trash-outline" iconColor={colors.dangerInk} title={t('Remove photo')} chevron={false} onPress={() => finish('remove')} />}
            </ListGroup>
            <Button title={t('Cancel')} variant="soft" size="md" block onPress={() => finish(null)} style={{ marginTop: spacing.smd }} />
          </SafeAreaView>
        </Animated.View>
      )}
    </Modal>
  );

  return { ask, sheet };
}

const s = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.backdrop },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    borderCurve: 'continuous',
  },
  inner: { padding: spacing.mdl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { ...type.headline, marginBottom: spacing.smd },
});
