import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { t } from './i18n';
import { supabase } from './supabase';
import type { BookingPhoto, PhotoKind } from './types';

// Job photos: the private "job-photos" bucket, one folder per booking
// (<booking id>/<file>). Storage policies let the customer, the assigned
// mechanic and staff read them (through short-lived signed URLs); staff and the
// assigned mechanic add and remove them.

const BUCKET = 'job-photos';
const MAX_BYTES = 5 * 1024 * 1024;
const URL_SECONDS = 60 * 60;

export const PHOTO_KINDS: { key: PhotoKind; label: string }[] = [
  { key: 'before', label: 'Before' },
  { key: 'issue', label: 'Issue' },
  { key: 'after', label: 'After' },
];
export const photoKindLabel = (k: PhotoKind) => PHOTO_KINDS.find((x) => x.key === k)?.label ?? k;

export const photosOf = (photos: BookingPhoto[], bookingId: string) => photos.filter((p) => p.booking_id === bookingId);

// Lets the user take or choose a photo. Resolves to null when cancelled.
export async function pickPhoto(source: 'camera' | 'library') {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
  if (source === 'camera') {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) throw new Error(t('Allow camera access in Settings to take photos.'));
    }
    const shot = await ImagePicker.launchCameraAsync(options);
    return shot.canceled || !shot.assets?.length ? null : shot.assets[0];
  }
  const picked = await ImagePicker.launchImageLibraryAsync(options);
  return picked.canceled || !picked.assets?.length ? null : picked.assets[0];
}

// Uploads a picked photo and records it on the job.
export async function addJobPhoto(bookingId: string, asset: ImagePicker.ImagePickerAsset, details: { kind: PhotoKind; caption: string; itemId: string | null }) {
  const type = asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  if (asset.fileSize && asset.fileSize > MAX_BYTES) throw new Error(t('That photo is too large. Choose one under 5 MB.'));

  const body = await (await fetch(asset.uri)).arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new Error(t('That photo is too large. Choose one under 5 MB.'));
  const path = `${bookingId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: type, upsert: false });
  if (uploadError) throw new Error(uploadError.message);

  const { error } = await supabase.from('booking_photos').insert({ booking_id: bookingId, path, kind: details.kind, caption: details.caption.trim(), item_id: details.itemId });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
}

export async function removeJobPhoto(photo: BookingPhoto) {
  const { error } = await supabase.from('booking_photos').delete().eq('id', photo.id);
  if (error) throw new Error(error.message);
  await supabase.storage.from(BUCKET).remove([photo.path]);
  signed.delete(photo.path);
}

// Signed URLs, shared by every screen and renewed a few minutes before they run out.
const signed = new Map<string, { url: string; until: number }>();
const fresh = (path: string) => {
  const hit = signed.get(path);
  return hit && hit.until > Date.now() ? hit.url : '';
};

// path -> signed URL for the given photos ('' while loading or on failure).
// The loaded URLs live in state so screens re-render when they arrive.
export function usePhotoUrls(paths: string[]): Record<string, string> {
  const key = paths.join('|');
  const [loaded, setLoaded] = useState<Record<string, string>>({});

  useEffect(() => {
    const all = key ? key.split('|') : [];
    const missing = all.filter((p) => !fresh(p));
    let active = true;
    const publish = () => {
      if (active) setLoaded(Object.fromEntries(all.map((p) => [p, fresh(p)])));
    };
    if (missing.length === 0) {
      // Already signed (cached from another screen): show them right away.
      Promise.resolve().then(publish);
    } else {
      supabase.storage
        .from(BUCKET)
        .createSignedUrls(missing, URL_SECONDS)
        .then(({ data }) => {
          const until = Date.now() + (URL_SECONDS - 300) * 1000;
          data?.forEach((d) => {
            if (d.path && d.signedUrl) signed.set(d.path, { url: d.signedUrl, until });
          });
          publish();
        });
    }
    return () => {
      active = false;
    };
  }, [key]);

  return loaded;
}
