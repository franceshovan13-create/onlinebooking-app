import { useState } from 'react';
import { Text, View } from 'react-native';
import { peso } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Service } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { styles } from '../../ui/styles';
import { TextField } from '../../ui/TextField';
import { colors, spacing } from '../../ui/theme';

type Edit = { title: string; price: string };

const cleanPrice = (t: string) => t.replace(/[^0-9.]/g, '');
const parsePrice = (raw: string) => {
  const n = Number(raw);
  return raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

// Readable id like "oil-change-k3f9" (the services table uses text ids).
const makeId = (title: string) =>
  `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'service'}-${Math.random().toString(36).slice(2, 6)}`;

// Staff tab: Services & prices
export function ServicesScreen({ ctx }: { ctx: AppCtx }) {
  const { services, say, sync } = ctx;
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [working, setWorking] = useState(false);

  const editOf = (s: Service): Edit => edits[s.id] ?? { title: s.title, price: String(s.price) };
  const setEdit = (s: Service, patch: Partial<Edit>) => setEdits((p) => ({ ...p, [s.id]: { ...editOf(s), ...patch } }));
  const isDirty = (s: Service) => {
    const e = edits[s.id];
    return !!e && (e.title.trim() !== s.title || Number(e.price) !== Number(s.price));
  };

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, okText: string) => {
    if (working) return false;
    setWorking(true);
    const { error } = await fn();
    setWorking(false);
    if (error) {
      say('error', error.message);
      return false;
    }
    say('ok', okText);
    await sync();
    return true;
  };

  const addService = async () => {
    const title = newTitle.trim();
    const price = parsePrice(newPrice);
    if (title.length < 2) return say('error', 'Enter the service name.');
    if (price === null) return say('error', 'Enter a valid price.');
    if (services.some((s) => s.title.toLowerCase() === title.toLowerCase())) return say('error', 'A service with that name already exists.');
    const ok = await run(() => supabase.from('services').insert({ id: makeId(title), title, price, active: true }), `${title} added.`);
    if (ok) {
      setNewTitle('');
      setNewPrice('');
    }
  };

  const saveService = async (s: Service) => {
    const e = editOf(s);
    const title = e.title.trim();
    const price = parsePrice(e.price);
    if (title.length < 2) return say('error', 'Enter the service name.');
    if (price === null) return say('error', 'Enter a valid price.');
    const ok = await run(() => supabase.from('services').update({ title, price }).eq('id', s.id), 'Service updated.');
    if (ok)
      setEdits((p) => {
        const next = { ...p };
        delete next[s.id];
        return next;
      });
  };

  const toggleService = (s: Service) =>
    run(() => supabase.from('services').update({ active: !s.active }).eq('id', s.id), s.active ? `${s.title} hidden from customers.` : `${s.title} is now bookable.`);

  return (
    <View>
      <Text style={styles.screenHeadingTitle}>Services & prices</Text>
      <Text style={styles.screenSubDescription}>Changes apply to new bookings right away. Existing bookings keep their price.</Text>

      <Card style={{ marginBottom: spacing.mdl }}>
        <Text style={styles.sectionTitle}>Add a service</Text>
        <TextField label="Service name" placeholder="e.g. Change oil" value={newTitle} onChangeText={setNewTitle} maxLength={60} />
        <TextField label="Price (₱)" placeholder="e.g. 350" value={newPrice} onChangeText={(t) => setNewPrice(cleanPrice(t))} keyboardType="numeric" />
        <Button title="Add service" icon="add" disabled={working} onPress={addService} />
      </Card>

      {services.length === 0 && <EmptyState title="No services yet" text="Add your first service above so customers can start booking." />}

      {services.map((s) => {
        const e = editOf(s);
        const dirty = isDirty(s);
        const tint = s.active ? colors.success : colors.hint;
        return (
          <Card key={s.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.trackingHeroBike}>{s.title}</Text>
              <View style={[styles.statusBadge, { backgroundColor: tint + '22' }]}>
                <Text style={[styles.statusBadgeText, { color: tint }]}>{s.active ? 'Active' : 'Hidden'}</Text>
              </View>
            </View>
            <Text style={[styles.trackingHeroTask, { marginBottom: spacing.smd }]}>Current price: {peso(s.price)}</Text>

            <TextField label="Name" value={e.title} onChangeText={(t) => setEdit(s, { title: t })} maxLength={60} />
            <TextField label="Price (₱)" value={e.price} onChangeText={(t) => setEdit(s, { price: cleanPrice(t) })} keyboardType="numeric" />
            <ButtonRow style={{ marginTop: 0 }}>
              <Button title="Save changes" disabled={!dirty || working} onPress={() => saveService(s)} />
              <Button
                title={s.active ? 'Hide from customers' : 'Show to customers'}
                variant="outline"
                icon={s.active ? 'eye-off-outline' : 'eye-outline'}
                disabled={working}
                onPress={() => toggleService(s)}
              />
            </ButtonRow>
          </Card>
        );
      })}
    </View>
  );
}
