import * as ImagePicker from 'expo-image-picker';
import { t } from './i18n';
import { supabase } from './supabase';

// Profile photos: the public "avatars" bucket, one folder per user.

const BUCKET = 'avatars';

// Public URL of a stored photo ('' when there is none).
export const avatarUrl = (path: string | null | undefined) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : '');

// Lets the user pick a square photo, uploads it and makes it their profile
// photo (the old one is removed). Resolves to false when the user cancels.
export async function changeAvatar(userId: string, oldPath: string): Promise<boolean> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
  if (picked.canceled || !picked.assets?.length) return false;
  const asset = picked.assets[0];

  const type = asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) throw new Error(t('That photo is too large. Choose one under 5 MB.'));

  const body = await (await fetch(asset.uri)).arrayBuffer();
  const path = `${userId}/avatar-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: type, upsert: false });
  if (uploadError) throw new Error(uploadError.message);

  const { error } = await supabase.rpc('update_my_avatar', { new_path: path });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
  return true;
}

export async function removeAvatar(oldPath: string) {
  const { error } = await supabase.rpc('update_my_avatar', { new_path: '' });
  if (error) throw new Error(error.message);
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
}
