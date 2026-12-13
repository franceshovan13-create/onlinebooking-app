import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import type { ImagePickerAsset } from 'expo-image-picker';
import { confirmAction } from '../../lib/confirm';
import { SERVICE_INTERVAL_KM } from '../../lib/constants';
import { digitsOnly } from '../../lib/format';
import { dropIssuePhotosOf, issuesOf } from '../../lib/issues';
import { dropBikePhoto, pickPhoto, uploadBikePhoto } from '../../lib/photos';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Motorcycle } from '../../lib/types';
import { BikeCard, BikePhoto } from '../../ui/BikeCard';
import { BikeIssues } from '../../ui/BikeIssues';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { riseIn, stepBack, stepForward } from '../../ui/motion';
import { usePhotoSource } from '../../ui/PhotoSource';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Section } from '../../ui/Section';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, type } from '../../ui/theme';
import { t } from '../../lib/i18n';

// A photo change waiting for Save: a newly picked photo, or the old one removed.
type PhotoDraft = { asset: ImagePickerAsset | null; removed: boolean };
const NO_CHANGE: PhotoDraft = { asset: null, removed: false };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Customer tab: Garage. The list of motorcycles (plus "Add a motorcycle");
// tapping one opens its details: the card, Edit, and current issues & notes.
export function GarageScreen({ ctx }: { ctx: AppCtx }) {
  const { bikes, bookings, issues, profile, say, sync } = ctx;
  const photoSource = usePhotoSource();

  const [bikeModel, setBikeModel] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [bikeOdo, setBikeOdo] = useState('');
  const [newPhoto, setNewPhoto] = useState<PhotoDraft>(NO_CHANGE);
  const [working, setWorking] = useState(false);
  const [editing, setEditing] = useState<{ id: string; model: string; plate: string; photo: PhotoDraft } | null>(null);
  // The motorcycle whose details are open (null = the list).
  const [openId, setOpenId] = useState<string | null>(null);
  const [cameBack, setCameBack] = useState(false); // the list slides back in after closing details
  const openBike = openId ? bikes.find((b) => b.id === openId) : undefined;
  const openDetails = (id: string | null) => {
    setEditing(null);
    setOpenId(id);
    setCameBack(id === null);
    ctx.scrollTop();
  };

  const hasBookings = (bikeId: string) => bookings.some((b) => b.motorcycle_id === bikeId);
  const startEdit = (bike: Motorcycle) => setEditing({ id: bike.id, model: bike.model, plate: bike.plate, photo: NO_CHANGE });

  // Take / choose / remove a photo; hands the resulting draft to `apply`.
  const choosePhoto = async (hasPhoto: boolean, apply: (d: PhotoDraft) => void) => {
    const choice = await photoSource.ask(t('Motorcycle photo'), hasPhoto);
    if (!choice) return;
    if (choice === 'remove') return apply({ asset: null, removed: true });
    try {
      const asset = await pickPhoto(choice);
      if (asset) apply({ asset, removed: false });
    } catch (e) {
      say('error', errorText(e));
    }
  };

  const saveEdit = async () => {
    if (!editing || working) return;
    const bike = bikes.find((b) => b.id === editing.id);
    const model = editing.model.trim();
    const plate = editing.plate.trim().toUpperCase();
    if (!bike) return setEditing(null);
    if (model.length < 2) return say('error', t('Enter the motorcycle model.'));
    if (plate.length < 3) return say('error', t('Enter the plate number.'));
    setWorking(true);
    try {
      const oldPath = bike.photo_path || '';
      let photoPath = oldPath;
      if (editing.photo.asset) photoPath = await uploadBikePhoto(bike.owner_id, editing.photo.asset);
      else if (editing.photo.removed) photoPath = '';

      const changes: Partial<Motorcycle> = { model, plate };
      if (photoPath !== oldPath) changes.photo_path = photoPath;
      const { error } = await supabase.from('motorcycles').update(changes).eq('id', editing.id);
      if (error) {
        if (photoPath !== oldPath) await dropBikePhoto(photoPath);
        throw new Error(error.code === '23505' ? t('That plate number is already registered.') : error.message);
      }
      if (photoPath !== oldPath) await dropBikePhoto(oldPath);
      setEditing(null);
      say('ok', t('Motorcycle updated.'));
      await sync();
    } catch (e) {
      say('error', errorText(e));
    }
    setWorking(false);
  };

  const removeBike = async (bike: Motorcycle) => {
    if (working) return;
    const sure = await confirmAction(t('Remove this motorcycle?'), t('{bike} will be removed from your garage.', { bike: `${bike.model} (${bike.plate})` }), t('Remove'), true);
    if (!sure) return;
    setWorking(true);
    const { error, count } = await supabase.from('motorcycles').delete({ count: 'exact' }).eq('id', bike.id);
    setWorking(false);
    if (error) return say('error', error.message);
    if (!count) return say('error', t('This motorcycle has bookings, so it is kept for your service history.'));
    await dropBikePhoto(bike.photo_path);
    await dropIssuePhotosOf(issuesOf(issues, bike.id), profile.id);
    setEditing(null);
    setOpenId(null);
    say('ok', t('Motorcycle removed.'));
    await sync();
  };

  const addBike = async () => {
    if (working) return;
    const model = bikeModel.trim();
    const plate = bikePlate.trim().toUpperCase();
    if (model.length < 2) return say('error', t('Enter the motorcycle model.'));
    if (plate.length < 3) return say('error', t('Enter the plate number.'));
    if (!bikeOdo) return say('error', t('Enter the current odometer reading.'));
    const odo = parseInt(bikeOdo, 10);

    setWorking(true);
    try {
      // The photo goes up first so the new row can point at it.
      const photoPath = newPhoto.asset ? await uploadBikePhoto(profile.id, newPhoto.asset) : '';
      const row = { model, plate, odometer: odo, next_service_km: odo + SERVICE_INTERVAL_KM, ...(photoPath ? { photo_path: photoPath } : {}) };
      const { error } = await supabase.from('motorcycles').insert(row);
      if (error) {
        await dropBikePhoto(photoPath);
        throw new Error(error.code === '23505' ? t('That plate number is already registered.') : error.message);
      }
      setBikeModel('');
      setBikePlate('');
      setBikeOdo('');
      setNewPhoto(NO_CHANGE);
      say('ok', t('Motorcycle added.'));
      await sync();
    } catch (e) {
      say('error', errorText(e));
    }
    setWorking(false);
  };

  if (openBike) {
    const isEditing = editing?.id === openBike.id;
    return (
      <Animated.View key={`bike-${openBike.id}`} entering={stepForward}>
        <Pressable onPress={() => openDetails(null)} style={g.back} accessibilityRole="button" accessibilityLabel={t('Back to my garage')} hitSlop={6}>
          {({ pressed }) => (
            <>
              <Ionicons name="chevron-back" size={18} color={colors.accentInk} />
              <Text style={[g.backText, pressed && { opacity: 0.6 }]}>{t('My garage')}</Text>
            </>
          )}
        </Pressable>
        <ScreenHeader title={openBike.model} subtitle={t('Motorcycle details')} />

        {isEditing ? (
          <Animated.View entering={riseIn}>
            <Card style={{ marginBottom: spacing.md }}>
              <Text style={g.cardTitle}>{t('Edit motorcycle')}</Text>
              <PhotoField
                path={editing.photo.removed ? '' : openBike.photo_path}
                draft={editing.photo}
                disabled={working}
                onPress={(hasPhoto) => choosePhoto(hasPhoto, (photo) => setEditing((e) => e && { ...e, photo }))}
              />
              <TextField label={t('Model')} value={editing.model} onChangeText={(v) => setEditing({ ...editing, model: v })} maxLength={60} />
              <TextField label={t('Plate number')} value={editing.plate} onChangeText={(v) => setEditing({ ...editing, plate: v })} autoCapitalize="characters" maxLength={15} />
              <Text style={g.helper}>{t('Update the odometer from the Home screen. The shop also records it after each service.')}</Text>
              <ButtonRow style={{ marginTop: 0 }}>
                <Button title={t('Save')} loading={working} onPress={saveEdit} />
                <Button title={t('Cancel')} variant="outline" disabled={working} onPress={() => setEditing(null)} />
                {!hasBookings(openBike.id) && <Button title={t('Remove')} variant="dangerOutline" icon="trash-outline" disabled={working} onPress={() => removeBike(openBike)} />}
              </ButtonRow>
            </Card>
          </Animated.View>
        ) : (
          <BikeCard bike={openBike}>
            <ButtonRow style={{ marginTop: spacing.smd }}>
              <Button title={t('Edit details')} icon="create-outline" variant="outline" disabled={working} onPress={() => startEdit(openBike)} />
            </ButtonRow>
          </BikeCard>
        )}

        <BikeIssues bike={openBike} ctx={ctx} />
        {photoSource.sheet}
      </Animated.View>
    );
  }

  return (
    <Animated.View key="garage-list" entering={cameBack ? stepBack : undefined}>
      <ScreenHeader title={t('My garage')} subtitle={t('Register your motorcycles to book services for them.')} />

      {bikes.map((bike) => {
        const open = issuesOf(issues, bike.id).filter((i) => i.status === 'open').length;
        return (
          <BikeCard key={bike.id} bike={bike} onPress={working ? undefined : () => openDetails(bike.id)} pressLabel={t('Open {bike}', { bike: `${bike.model} (${bike.plate})` })}>
            <View style={[g.issuePill, open === 0 && g.issuePillOk]}>
              <Ionicons name={open ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={15} color={open ? colors.warning : colors.successInk} />
              <Text style={[g.issuePillText, { color: open ? colors.warning : colors.successInk }]}>
                {open === 0 ? t('No open issues') : open === 1 ? t('1 issue needs attention') : t('{n} issues need attention', { n: open })}
              </Text>
            </View>
          </BikeCard>
        );
      })}
      {bikes.length > 0 && <Text style={g.tapHint}>{t('Tap a motorcycle to see its issues, edit it or change its photo.')}</Text>}

      <Section title={t('Add a motorcycle')} style={{ marginTop: spacing.sm }}>
        <Card>
          <PhotoField draft={newPhoto} disabled={working} onPress={(hasPhoto) => choosePhoto(hasPhoto, setNewPhoto)} />
          <TextField label={t('Model')} placeholder={t('e.g. 2022 Yamaha MT-07')} value={bikeModel} onChangeText={setBikeModel} maxLength={60} />
          <TextField label={t('Plate number')} placeholder={t('e.g. ABC 1234')} value={bikePlate} onChangeText={setBikePlate} autoCapitalize="characters" maxLength={15} />
          <TextField
            label={t('Current odometer (km)')}
            placeholder={t('e.g. 14820')}
            value={bikeOdo}
            onChangeText={(v) => setBikeOdo(digitsOnly(v).slice(0, 7))}
            keyboardType="numeric"
          />
          <Button title={t('Save motorcycle')} icon="add" size="md" block loading={working} onPress={addBike} />
        </Card>
      </Section>

      {photoSource.sheet}
    </Animated.View>
  );
}

// Photo preview (stored photo, the newly picked one, or the icon) with a button
// to add, change or remove it. Changes are saved with the form.
function PhotoField({ path, draft, disabled, onPress }: { path?: string; draft: PhotoDraft; disabled: boolean; onPress: (hasPhoto: boolean) => void }) {
  const hasPhoto = !!draft.asset || !!path;
  return (
    <View style={g.photoRow}>
      <BikePhoto path={path} localUri={draft.asset?.uri} style={g.photo} />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text style={g.photoLabel}>{t('Photo (optional)')}</Text>
        <Button
          title={hasPhoto ? t('Change photo') : t('Add photo')}
          icon={hasPhoto ? 'swap-horizontal-outline' : 'camera-outline'}
          variant="outline"
          disabled={disabled}
          onPress={() => onPress(hasPhoto)}
          style={{ alignSelf: 'flex-start' }}
        />
      </View>
    </View>
  );
}

const g = StyleSheet.create({
  cardTitle: { ...type.headline, marginBottom: spacing.md },
  helper: { ...type.caption, marginTop: -spacing.xs, marginBottom: spacing.xs },
  tapHint: { ...type.caption, textAlign: 'center', marginTop: -spacing.xs, marginBottom: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  photo: { width: 112, aspectRatio: 4 / 3 },
  photoLabel: { ...type.label },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', paddingVertical: spacing.xs, marginBottom: spacing.xs },
  backText: { ...type.label, color: colors.accentInk },
  issuePill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', marginTop: spacing.smd, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.full, backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningLine },
  issuePillOk: { backgroundColor: colors.successSoft, borderColor: colors.successLine },
  issuePillText: { ...type.caption, fontWeight: '600' },
});
