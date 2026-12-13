import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ImagePickerAsset } from 'expo-image-picker';
import { changeAvatar, removeAvatar } from '../lib/avatar';
import { formatPhone, normalizePhone } from '../lib/format';
import { t } from '../lib/i18n';
import { pickPhoto } from '../lib/photos';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { Avatar } from './Avatar';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { usePhotoSource } from './PhotoSource';
import { Section } from './Section';
import { Sheet } from './Sheet';
import { TextField } from './TextField';
import { colors, radius, spacing, type } from './theme';

type Props = {
  profile: Profile;
  requireContact: boolean; // customers: the shop needs a mobile number and address
  onClose: () => void;
  onSaved: (text: string | null) => void; // null: part of it saved before an error (refresh only)
};

// "Edit profile": photo, name, mobile number and address, saved together.
// Mount it only while open (its fields start from the profile).
export function EditProfileSheet({ profile, requireContact, onClose, onSaved }: Props) {
  const photoSource = usePhotoSource();
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(formatPhone(profile.phone));
  const [address, setAddress] = useState(profile.address);
  const [asset, setAsset] = useState<ImagePickerAsset | null>(null); // picked, not uploaded yet
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  const shownPath = photoRemoved ? '' : profile.avatar_path;
  const hasPhoto = !!asset || !!shownPath;
  const nameChanged = name.trim() !== profile.full_name;
  const contactChanged = normalizePhone(phone) !== profile.phone || address.trim() !== profile.address;
  const photoChanged = !!asset || photoRemoved;
  const changed = nameChanged || contactChanged || photoChanged;

  const choosePhoto = async () => {
    if (working) return;
    const choice = await photoSource.ask(t('Profile photo'), hasPhoto);
    if (!choice) return;
    setError('');
    if (choice === 'remove') {
      setAsset(null);
      setPhotoRemoved(!!profile.avatar_path);
      return;
    }
    try {
      const picked = await pickPhoto(choice, { square: true });
      if (picked) {
        setAsset(picked);
        setPhotoRemoved(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Could not upload the photo.'));
    }
  };

  const save = async () => {
    if (working || !changed) return;
    const n = name.trim();
    const p = normalizePhone(phone);
    if (n.length < 2) return setError(t('Enter your full name.'));
    if (p === null) return setError(t('Enter a valid mobile number, e.g. 0917 123 4567.'));
    if (requireContact && contactChanged && (!p || !address.trim())) return setError(t('Enter your mobile number and address so the shop can reach you.'));

    setWorking(true);
    setError('');
    let saved = false;
    try {
      if (nameChanged) {
        const { error: e } = await supabase.rpc('update_my_name', { new_name: n });
        if (e) throw new Error(e.message);
        saved = true;
      }
      if (contactChanged) {
        const { error: e } = await supabase.rpc('update_my_contact', { new_phone: p, new_address: address.trim() });
        if (e) throw new Error(e.message);
        saved = true;
      }
      if (asset) await changeAvatar(profile.id, profile.avatar_path, asset);
      else if (photoRemoved) await removeAvatar(profile.avatar_path);
      onSaved(t('Profile updated.'));
      onClose();
    } catch (e) {
      // Whatever saved before the error stays saved; refresh the profile behind.
      if (saved) onSaved(null);
      setError(e instanceof Error ? e.message : String(e));
      setWorking(false);
    }
  };

  return (
    <Sheet visible title={t('Edit profile')} onClose={onClose}>
      <View style={s.photoBlock}>
        <Pressable onPress={choosePhoto} disabled={working} accessibilityRole="button" accessibilityLabel={t('Change profile photo')} style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <Avatar name={name || profile.full_name} path={shownPath} localUri={asset?.uri} size={96} />
          <View style={s.cameraBadge}>
            <Ionicons name="camera" size={15} color={colors.onAccent} />
          </View>
        </Pressable>
        <Pressable onPress={choosePhoto} disabled={working} hitSlop={8} accessibilityRole="button">
          <Text style={s.photoLink}>{hasPhoto ? t('Change photo') : t('Add photo')}</Text>
        </Pressable>
      </View>

      {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.md }} />}

      <Section title={t('Name')}>
        <Card>
          <TextField value={name} onChangeText={setName} placeholder={t('Full name')} accessibilityLabel={t('Full name')} autoCapitalize="words" autoComplete="name" maxLength={60} />
        </Card>
      </Section>

      <Section title={t('Contact details')}>
        <Card>
          <TextField label={t('Mobile number')} icon="call-outline" value={phone} onChangeText={setPhone} placeholder="0917 123 4567" keyboardType="phone-pad" autoComplete="tel" maxLength={16} />
          <TextField
            label={t('Address')}
            icon="home-outline"
            value={address}
            onChangeText={setAddress}
            placeholder={t('House no., street, barangay, city')}
            autoCapitalize="words"
            autoComplete="street-address"
            maxLength={200}
          />
          <TextField
            label={t('Email')}
            icon="mail-outline"
            value={profile.email}
            editable={false}
            inputStyle={{ color: colors.sub }}
            hint={t('Your email is how you log in, so it can’t be changed here. Ask the shop if you need a different one.')}
            style={{ marginBottom: 0 }}
          />
        </Card>
      </Section>

      <Button title={t('Save changes')} icon="checkmark" size="md" block loading={working} disabled={!changed} onPress={save} />
      <Button title={t('Cancel')} variant="soft" size="md" block disabled={working} onPress={onClose} style={{ marginTop: spacing.sm }} />

      {photoSource.sheet}
    </Sheet>
  );
}

const s = StyleSheet.create({
  photoBlock: { alignItems: 'center', paddingBottom: spacing.lg },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoLink: { ...type.label, color: colors.accentInk, marginTop: spacing.smd },
});
