import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '../lib/confirm';
import { fmtDateTime } from '../lib/format';
import { t } from '../lib/i18n';
import { addJobPhoto, PHOTO_KINDS, photoKindLabel, pickPhoto, removeJobPhoto, usePhotoUrls } from '../lib/photos';
import { itemLabel } from '../lib/receipt';
import type { AppCtx, Booking, BookingItem, BookingPhoto, PhotoKind } from '../lib/types';
import { Banner } from './Banner';
import { Button, ButtonRow } from './Button';
import { Chip } from './Chip';
import { IconButton } from './IconButton';
import { riseIn } from './motion';
import { TextField } from './TextField';
import { colors, radius, spacing, type } from './theme';

const THUMB = 76;
const MAX_PHOTOS = 12;

// A row of photo thumbnails; tapping one opens it full screen.
export function PhotoStrip({ photos, canEdit, ctx, size = THUMB }: { photos: BookingPhoto[]; canEdit?: boolean; ctx: AppCtx; size?: number }) {
  const urls = usePhotoUrls(photos.map((p) => p.path));
  const [openId, setOpenId] = useState<string | null>(null);
  const open = photos.find((p) => p.id === openId) ?? null;
  if (photos.length === 0) return null;

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}>
        {photos.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setOpenId(p.id)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${t(photoKindLabel(p.kind))}${p.caption ? `: ${p.caption}` : ''}. ${t('Open photo')}`}
            style={({ pressed }) => [s.thumb, { width: size, height: size }, pressed && { opacity: 0.8 }]}
          >
            {urls[p.path] ? (
              <Image source={{ uri: urls[p.path], cacheKey: p.path }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
            ) : (
              <View style={[StyleSheet.absoluteFill, s.loading]} />
            )}
            <View style={s.kindTag}>
              <Text style={s.kindText}>{t(photoKindLabel(p.kind))}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {open && <PhotoViewer photo={open} url={urls[open.path] ?? ''} canEdit={!!canEdit} ctx={ctx} onClose={() => setOpenId(null)} />}
    </>
  );
}

function PhotoViewer({ photo, url, canEdit, ctx, onClose }: { photo: BookingPhoto; url: string; canEdit: boolean; ctx: AppCtx; onClose: () => void }) {
  const [working, setWorking] = useState(false);
  const remove = async () => {
    const sure = await confirmAction('Remove this photo?', 'The customer will no longer see it. This cannot be undone.', 'Remove', true);
    if (!sure) return;
    setWorking(true);
    try {
      await removeJobPhoto(photo);
      onClose();
      await ctx.sync();
    } catch (e) {
      ctx.say('error', e instanceof Error ? e.message : String(e));
      setWorking(false);
    }
  };

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} transparent={false}>
      <SafeAreaView style={s.viewer}>
        <View style={s.viewerBar}>
          <IconButton icon="close" tone="soft" onPress={onClose} accessibilityLabel={t('Close')} />
          {canEdit && <Button title="Remove" icon="trash-outline" variant="danger" loading={working} onPress={remove} />}
        </View>
        <View style={s.viewerImage}>{!!url && <Image source={{ uri: url, cacheKey: photo.path }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={photo.caption || t(photoKindLabel(photo.kind))} />}</View>
        <View style={s.viewerFoot}>
          <Text style={s.viewerKind}>{t(photoKindLabel(photo.kind))}</Text>
          {!!photo.caption && <Text style={s.viewerCaption}>{photo.caption}</Text>}
          <Text style={s.viewerDate}>{fmtDateTime(photo.created_at)}</Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

// Staff and the assigned mechanic: the job's photos plus a way to add one
// (take a photo or pick one), optionally linked to a part / labour line.
export function JobPhotos({ booking, photos, items, ctx }: { booking: Booking; photos: BookingPhoto[]; items: BookingItem[]; ctx: AppCtx }) {
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<PhotoKind>(booking.status === 'Pending' ? 'before' : booking.status === 'Completed' ? 'after' : 'issue');
  const [caption, setCaption] = useState('');
  const [itemId, setItemId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const linkable = items.filter((i) => i.approval !== 'declined');
  const full = photos.length >= MAX_PHOTOS;

  const add = async (source: 'camera' | 'library') => {
    if (working) return;
    setError('');
    setWorking(true);
    try {
      const asset = await pickPhoto(source);
      if (asset) {
        await addJobPhoto(booking.id, asset, { kind, caption, itemId });
        setCaption('');
        setItemId(null);
        setAdding(false);
        ctx.say('ok', booking.customer_id ? 'Photo added. The customer can see it.' : 'Photo added.');
        await ctx.sync();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setWorking(false);
  };

  return (
    <View>
      {photos.length === 0 && !adding && <Text style={s.empty}>No photos yet. Show the customer what you found.</Text>}
      <PhotoStrip photos={photos} canEdit ctx={ctx} />

      {adding ? (
        <Animated.View entering={riseIn} style={s.form}>
          <View style={s.chips}>
            {PHOTO_KINDS.map((k) => (
              <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
            ))}
          </View>
          {linkable.length > 0 && (
            <>
              <Text style={s.label}>Show it with a part or labour item (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                {linkable.map((i) => (
                  <Chip key={i.id} label={itemLabel(i)} selected={itemId === i.id} onPress={() => setItemId(itemId === i.id ? null : i.id)} />
                ))}
              </ScrollView>
            </>
          )}
          <TextField placeholder="Caption, e.g. Worn rear brake pads" accessibilityLabel="Photo caption" value={caption} onChangeText={setCaption} maxLength={120} />
          {!!error && <Banner type="error" text={error} />}
          <ButtonRow style={{ marginTop: 0 }}>
            {Platform.OS !== 'web' && <Button title="Take photo" icon="camera-outline" loading={working} onPress={() => add('camera')} />}
            <Button title={Platform.OS === 'web' ? 'Choose photo' : 'Library'} icon="images-outline" variant="outline" disabled={working} onPress={() => add('library')} />
            <Button title="Cancel" variant="soft" disabled={working} onPress={() => setAdding(false)} />
          </ButtonRow>
        </Animated.View>
      ) : (
        <Button
          title={full ? `Photo limit reached (${MAX_PHOTOS})` : 'Add photo'}
          icon="camera-outline"
          variant="outline"
          disabled={full}
          onPress={() => setAdding(true)}
          style={{ marginTop: photos.length ? spacing.smd : 0 }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  strip: { gap: spacing.sm, paddingVertical: spacing.xs },
  thumb: { borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.line },
  loading: { backgroundColor: colors.soft },
  kindTag: { position: 'absolute', left: 4, bottom: 4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: radius.sm, backgroundColor: colors.backdrop },
  kindText: { ...type.caption, fontSize: 10, color: colors.onPrimary, fontWeight: '600' },
  empty: { ...type.subhead, marginBottom: spacing.sm },
  form: { gap: spacing.smd, marginTop: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  label: type.caption,
  viewer: { flex: 1, backgroundColor: colors.hero },
  viewerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  viewerImage: { flex: 1 },
  viewerFoot: { padding: spacing.mdl, gap: spacing.xs },
  viewerKind: { ...type.overline, color: colors.onPrimaryMuted },
  viewerCaption: { ...type.body, color: colors.onPrimary },
  viewerDate: { ...type.caption, color: colors.onPrimaryMuted },
});
