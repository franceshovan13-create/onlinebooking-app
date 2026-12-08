import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../../lib/confirm';
import { digitsOnly, formatPhone, labelFromKey, peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Motorcycle, Profile } from '../../lib/types';
import { Avatar } from '../../ui/Avatar';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { StatusBadge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, type } from '../../ui/theme';
import { HistoryDetail } from '../shared/HistoryDetail';

type BikeEdit = { model: string; plate: string; odometer: string; next: string };

// Staff tab: Customers & motorcycles. Find a customer by name, email, phone or plate,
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
        (!!digitsOnly(q) && p.phone.includes(digitsOnly(q))) ||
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
      <ScreenHeader title="Customers" subtitle="Find a customer by name, email, mobile or plate number." />

      <TextField
        icon="search"
        placeholder="Name, email, mobile or plate"
        accessibilityLabel="Search customers"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />

      {list.length === 0 && (
        <EmptyState
          icon={q ? 'search-outline' : 'people-outline'}
          title={q ? 'No matches' : 'No customers yet'}
          text={q ? 'Try another name, email, mobile or plate.' : 'Customers appear here after they sign up.'}
        />
      )}

      {list.map((p) => {
        const theirBikes = bikesOf(p.id);
        const open = openId === p.id;
        return (
          <Card key={p.id} style={c.card}>
            <Pressable
              onPress={() => setOpenId(open ? null : p.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              style={({ pressed }) => [c.personRow, pressed && { backgroundColor: colors.pressed }]}
            >
              <Avatar name={p.full_name} path={p.avatar_path} size={40} />
              <View style={{ flex: 1 }}>
                <View style={c.nameRow}>
                  <Text style={c.name} numberOfLines={1}>
                    {p.full_name}
                  </Text>
                  {p.role === 'mechanic' && (
                    <View style={c.roleTag}>
                      <Text style={c.roleText}>Mechanic</Text>
                    </View>
                  )}
                </View>
                <Text style={c.email} numberOfLines={1}>
                  {p.phone ? `${formatPhone(p.phone)} · ${p.email}` : p.email}
                </Text>
                <Text style={c.bikes} numberOfLines={1}>
                  {theirBikes.length === 0 ? 'No motorcycles' : theirBikes.map((b) => b.plate).join(' · ')}
                </Text>
              </View>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.hint} />
            </Pressable>

            {open && (
              <View style={c.expanded}>
                <View style={c.contact}>
                  <View style={{ flex: 1 }}>
                    <Text style={c.contactLabel}>Contact</Text>
                    <Text style={c.contactText}>{p.phone ? formatPhone(p.phone) : 'No mobile number'}</Text>
                    <Text style={c.helper}>{p.address || 'No address'}</Text>
                  </View>
                  {!!p.phone && (
                    <Button title="Call" variant="outline" size="sm" icon="call-outline" onPress={() => Linking.openURL(`tel:${p.phone}`)} />
                  )}
                </View>
                {theirBikes.length === 0 && <Text style={c.helper}>No motorcycles registered.</Text>}

                {theirBikes.map((bike) => {
                  const history = historyOf(bike.id);
                  const isEditing = editing?.bikeId === bike.id;
                  return (
                    <View key={bike.id} style={c.bikeBox}>
                      <View style={c.bikeHead}>
                        <View style={{ flex: 1 }}>
                          <Text style={c.bikeTitle}>{bike.model}</Text>
                          <Text style={c.bikeMeta}>
                            {bike.plate} · {bike.odometer.toLocaleString()} km · next service {bike.next_service_km.toLocaleString()} km
                          </Text>
                        </View>
                        {!isEditing && (
                          <Pressable onPress={() => startEdit(bike)} disabled={working} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Edit ${bike.model}`}>
                            <Text style={c.link}>Edit</Text>
                          </Pressable>
                        )}
                      </View>

                      {isEditing && editing && (
                        <Card tone="muted">
                          <TextField label="Model" value={editing.form.model} onChangeText={(t) => setForm({ model: t })} maxLength={60} />
                          <TextField label="Plate number" value={editing.form.plate} onChangeText={(t) => setForm({ plate: t })} autoCapitalize="characters" maxLength={15} />
                          <View style={c.twoCol}>
                            <TextField
                              label="Odometer (km)"
                              value={editing.form.odometer}
                              onChangeText={(t) => setForm({ odometer: digitsOnly(t).slice(0, 7) })}
                              keyboardType="numeric"
                              style={{ flex: 1 }}
                            />
                            <TextField
                              label="Next service (km)"
                              value={editing.form.next}
                              onChangeText={(t) => setForm({ next: digitsOnly(t).slice(0, 7) })}
                              keyboardType="numeric"
                              style={{ flex: 1 }}
                            />
                          </View>
                          <ButtonRow style={{ marginTop: 0 }}>
                            <Button title="Save" disabled={working} onPress={saveBike} />
                            <Button title="Cancel" variant="outline" onPress={() => setEditing(null)} />
                          </ButtonRow>
                        </Card>
                      )}

                      <Text style={c.historyLabel}>Service history</Text>
                      {history.length === 0 ? (
                        <Text style={c.helper}>No bookings yet.</Text>
                      ) : (
                        <ListGroup style={{ marginBottom: 0 }}>
                          {history.map((h) => (
                            <ListRow
                              key={h.id}
                              title={h.service_title}
                              meta={`${labelFromKey(h.service_date)} · ${h.ticket}${h.status === 'Completed' ? ` · ${peso(h.final_price ?? h.price)}` : ''}`}
                              right={<StatusBadge status={h.status} />}
                              onPress={() => setDetailId(h.id)}
                            />
                          ))}
                        </ListGroup>
                      )}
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
                  style={{ marginTop: spacing.md }}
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
  card: { padding: 0, overflow: 'hidden' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, padding: spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...type.bodyStrong, flexShrink: 1 },
  roleTag: { paddingHorizontal: spacing.sm, paddingVertical: 1, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  roleText: { ...type.caption, color: colors.accentInk, fontWeight: '600' },
  email: { ...type.subhead, fontSize: 13, marginTop: 1 },
  bikes: { ...type.caption, marginTop: 2 },
  expanded: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  helper: { ...type.subhead, fontSize: 13 },
  contact: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.md, marginBottom: spacing.md },
  contactLabel: { ...type.overline, fontSize: 11, marginBottom: spacing.xs },
  contactText: type.label,
  bikeBox: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.md, marginBottom: spacing.sm },
  bikeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  bikeTitle: type.label,
  bikeMeta: { ...type.caption, marginTop: 2 },
  link: { ...type.label, color: colors.accentInk },
  twoCol: { flexDirection: 'row', gap: spacing.smd },
  historyLabel: { ...type.overline, fontSize: 11, marginTop: spacing.md, marginBottom: spacing.sm },
});
