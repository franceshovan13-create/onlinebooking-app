import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { CLOSED_WEEKDAYS, ALL_SLOTS, WEEKDAYS } from '../../lib/constants';
import { labelFromKey, peso } from '../../lib/format';
import { closedDays, dayKeyFromToday } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Closure, Service } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { ListGroup, ListRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Section } from '../../ui/Section';
import { Badge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { DiscountSettings } from './DiscountSettings';
import { colors, spacing, type } from '../../ui/theme';

type Edit = { title: string; price: string };

const cleanPrice = (t: string) => t.replace(/[^0-9.]/g, '');
const parsePrice = (raw: string) => {
  const n = Number(raw);
  return raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

// Readable id like "oil-change-k3f9" (the services table uses text ids).
const makeId = (title: string) =>
  `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'service'}-${Math.random().toString(36).slice(2, 6)}`;

// Staff tab: Services & prices, plus the days the shop is closed
export function ServicesScreen({ ctx }: { ctx: AppCtx }) {
  const { services, closures, activeBookings, settings, say, sync } = ctx;
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [working, setWorking] = useState(false);
  const [addingClosure, setAddingClosure] = useState(false);
  const [closeDay, setCloseDay] = useState<string | null>(null);
  const [closeReason, setCloseReason] = useState('');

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

  const addClosure = async () => {
    if (!closeDay) return say('error', 'Pick the day the shop is closed.');
    const open = activeBookings.filter((b) => b.service_date === closeDay).length;
    if (open > 0) {
      const sure = await confirmAction(
        'Close on this day?',
        `${open} open booking${open === 1 ? '' : 's'} on ${labelFromKey(closeDay)} will stay booked. Reschedule or cancel ${open === 1 ? 'it' : 'them'} from Jobs.`,
        'Close the shop'
      );
      if (!sure) return;
    }
    const ok = await run(() => supabase.from('shop_closures').insert({ day: closeDay, reason: closeReason.trim() }), `Closed on ${labelFromKey(closeDay)}.`);
    if (ok) {
      setCloseDay(null);
      setCloseReason('');
      setAddingClosure(false);
    }
  };

  // Bikes the shop takes per time slot (1-10; the database enforces the range).
  const capacity = settings.slot_capacity;
  const setCapacity = (n: number) =>
    run(
      () => supabase.from('shop_settings').update({ slot_capacity: n, updated_at: new Date().toISOString() }).eq('id', true),
      n === 1 ? 'One bike per time slot.' : `Up to ${n} bikes per time slot.`
    );

  const removeClosure = (c: Closure) =>
    run(() => supabase.from('shop_closures').delete().eq('day', c.day), `Open again on ${labelFromKey(c.day)}.`);

  const toggleService = (s: Service) =>
    run(() => supabase.from('services').update({ active: !s.active }).eq('id', s.id), s.active ? `${s.title} hidden from customers.` : `${s.title} is now bookable.`);

  return (
    <View>
      <ScreenHeader title="Services & prices" subtitle="Prices apply to new bookings right away; existing bookings keep theirs. Slot capacity and discounts are at the top, closed days at the bottom." />

      <Section title="Bikes per time slot">
        <Card>
          <View style={v.capRow}>
            <IconButton icon="remove" tone="outline" disabled={working || capacity <= 1} onPress={() => setCapacity(capacity - 1)} accessibilityLabel="One fewer bike per time slot" />
            <View style={v.capMid}>
              <Text style={v.capValue}>{capacity}</Text>
              <Text style={v.capLabel}>{capacity === 1 ? 'bike at a time' : 'bikes at a time'}</Text>
            </View>
            <IconButton icon="add" tone="outline" disabled={working || capacity >= 10} onPress={() => setCapacity(capacity + 1)} accessibilityLabel="One more bike per time slot" />
          </View>
          <Text style={v.helper}>
            How many motorcycles can be booked for the same time, for example one per bay or mechanic. Up to {capacity * ALL_SLOTS.length} bookings a day. Lowering it keeps existing bookings.
          </Text>
        </Card>
      </Section>

      <DiscountSettings ctx={ctx} />

      <Section title="Add a service">
        <Card>
          <View style={v.twoCol}>
            <TextField label="Service name" placeholder="e.g. Change oil" value={newTitle} onChangeText={setNewTitle} maxLength={60} style={{ flex: 2 }} />
            <TextField label="Price (₱)" placeholder="350" value={newPrice} onChangeText={(t) => setNewPrice(cleanPrice(t))} keyboardType="numeric" style={{ flex: 1 }} />
          </View>
          <Button title="Add service" icon="add" disabled={working} onPress={addService} />
        </Card>
      </Section>

      <Section title={`All services (${services.length})`}>
        {services.length === 0 && <EmptyState icon="pricetags-outline" title="No services yet" text="Add your first service above so customers can start booking." />}

        {services.map((s) => {
          const e = editOf(s);
          const dirty = isDirty(s);
          return (
            <Card key={s.id} style={!s.active && v.hidden}>
              <View style={v.head}>
                <Text style={v.title} numberOfLines={1}>
                  {s.title}
                </Text>
                <Badge label={s.active ? 'Bookable' : 'Hidden'} color={s.active ? colors.successInk : colors.sub} />
              </View>
              <Text style={v.price}>{peso(s.price)}</Text>

              <View style={v.twoCol}>
                <TextField label="Name" value={e.title} onChangeText={(t) => setEdit(s, { title: t })} maxLength={60} style={{ flex: 2 }} />
                <TextField label="Price (₱)" value={e.price} onChangeText={(t) => setEdit(s, { price: cleanPrice(t) })} keyboardType="numeric" style={{ flex: 1 }} />
              </View>
              <ButtonRow style={{ marginTop: 0 }}>
                <Button title="Save changes" disabled={!dirty || working} onPress={() => saveService(s)} />
                <Button
                  title={s.active ? 'Hide' : 'Show to customers'}
                  variant="outline"
                  icon={s.active ? 'eye-off-outline' : 'eye-outline'}
                  disabled={working}
                  onPress={() => toggleService(s)}
                />
              </ButtonRow>
            </Card>
          );
        })}
      </Section>

      <Section
        title="Closed days"
        actionLabel={addingClosure ? 'Close' : 'Add'}
        onAction={() => setAddingClosure(!addingClosure)}
      >
        {CLOSED_WEEKDAYS.length > 0 && (
          <Text style={v.helper}>Closed every {CLOSED_WEEKDAYS.map((d) => WEEKDAYS[d]).join(', ')}. Add holidays and other one-off closures here.</Text>
        )}
        {addingClosure && (
          <Card>
            <CalendarPicker
              value={closeDay}
              onChange={setCloseDay}
              minKey={dayKeyFromToday(0)}
              maxKey={dayKeyFromToday(365)}
              closedWeekdays={CLOSED_WEEKDAYS}
              closedKeys={closedDays(closures)}
            />
            <TextField
              label="Reason (shown to customers)"
              placeholder="e.g. Christmas Day"
              value={closeReason}
              onChangeText={setCloseReason}
              maxLength={80}
              style={{ marginTop: spacing.md }}
            />
            <Button title={closeDay ? `Close on ${labelFromKey(closeDay)}` : 'Pick a day'} icon="close-circle-outline" disabled={!closeDay || working} onPress={addClosure} />
          </Card>
        )}
        {closures.length === 0 ? (
          !addingClosure && <Text style={v.helper}>No closed days coming up. Customers can book any open day.</Text>
        ) : (
          <ListGroup>
            {closures.map((c) => (
              <ListRow
                key={c.day}
                icon="close-circle-outline"
                title={labelFromKey(c.day)}
                subtitle={c.reason || undefined}
                right={
                  <Pressable onPress={() => removeClosure(c)} disabled={working} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Open again on ${labelFromKey(c.day)}`}>
                    <Text style={v.link}>Reopen</Text>
                  </Pressable>
                }
              />
            ))}
          </ListGroup>
        )}
      </Section>
    </View>
  );
}

const v = StyleSheet.create({
  twoCol: { flexDirection: 'row', gap: spacing.smd },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  title: { ...type.bodyStrong, flex: 1 },
  price: { ...type.title, marginTop: spacing.xs, marginBottom: spacing.md },
  hidden: { backgroundColor: colors.bg },
  helper: { ...type.subhead, marginBottom: spacing.smd },
  link: { ...type.label, color: colors.accentInk },
  capRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.smd },
  capMid: { alignItems: 'center' },
  capValue: type.display,
  capLabel: type.caption,
});
