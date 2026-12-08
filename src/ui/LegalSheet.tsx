import { StyleSheet, Text, View } from 'react-native';
import { t } from '../lib/i18n';
import { LEGAL_UPDATED, PRIVACY, TERMS } from '../lib/legal';
import type { LegalDoc } from '../lib/legal';
import { Sheet } from './Sheet';
import { spacing, type } from './theme';

// The Privacy Notice or the Terms of Use, as a sheet.
export function LegalSheet({ doc, onClose }: { doc: LegalDoc | null; onClose: () => void }) {
  const sections = doc === 'terms' ? TERMS : PRIVACY;
  return (
    <Sheet visible={!!doc} title={doc === 'terms' ? t('Terms of Use') : t('Privacy Notice')} onClose={onClose}>
      <Text style={s.updated}>{t('Last updated {date}', { date: LEGAL_UPDATED })}</Text>
      {sections.map((sec) => (
        <View key={sec.heading} style={s.section}>
          <Text style={s.heading} accessibilityRole="header">
            {sec.heading}
          </Text>
          {sec.body.map((p, i) => (
            <Text key={i} style={s.body}>
              {p}
            </Text>
          ))}
        </View>
      ))}
    </Sheet>
  );
}

const s = StyleSheet.create({
  updated: { ...type.caption, marginBottom: spacing.md },
  section: { marginBottom: spacing.mdl },
  heading: { ...type.headline, marginBottom: spacing.sm },
  body: { ...type.body, marginBottom: spacing.sm },
});
