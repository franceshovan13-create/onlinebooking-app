import type { ImagePickerAsset } from 'expo-image-picker';
import { uploadPhoto } from './photos';
import { supabase } from './supabase';

// Profile photos: the public "avatars" bucket, one folder per user.

const BUCKET = 'avatars';

// Public URL of a stored photo ('' when there is none).
export const avatarUrl = (path: string | null | undefined) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : '');

// Uploads a picked photo (see pickPhoto) and makes it the user's profile
// photo; the old one is removed.
export async function changeAvatar(userId: string, oldPath: string, asset: ImagePickerAsset) {
  const path = await uploadPhoto(BUCKET, userId, asset);
  const { error } = await supabase.rpc('update_my_avatar', { new_path: path });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
}

export async function removeAvatar(oldPath: string) {
  const { error } = await supabase.rpc('update_my_avatar', { new_path: '' });
  if (error) throw new Error(error.message);
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
}
