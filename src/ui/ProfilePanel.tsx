import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { logout } from '../lib/auth';
import { changeAvatar, removeAvatar } from '../lib/avatar';
import { confirmAction } from '../lib/confirm';
import { MIN_PASSWORD } from '../lib/constants';
import { formatPhone, normalizePhone } from '../lib/format';
import { callFunction } from '../lib/functions';
import { LANGUAGES, setLang, t, useLang } from '../lib/i18n';
import type { LegalDoc } from '../lib/legal';
import { supabase } from '../lib/supabase';
import type { AppCtx, Flash } from '../lib/types';
import { AuditLogSheet } from '../screens/staff/AuditLog';
import { Avatar } from './Avatar';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { Chip } from './Chip';
import { LegalSheet } from './LegalSheet';
import { ListGroup, ListRow } from './List';
import { getThemePref, setThemePref, THEME_PREFS } from './scheme';
import { Section } from './Section';
import { Sheet } from './Sheet';
import { TextField } from './TextField';
import { colors, radius, spacing, type } from './theme';

type Props = {
  ctx: AppCtx;
  visible: boolean;
  onClose: () => void;
  canSwitch: boolean;
  viewAs: 'staff' | 'customer';
  onSwitchView: () => void;
  onProfileUpdated: () => void;
};

const ROLE_LABEL = { customer: 'Customer', staff: 'Staff', mechanic: 'Mechanic' } as const;
const DELETE_WORD = 'DELETE';

// The panel that opens from the avatar button (top right).
export function ProfilePanel({ ctx, visible, onClose, canSwitch, viewAs, onSwitchView, onProfileUpdated }: Props) {
  const { profile, isStaff, isMechanic, bikes, activeBookings, closedBookings, completedBookings, go, sync } = ctx;
  const lang = useLang();

  const isWorker = isStaff || isMechanic;
  const [nameInput, setNameInput] = useState(profile.full_name);
  const [phoneInput, setPhoneInput] = useState(formatPhone(profile.phone));
  const [addressInput, setAddressInput] = useState(profile.address);
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [msg, setMsg] = useState<Flash | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [working, setWorking] = useState(false);
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [deleting, setDeleting] = useState(false); // the delete-account form is open
  const [deleteWord, setDeleteWord] = useState('');

  const saveName = async () => {
    if (working) return;
    const n = nameInput.trim();
    if (n.length < 2) return setMsg({ type: 'error', text: t('Enter your full name.') });
    setWorking(true);
    const { error } = await supabase.rpc('update_my_name', { new_name: n });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setMsg({ type: 'ok', text: t('Name updated.') });
    onProfileUpdated();
    sync();
  };

  const contactChanged = normalizePhone(phoneInput) !== profile.phone || addressInput.trim() !== profile.address;
  const missingContact = !isWorker && (!profile.phone || !profile.address);

  const saveContact = async () => {
    if (working) return;
    const phone = normalizePhone(phoneInput);
    if (phone === null) return setMsg({ type: 'error', text: t('Enter a valid mobile number, e.g. 0917 123 4567.') });
    setWorking(true);
    const { error } = await supabase.rpc('update_my_contact', { new_phone: phone, new_address: addressInput.trim() });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setPhoneInput(formatPhone(phone));
    setMsg({ type: 'ok', text: t('Contact details updated.') });
    onProfileUpdated();
    sync();
  };

  const savePassword = async () => {
    if (working) return;
    if (newPw.length < MIN_PASSWORD) return setMsg({ type: 'error', text: t('Password must be at least {n} characters.', { n: MIN_PASSWORD }) });
    if (newPw !== confirmPw) return setMsg({ type: 'error', text: t('The two passwords do not match.') });
    setWorking(true);
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setNewPw('');
    setConfirmPw('');
    setMsg({ type: 'ok', text: t('Password changed.') });
  };

  const pickPhoto = async () => {
    if (working) return;
    setWorking(true);
    try {
      if (await changeAvatar(profile.id, profile.avatar_path)) {
        setMsg({ type: 'ok', text: t('Profile photo updated.') });
        onProfileUpdated();
      }
    } catch (e) {
      setMsg({ type: 'error', text: e instanceof Error ? e.message : t('Could not upload the photo.') });
    }
    setWorking(false);
  };

  const dropPhoto = async () => {
    if (working || !(await confirmAction(t('Remove profile photo?'), t('Your initials will show instead.'), t('Remove'), true))) return;
    setWorking(true);
    try {
      await removeAvatar(profile.avatar_path);
      setMsg({ type: 'ok', text: t('Profile photo removed.') });
      onProfileUpdated();
    } catch (e) {
      setMsg({ type: 'error', text: e instanceof Error ? e.message : t('Could not remove the photo.') });
    }
    setWorking(false);
  };

  const deleteAccount = async () => {
    if (working || deleteWord.trim().toUpperCase() !== DELETE_WORD) return;
    const sure = await confirmAction(t('Delete your account?'), t('This cannot be undone. You will be logged out.'), t('Delete account'), true);
    if (!sure) return;
    setWorking(true);
    try {
      await callFunction('delete-account');
      await logout(); // the login no longer exists; clear it from this device
    } catch (e) {
      setWorking(false);
      setMsg({ type: 'error', text: e instanceof Error ? e.message : t('Could not delete your account.') });
    }
  };

  const stats = isWorker
    ? [
        { label: t('Active jobs'), value: activeBookings.length },
        { label: t('Finished jobs'), value: closedBookings.length },
      ]
    : [
        { label: t('Motorcycles'), value: bikes.length },
        { label: t('Completed repairs'), value: completedBookings.length },
      ];

  return (
    <Sheet visible={visible} title={t('Profile')} onClose={onClose}>
      <View style={p.identity}>
        <Pressable onPress={pickPhoto} disabled={working} accessibilityRole="button" accessibilityLabel={t('Change profile photo')} style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <Avatar name={profile.full_name} path={profile.avatar_path} size={84} />
          <View style={p.cameraBadge}>
            <Ionicons name="camera" size={14} color={colors.onPrimary} />
          </View>
        </Pressable>
        {!!profile.avatar_path && (
          <Pressable onPress={dropPhoto} disabled={working} hitSlop={8} accessibilityRole="button">
            <Text style={p.photoLink}>{t('Remove photo')}</Text>
          </Pressable>
        )}
        <Text style={p.name}>{profile.full_name}</Text>
        <Text style={p.email}>{profile.email}</Text>
        <View style={p.role}>
          <Text style={p.roleText}>{t(ROLE_LABEL[profile.role])}</Text>
        </View>
      </View>

      <View style={p.stats}>
        {stats.map((st) => (
          <View key={st.label} style={p.stat}>
            <Text style={p.statValue}>{st.value}</Text>
            <Text style={p.statLabel}>{st.label}</Text>
          </View>
        ))}
      </View>

      {missingContact && !msg && (
        <Banner type="info" title={t('Add your contact details')} text={t('The shop uses your mobile number and address to reach you about your repairs.')} style={{ marginBottom: spacing.md }} />
      )}
      {msg && <Banner type={msg.type} text={msg.text} style={{ marginBottom: spacing.md }} />}

      {(!isWorker || canSwitch || isStaff) && (
        <ListGroup style={{ marginBottom: spacing.lg }}>
          {!isWorker && (
            <ListRow
              icon="speedometer-outline"
              title={t('My garage')}
              subtitle={t('Your motorcycles and service reminders')}
              onPress={() => {
                onClose();
                go('garage');
              }}
            />
          )}
          {isStaff && <ListRow icon="document-text-outline" title="Audit log" subtitle="Who changed bookings, payments, prices and roles" onPress={() => setShowAudit(true)} />}
          {canSwitch && (
            <ListRow
              icon="swap-horizontal-outline"
              title={viewAs === 'staff' ? 'View as customer' : 'View as staff'}
              subtitle="Testing only"
              onPress={() => {
                onClose();
                onSwitchView();
              }}
            />
          )}
        </ListGroup>
      )}

      <Section title={t('Language')}>
        <View style={p.langRow}>
          {LANGUAGES.map((l) => (
            <Chip key={l.key} label={l.label} selected={lang === l.key} onPress={() => setLang(l.key)} />
          ))}
        </View>
      </Section>

      <Section title={t('Appearance')}>
        <View style={p.langRow}>
          {THEME_PREFS.map((x) => (
            <Chip
              key={x.key}
              label={t(x.label)}
              selected={getThemePref() === x.key}
              onPress={async () => {
                if (x.key === getThemePref()) return;
                const sure = await confirmAction(t('Change the look?'), t('MotoCare will restart to apply the new colours.'), t('Restart'));
                if (sure) await setThemePref(x.key);
              }}
            />
          ))}
        </View>
        <Text style={p.hint}>{t('System follows your phone’s light or dark setting when MotoCare starts.')}</Text>
      </Section>

      <Section title={t('Name')}>
        <Card>
          <TextField value={nameInput} onChangeText={setNameInput} placeholder={t('Full name')} accessibilityLabel={t('Full name')} autoCapitalize="words" maxLength={60} />
          <Button title={t('Save name')} variant="outline" disabled={working || nameInput.trim() === profile.full_name} onPress={saveName} />
        </Card>
      </Section>

      <Section title={t('Contact details')}>
        <Card>
          <TextField
            label={t('Mobile number')}
            icon="call-outline"
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="0917 123 4567"
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={16}
          />
          <TextField
            label={t('Address')}
            icon="home-outline"
            value={addressInput}
            onChangeText={setAddressInput}
            placeholder={t('House no., street, barangay, city')}
            autoCapitalize="words"
            autoComplete="street-address"
            maxLength={200}
          />
          <Button title={t('Save contact details')} variant="outline" disabled={working || !contactChanged} onPress={saveContact} />
        </Card>
      </Section>

      <Section title={t('Password')}>
        <Card>
          <TextField
            value={newPw}
            onChangeText={setNewPw}
            placeholder={t('New password (min {n} characters)', { n: MIN_PASSWORD })}
            accessibilityLabel={t('New password')}
            secure
            autoCapitalize="none"
          />
          <TextField value={confirmPw} onChangeText={setConfirmPw} placeholder={t('Confirm new password')} accessibilityLabel={t('Confirm new password')} secure autoCapitalize="none" />
          <Button title={t('Update password')} variant="outline" disabled={working || !newPw} onPress={savePassword} />
        </Card>
      </Section>

      <ListGroup style={{ marginBottom: spacing.lg }}>
        <ListRow icon="shield-checkmark-outline" title={t('Privacy Notice')} onPress={() => setLegal('privacy')} />
        <ListRow icon="document-outline" title={t('Terms of Use')} onPress={() => setLegal('terms')} />
      </ListGroup>

      <Button
        title={confirmLogout ? t('Tap again to log out') : t('Log out')}
        variant={confirmLogout ? 'danger' : 'dangerOutline'}
        icon="log-out-outline"
        size="md"
        block
        onPress={() => (confirmLogout ? logout() : setConfirmLogout(true))}
      />

      {/* Staff accounts are removed by the shop owner, not from the app. */}
      {profile.role !== 'staff' &&
        (deleting ? (
          <Card tone="danger" style={{ marginTop: spacing.lg }}>
            <Text style={p.deleteTitle}>{t('Delete your account')}</Text>
            <Text style={p.deleteText}>
              {t(
                'Your profile, motorcycles, messages, ratings and upcoming bookings will be deleted. Records of finished jobs stay with the shop for its sales records, without your name or contact details. This cannot be undone.'
              )}
            </Text>
            <TextField
              label={t('Type {word} to confirm', { word: DELETE_WORD })}
              value={deleteWord}
              onChangeText={setDeleteWord}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder={DELETE_WORD}
            />
            <Button
              title={t('Delete my account')}
              variant="danger"
              size="md"
              block
              loading={working}
              disabled={deleteWord.trim().toUpperCase() !== DELETE_WORD}
              onPress={deleteAccount}
            />
            <Button title={t('Keep my account')} variant="outline" size="md" block onPress={() => setDeleting(false)} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : (
          <Pressable onPress={() => setDeleting(true)} style={p.deleteLink} accessibilityRole="button" hitSlop={6}>
            <Text style={p.deleteLinkText}>{t('Delete account')}</Text>
          </Pressable>
        ))}

      <LegalSheet doc={legal} onClose={() => setLegal(null)} />
      {showAudit && <AuditLogSheet ctx={ctx} onClose={() => setShowAudit(false)} />}
    </Sheet>
  );
}

const p = StyleSheet.create({
  identity: { alignItems: 'center', paddingVertical: spacing.md },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoLink: { ...type.caption, color: colors.accentInk, fontWeight: '600', marginTop: spacing.sm },
  name: { ...type.title, marginTop: spacing.smd, textAlign: 'center' },
  email: { ...type.subhead, marginTop: 2, textAlign: 'center' },
  role: { marginTop: spacing.sm, paddingHorizontal: spacing.smd, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.soft },
  roleText: { ...type.caption, color: colors.sub, fontWeight: '600' },
  stats: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.md },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.md },
  statValue: { ...type.title, fontSize: 22 },
  statLabel: { ...type.caption, color: colors.sub, marginTop: 2 },
  langRow: { flexDirection: 'row', gap: spacing.sm },
  hint: { ...type.caption, marginTop: spacing.sm },
  deleteLink: { alignSelf: 'center', marginTop: spacing.lg, paddingVertical: spacing.sm },
  deleteLinkText: { ...type.label, color: colors.dangerInk },
  deleteTitle: { ...type.headline, color: colors.dangerInk, marginBottom: spacing.sm },
  deleteText: { ...type.subhead, marginBottom: spacing.md },
});
