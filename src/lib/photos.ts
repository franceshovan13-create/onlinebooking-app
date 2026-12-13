import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { confirmAction } from './confirm';
import { t } from './i18n';
import { supabase } from './supabase';
import type { BookingPhoto, Message, PhotoKind } from './types';

// Job photos: the private "job-photos" bucket, one folder per booking
// (<booking id>/<file>). Storage policies let the customer, the assigned
// mechanic and staff read them (through short-lived signed URLs); staff and the
// assigned mechanic add and remove them.

const BUCKET = 'job-photos';
export const CHAT_BUCKET = 'chat-photos'; // photos sent in booking conversations, same folder layout
const MAX_BYTES = 5 * 1024 * 1024;
const URL_SECONDS = 60 * 60;

export const PHOTO_KINDS: { key: PhotoKind; label: string }[] = [
  { key: 'before', label: 'Before' },
  { key: 'issue', label: 'Issue' },
  { key: 'after', label: 'After' },
];
export const photoKindLabel = (k: PhotoKind) => PHOTO_KINDS.find((x) => x.key === k)?.label ?? k;

export const photosOf = (photos: BookingPhoto[], bookingId: string) => photos.filter((p) => p.booking_id === bookingId);

// Lets the user take or choose a photo (square = crop to 1:1, for profile
// photos). Resolves to null when cancelled. If camera access was turned off,
// offers to open Settings instead. The photo library needs no permission:
// the system picker only hands over the photo the user taps.
export async function pickPhoto(source: 'camera' | 'library', opts: { square?: boolean } = {}) {
  const options: ImagePicker.ImagePickerOptions = opts.square
    ? { mediaTypes: ['images'], quality: 0.5, allowsEditing: true, aspect: [1, 1] }
    : { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
  if (source === 'camera') {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        const open = await confirmAction(t('Camera access is off'), t('Allow camera access in Settings to take photos.'), t('Open Settings'));
        if (open) await Linking.openSettings();
        return null;
      }
    }
    const shot = await ImagePicker.launchCameraAsync(options);
    return shot.canceled || !shot.assets?.length ? null : shot.assets[0];
  }
  const picked = await ImagePicker.launchImageLibraryAsync(options);
  return picked.canceled || !picked.assets?.length ? null : picked.assets[0];
}

// Uploads a picked photo to <folder>/<random file> in a bucket; returns its path.
export async function uploadPhoto(bucket: string, folder: string, asset: ImagePicker.ImagePickerAsset) {
  const type = asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  if (asset.fileSize && asset.fileSize > MAX_BYTES) throw new Error(t('That photo is too large. Choose one under 5 MB.'));

  const body = await (await fetch(asset.uri)).arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new Error(t('That photo is too large. Choose one under 5 MB.'));
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: type, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

// Uploads a picked photo and records it on the job.
export async function addJobPhoto(bookingId: string, asset: ImagePicker.ImagePickerAsset, details: { kind: PhotoKind; caption: string; itemId: string | null }) {
  const path = await uploadPhoto(BUCKET, bookingId, asset);
  const { error } = await supabase.from('booking_photos').insert({ booking_id: bookingId, path, kind: details.kind, caption: details.caption.trim(), item_id: details.itemId });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
}

// Sends a chat message with a photo (and optional text) on a booking.
export async function sendChatPhoto(bookingId: string, asset: ImagePicker.ImagePickerAsset, body: string) {
  const path = await uploadPhoto(CHAT_BUCKET, bookingId, asset);
  const { data, error } = await supabase.from('booking_messages').insert({ booking_id: bookingId, body, image_path: path }).select().single();
  if (error) {
    await supabase.storage.from(CHAT_BUCKET).remove([path]);
    throw new Error(error.message);
  }
  return data as Message;
}

// Motorcycle photos: the private "bike-photos" bucket, <owner id>/<file>.
// Readable by whoever can read the motorcycle (owner, staff, assigned mechanic).
export const BIKE_BUCKET = 'bike-photos';

export const uploadBikePhoto = (ownerId: string, asset: ImagePicker.ImagePickerAsset) => uploadPhoto(BIKE_BUCKET, ownerId, asset);

// Removes stored bike photos that are no longer used (best effort).
export async function dropBikePhoto(path: string | null | undefined) {
  if (!path) return;
  await supabase.storage.from(BIKE_BUCKET).remove([path]);
  signed.delete(`${BIKE_BUCKET}:${path}`);
}

export async function removeJobPhoto(photo: BookingPhoto) {
  const { error } = await supabase.from('booking_photos').delete().eq('id', photo.id);
  if (error) throw new Error(error.message);
  await supabase.storage.from(BUCKET).remove([photo.path]);
  signed.delete(`${BUCKET}:${photo.path}`);
}

// Signed URLs ("bucket:path" -> url), shared by every screen and renewed a few
// minutes before they run out.
const signed = new Map<string, { url: string; until: number }>();
const fresh = (bucket: string, path: string) => {
  const hit = signed.get(`${bucket}:${path}`);
  return hit && hit.until > Date.now() ? hit.url : '';
};

// path -> signed URL for the given photos ('' while loading or on failure).
// The loaded URLs live in state so screens re-render when they arrive.
export function usePhotoUrls(paths: string[], bucket = BUCKET): Record<string, string> {
  const key = paths.join('|');
  const [loaded, setLoaded] = useState<Record<string, string>>({});

  useEffect(() => {
    const all = key ? key.split('|') : [];
    const missing = all.filter((p) => !fresh(bucket, p));
    let active = true;
    const publish = () => {
      if (active) setLoaded(Object.fromEntries(all.map((p) => [p, fresh(bucket, p)])));
    };
    if (missing.length === 0) {
      // Already signed (cached from another screen): show them right away.
      Promise.resolve().then(publish);
    } else {
      supabase.storage
        .from(bucket)
        .createSignedUrls(missing, URL_SECONDS)
        .then(({ data }) => {
          const until = Date.now() + (URL_SECONDS - 300) * 1000;
          data?.forEach((d) => {
            if (d.path && d.signedUrl) signed.set(`${bucket}:${d.path}`, { url: d.signedUrl, until });
          });
          publish();
        });
    }
    return () => {
      active = false;
    };
  }, [key, bucket]);

  return loaded;
}
