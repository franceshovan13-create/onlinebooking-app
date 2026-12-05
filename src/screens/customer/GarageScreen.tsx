import { useState } from 'react';
import { Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { SERVICE_INTERVAL_KM } from '../../lib/constants';
import { digitsOnly } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Motorcycle } from '../../lib/types';
import { BikeCard } from '../../ui/BikeCard';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { styles } from '../../ui/styles';
import { TextField } from '../../ui/TextField';
import { spacing } from '../../ui/theme';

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
    if (model.length < 2) return say('error', 'Enter the motorcycle model.');
    if (plate.length < 3) return say('error', 'Enter the plate number.');
    setWorking(true);
    const { error } = await supabase.from('motorcycles').update({ model, plate }).eq('id', editing.id);
    setWorking(false);
    if (error) return say('error', error.code === '23505' ? 'That plate number is already registered.' : error.message);
    setEditing(null);
    say('ok', 'Motorcycle updated.');
    await sync();
  };

  const removeBike = async (bike: Motorcycle) => {
    if (working) return;
    const sure = await confirmAction('Remove this motorcycle?', `${bike.model} (${bike.plate}) will be removed from your garage.`, 'Remove', true);
    if (!sure) return;
    setWorking(true);
    const { error, count } = await supabase.from('motorcycles').delete({ count: 'exact' }).eq('id', bike.id);
    setWorking(false);
    if (error) return say('error', error.message);
    if (!count) return say('error', 'This motorcycle has bookings, so it is kept for your service history.');
    say('ok', 'Motorcycle removed.');
    await sync();
  };

  const addBike = async () => {
    if (working) return;
    const model = bikeModel.trim();
    const plate = bikePlate.trim().toUpperCase();
    if (model.length < 2) return say('error', 'Enter the motorcycle model.');
    if (plate.length < 3) return say('error', 'Enter the plate number.');
    if (!bikeOdo) return say('error', 'Enter the current odometer reading.');
    const odo = parseInt(bikeOdo, 10);

    setWorking(true);
    const { error } = await supabase
      .from('motorcycles')
      .insert({ model, plate, odometer: odo, next_service_km: odo + SERVICE_INTERVAL_KM });
    setWorking(false);

    if (error) {
      say('error', error.code === '23505' ? 'That plate number is already registered.' : error.message);
      return;
    }
    setBikeModel('');
    setBikePlate('');
    setBikeOdo('');
    say('ok', 'Motorcycle added.');
    await sync();
  };

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>My garage</Text>
      <Text style={styles.screenSubDescription}>Register your motorcycles to book services for them.</Text>

      {bikes.map((bike) =>
        editing?.id === bike.id ? (
          <Card key={bike.id}>
            <Text style={styles.sectionTitle}>Edit motorcycle</Text>
            <TextField label="Model" value={editing.model} onChangeText={(t) => setEditing({ ...editing, model: t })} maxLength={60} />
            <TextField
              label="Plate number"
              value={editing.plate}
              onChangeText={(t) => setEditing({ ...editing, plate: t })}
              autoCapitalize="characters"
              maxLength={15}
            />
            <Text style={styles.helperText}>The odometer is updated by the shop after each service.</Text>
            <ButtonRow style={{ marginTop: 0 }}>
              <Button title="Save" disabled={working} onPress={saveEdit} />
              <Button title="Cancel" variant="outline" onPress={() => setEditing(null)} />
            </ButtonRow>
          </Card>
        ) : (
          <BikeCard key={bike.id} bike={bike}>
            <ButtonRow>
              <Button
                title="Edit details"
                variant="outline"
                icon="create-outline"
                disabled={working}
                onPress={() => setEditing({ id: bike.id, model: bike.model, plate: bike.plate })}
              />
              {!hasBookings(bike.id) && <Button title="Remove" variant="dangerOutline" icon="trash-outline" disabled={working} onPress={() => removeBike(bike)} />}
            </ButtonRow>
          </BikeCard>
        )
      )}

      <Card style={{ marginTop: spacing.sm }}>
        <Text style={styles.sectionTitle}>Add a motorcycle</Text>
        <TextField label="Model" placeholder="e.g. 2022 Yamaha MT-07" value={bikeModel} onChangeText={setBikeModel} maxLength={60} />
        <TextField label="Plate number" placeholder="e.g. ABC 1234" value={bikePlate} onChangeText={setBikePlate} autoCapitalize="characters" maxLength={15} />
        <TextField
          label="Current odometer (km)"
          placeholder="e.g. 14820"
          value={bikeOdo}
          onChangeText={(t) => setBikeOdo(digitsOnly(t).slice(0, 7))}
          keyboardType="numeric"
        />
        <Button title="Save motorcycle" size="md" block loading={working} onPress={addBike} />
      </Card>
    </View>
  );
}
