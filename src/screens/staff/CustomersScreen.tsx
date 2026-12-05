import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { digitsOnly, labelFromKey, peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Motorcycle, Profile } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { StatusBadge } from '../../ui/StatusBadge';
import { styles } from '../../ui/styles';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing } from '../../ui/theme';
import { HistoryDetail } from '../shared/HistoryDetail';

type BikeEdit = { model: string; plate: string; odometer: string; next: string };

// Staff tab: Customers & motorcycles. Find a customer by name, email or plate,
// see every motorcycle with its full service history, and correct records.
export function CustomersScreen({ ctx }: { ctx: AppCtx }) {
  const { people, bikes, bookings, profile: me, say, sync } = ctx;

  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ bikeId: string; form: BikeEdit } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const bikesOf = (personId: string) => bikes.filter((b) => b.owner_id === personId);
  const historyOf = (bikeId: string) =>
    bookings
      .filter((b) => b.motorcycle_id === bikeId)
      .sort((a, b) => `${b.service_date}${b.created_at}`.localeCompare(`${a.service_date}${a.created_at}`));

  const q = query.trim().toLowerCase();
  const list = people
    .filter((p) => p.id !== me.id && p.role !== 'staff')
    .filter(
      (p) =>
        !q ||
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        bikesOf(p.id).some((b) => b.plate.toLowerCase().replace(/\s/g, '').includes(q.replace(/\s/g, '')))
    );

  const run = async (fn: () => PromiseLike<{ error: { message: string; code?: string } | null }>, okText: string) => {
    if (working) return false;
    setWorking(true);
    const { error } = await fn();
    setWorking(false);
    if (error) {
      say('error', error.code === '23505' ? 'That plate number is already registered.' : error.message);
      return false;
    }
    say('ok', okText);
    await sync();
    return true;
  };

  const changeRole = async (p: Profile) => {
    const next = p.role === 'mechanic' ? 'customer' : 'mechanic';
    const sure = await confirmAction(
      next === 'mechanic' ? 'Make this account a mechanic?' : 'Make this account a customer?',
      next === 'mechanic'
        ? `${p.full_name} will see the jobs you assign to them and can update their progress.`
        : `${p.full_name} will no longer see assigned jobs.`,
      'Confirm'
    );
    if (!sure) return;
    await run(() => supabase.rpc('set_user_role', { target: p.id, new_role: next }), `${p.full_name} is now a ${next}.`);
  };

  const startEdit = (bike: Motorcycle) =>
    setEditing({ bikeId: bike.id, form: { model: bike.model, plate: bike.plate, odometer: String(bike.odometer), next: String(bike.next_service_km) } });

  const saveBike = async () => {
    if (!editing) return;
    const { model, plate, odometer, next } = editing.form;
    const m = model.trim();
    const p = plate.trim().toUpperCase();
    if (m.length < 2) return say('error', 'Enter the motorcycle model.');
    if (p.length < 3) return say('error', 'Enter the plate number.');
    if (!odometer || !next) return say('error', 'Enter the odometer and next service readings.');
    const ok = await run(
      () =>
        supabase
          .from('motorcycles')
          .update({ model: m, plate: p, odometer: parseInt(odometer, 10), next_service_km: parseInt(next, 10) })
          .eq('id', editing.bikeId),
      'Motorcycle updated.'
    );
    if (ok) setEditing(null);
  };

  const setForm = (patch: Partial<BikeEdit>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const detail: Booking | null = detailId ? (bookings.find((b) => b.id === detailId) ?? null) : null;

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>Customers</Text>
      <Text style={styles.screenSubDescription}>Search by name, email or plate number to see a customer&apos;s motorcycles and service history.</Text>

      <View style={c.searchBox}>
        <Ionicons name="search" size={18} color={colors.hint} />
        <TextInput
          style={c.searchInput}
          placeholder="Name, email or plate"
          placeholderTextColor={colors.hint}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {!!query && (
          <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.hint} />
          </TouchableOpacity>
        )}
      </View>

      {list.length === 0 && <EmptyState title={q ? 'No matches' : 'No customers yet'} text={q ? 'Try another name, email or plate.' : 'Customers appear here after they sign up.'} />}

      {list.map((p) => {
        const theirBikes = bikesOf(p.id);
        const open = openId === p.id;
        return (
          <Card key={p.id}>
            <TouchableOpacity onPress={() => setOpenId(open ? null : p.id)} accessibilityState={{ expanded: open }}>
              <View style={styles.rowBetween}>
                <Text style={styles.trackingHeroBike}>{p.full_name}</Text>
                {p.role === 'mechanic' && (
                  <View style={styles.badgeContainer}>
                    <Text style={styles.activeBadgeText}>MECHANIC</Text>
                  </View>
                )}
              </View>
              <Text style={styles.trackingHeroTask}>{p.email}</Text>
              <View style={[styles.rowBetween, { marginTop: 6 }]}>
                <Text style={styles.timestampText}>
                  {theirBikes.length} motorcycle{theirBikes.length === 1 ? '' : 's'}
                  {theirBikes.length > 0 ? ` · ${theirBikes.map((b) => b.plate).join(', ')}` : ''}
                </Text>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.sub} />
              </View>
            </TouchableOpacity>

            {open && (
              <View style={{ marginTop: 12 }}>
                {theirBikes.length === 0 && <Text style={styles.helperText}>No motorcycles registered.</Text>}

                {theirBikes.map((bike) => {
                  const history = historyOf(bike.id);
                  const isEditing = editing?.bikeId === bike.id;
                  return (
                    <View key={bike.id} style={c.bikeBox}>
                      <View style={styles.rowBetween}>
                        <Text style={c.bikeTitle}>
                          {bike.model} · {bike.plate}
                        </Text>
                        {!isEditing && (
                          <TouchableOpacity onPress={() => startEdit(bike)} disabled={working}>
                            <Text style={c.link}>Edit</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.timestampText}>
                        Odometer {bike.odometer.toLocaleString()} km · Next service {bike.next_service_km.toLocaleString()} km
                      </Text>

                      {isEditing && editing && (
                        <Card tone="muted">
                          <TextField label="Model" value={editing.form.model} onChangeText={(t) => setForm({ model: t })} maxLength={60} />
                          <TextField label="Plate number" value={editing.form.plate} onChangeText={(t) => setForm({ plate: t })} autoCapitalize="characters" maxLength={15} />
                          <TextField
                            label="Odometer (km)"
                            value={editing.form.odometer}
                            onChangeText={(t) => setForm({ odometer: digitsOnly(t).slice(0, 7) })}
                            keyboardType="numeric"
                          />
                          <TextField
                            label="Next service at (km)"
                            value={editing.form.next}
                            onChangeText={(t) => setForm({ next: digitsOnly(t).slice(0, 7) })}
                            keyboardType="numeric"
                          />
                          <ButtonRow style={{ marginTop: 0 }}>
                            <Button title="Save" disabled={working} onPress={saveBike} />
                            <Button title="Cancel" variant="outline" onPress={() => setEditing(null)} />
                          </ButtonRow>
                        </Card>
                      )}

                      <Text style={[styles.inputLabel, { marginTop: spacing.smd }]}>Service history</Text>
                      {history.length === 0 && <Text style={styles.helperText}>No bookings yet.</Text>}
                      {history.map((h) => (
                        <TouchableOpacity key={h.id} style={c.historyRow} onPress={() => setDetailId(h.id)}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={c.historyTitle}>{h.service_title}</Text>
                            <Text style={styles.timestampText}>
                              {labelFromKey(h.service_date)} · {h.ticket}
                              {h.status === 'Completed' ? ` · ${peso(h.final_price ?? h.price)}` : ''}
                            </Text>
                          </View>
                          <StatusBadge status={h.status} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  );
                })}

                <Button
                  title={p.role === 'mechanic' ? 'Change back to customer' : 'Make this account a mechanic'}
                  variant="soft"
                  icon={p.role === 'mechanic' ? 'person-outline' : 'construct-outline'}
                  block
                  disabled={working}
                  onPress={() => changeRole(p)}
                  style={{ marginTop: spacing.sm }}
                />
              </View>
            )}
          </Card>
        );
      })}

      <HistoryDetail booking={detail} ctx={ctx} onClose={() => setDetailId(null)} />
    </View>
  );
}

const c = StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.full, paddingHorizontal: spacing.md - 2, marginBottom: spacing.md },
  searchInput: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, fontSize: 14, color: colors.ink },
  bikeBox: { borderTopWidth: 1, borderTopColor: colors.soft, paddingTop: 12, marginTop: 4, marginBottom: 8 },
  bikeTitle: { fontSize: 14, fontWeight: '800', color: colors.ink, flex: 1, marginRight: 8 },
  link: { fontSize: 13, fontWeight: '800', color: colors.ink },
  historyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.soft },
  historyTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
});
