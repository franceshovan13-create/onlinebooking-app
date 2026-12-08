import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { SERVICE_INTERVAL_KM } from '../../lib/constants';
import { digitsOnly } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Motorcycle } from '../../lib/types';
import { BikeCard } from '../../ui/BikeCard';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Section } from '../../ui/Section';
import { TextField } from '../../ui/TextField';
import { spacing, type } from '../../ui/theme';
import { t } from '../../lib/i18n';

// Customer tab: Garage (register motorcycles)
export function GarageScreen({ ctx }: { ctx: AppCtx }) {
  const { bikes, bookings, say, sync } = ctx;

  const [bikeModel, setBikeModel] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [bikeOdo, setBikeOdo] = useState('');
  const [working, setWorking] = useState(false);
  const [editing, setEditing] = useState<{ id: string; model: string; plate: string } | null>(null);

  const hasBookings = (bikeId: string) => bookings.some((b) => b.motorcycle_id === bikeId);

  const saveEdit = async () => {
    if (!editing || working) return;
    const model = editing.model.trim();
    const plate = editing.plate.trim().toUpperCase();
    if (model.length < 2) return say('error', t('Enter the motorcycle model.'));
    if (plate.length < 3) return say('error', t('Enter the plate number.'));
    setWorking(true);
    const { error } = await supabase.from('motorcycles').update({ model, plate }).eq('id', editing.id);
    setWorking(false);
    if (error) return say('error', error.code === '23505' ? t('That plate number is already registered.') : error.message);
    setEditing(null);
    say('ok', t('Motorcycle updated.'));
    await sync();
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
    const { error } = await supabase
      .from('motorcycles')
      .insert({ model, plate, odometer: odo, next_service_km: odo + SERVICE_INTERVAL_KM });
    setWorking(false);

    if (error) {
      say('error', error.code === '23505' ? t('That plate number is already registered.') : error.message);
      return;
    }
    setBikeModel('');
    setBikePlate('');
    setBikeOdo('');
    say('ok', t('Motorcycle added.'));
    await sync();
  };

  return (
    <View>
      <ScreenHeader title={t('My garage')} subtitle={t('Register your motorcycles to book services for them.')} />

      {bikes.map((bike) =>
        editing?.id === bike.id ? (
          <Card key={bike.id}>
            <Text style={g.cardTitle}>{t('Edit motorcycle')}</Text>
            <TextField label={t('Model')} value={editing.model} onChangeText={(t) => setEditing({ ...editing, model: t })} maxLength={60} />
            <TextField
              label={t('Plate number')}
              value={editing.plate}
              onChangeText={(t) => setEditing({ ...editing, plate: t })}
              autoCapitalize="characters"
              maxLength={15}
            />
            <Text style={g.helper}>{t('Update the odometer from the Home screen. The shop also records it after each service.')}</Text>
            <ButtonRow style={{ marginTop: 0 }}>
              <Button title={t('Save')} disabled={working} onPress={saveEdit} />
              <Button title={t('Cancel')} variant="outline" onPress={() => setEditing(null)} />
            </ButtonRow>
          </Card>
        ) : (
          <BikeCard key={bike.id} bike={bike}>
            <ButtonRow>
              <Button
                title={t('Edit details')}
                variant="outline"
                icon="create-outline"
                disabled={working}
                onPress={() => setEditing({ id: bike.id, model: bike.model, plate: bike.plate })}
              />
              {!hasBookings(bike.id) && <Button title={t('Remove')} variant="dangerOutline" icon="trash-outline" disabled={working} onPress={() => removeBike(bike)} />}
            </ButtonRow>
          </BikeCard>
        )
      )}

      <Section title={t('Add a motorcycle')} style={{ marginTop: spacing.sm }}>
      <Card>
        <TextField label={t('Model')} placeholder={t('e.g. 2022 Yamaha MT-07')} value={bikeModel} onChangeText={setBikeModel} maxLength={60} />
        <TextField label={t('Plate number')} placeholder={t('e.g. ABC 1234')} value={bikePlate} onChangeText={setBikePlate} autoCapitalize="characters" maxLength={15} />
        <TextField
          label={t('Current odometer (km)')}
          placeholder={t('e.g. 14820')}
          value={bikeOdo}
          onChangeText={(t) => setBikeOdo(digitsOnly(t).slice(0, 7))}
          keyboardType="numeric"
        />
        <Button title={t('Save motorcycle')} icon="add" size="md" block loading={working} onPress={addBike} />
      </Card>
      </Section>
    </View>
  );
}

const g = StyleSheet.create({
  cardTitle: { ...type.headline, marginBottom: spacing.md },
  helper: { ...type.caption, marginTop: -spacing.xs, marginBottom: spacing.xs },
});
