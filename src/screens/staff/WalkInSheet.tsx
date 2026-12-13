import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CLOSED_WEEKDAYS, MAX_ADVANCE_DAYS, MAX_SERVICES, SERVICE_INTERVAL_KM, ALL_SLOTS } from '../../lib/constants';
import { digitsOnly, formatPhone, labelFromKey, normalizePhone, peso } from '../../lib/format';
import { closedDays, dayKeyFromToday, fullDays } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Profile, Service } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { InfoRow, ListGroup, ListRow } from '../../ui/List';
import { Section } from '../../ui/Section';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { TimeSlotGrid } from '../../ui/TimeSlotGrid';
import { colors, spacing, type } from '../../ui/theme';

type Who = 'customer' | 'guest';
const NEW_BIKE = 'new';
const MAX_MATCHES = 6;

const Check = () => <Ionicons name="checkmark-circle" size={20} color={colors.accentInk} />;

// Staff: book a walk-in. Either a registered customer (one of their
// motorcycles, or a new one registered on the spot) or a guest with no
// account. Starts from today. Mount it only while open so it starts fresh.
export function WalkInSheet({ ctx, onClose }: { ctx: AppCtx; onClose: () => void }) {
  const { people, bikes, services, takenSlots, closures, profile: me, say, sync, go } = ctx;

  const minKey = dayKeyFromToday(0);
  const maxKey = dayKeyFromToday(MAX_ADVANCE_DAYS);
  const fullKeys = fullDays(takenSlots);
  const closedKeys = closedDays(closures);
  const todayOpen = !CLOSED_WEEKDAYS.includes(new Date().getDay()) && !closedKeys.has(minKey) && !fullKeys.has(minKey);

  const [who, setWho] = useState<Who>('customer');
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState<Profile | null>(null);
  const [pickedBike, setPickedBike] = useState<string | null>(null);
  const [bikeModel, setBikeModel] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [bikeOdo, setBikeOdo] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [picked, setPicked] = useState<Service[]>([]);
  const [date, setDate] = useState<string | null>(todayOpen ? minKey : null);
  const [time, setTime] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  const theirBikes = customer ? bikes.filter((b) => b.owner_id === customer.id) : [];
  // With no motorcycles on file, the only choice is to register one.
  const bikeChoice = pickedBike ?? (customer && theirBikes.length === 0 ? NEW_BIKE : theirBikes.length === 1 ? theirBikes[0].id : null);
  const addingBike = bikeChoice === NEW_BIKE;

  const q = query.trim().toLowerCase();
  const matches = q
    ? people
        .filter((p) => p.id !== me.id && p.role !== 'staff')
        .filter(
          (p) =>
            p.full_name.toLowerCase().includes(q) ||
            p.email.toLowerCase().includes(q) ||
            (!!digitsOnly(q) && p.phone.includes(digitsOnly(q))) ||
            bikes.some((b) => b.owner_id === p.id && b.plate.toLowerCase().replace(/\s/g, '').includes(q.replace(/\s/g, '')))
        )
        .slice(0, MAX_MATCHES)
    : [];

  const isTaken = (slot: string) => takenSlots.some((t) => t.service_date === date && t.time_slot === slot);
  const freeCount = date ? ALL_SLOTS.filter((t) => !isTaken(t)).length : 0;

  const motorcycleReady = who === 'guest' || (!!customer && !!bikeChoice);
  const ready = (who === 'customer' ? !!customer : true) && motorcycleReady && picked.length > 0 && !!date && !!time;
  const total = picked.reduce((sum, x) => sum + Number(x.price), 0);
  const toggleService = (x: Service) =>
    setPicked((prev) => (prev.some((p) => p.id === x.id) ? prev.filter((p) => p.id !== x.id) : prev.length >= MAX_SERVICES ? prev : [...prev, x]));

  const pickCustomer = (p: Profile | null) => {
    setCustomer(p);
    setPickedBike(null);
    setQuery('');
  };

  // Validates the typed-in details. Returns an error message, or '' when fine.
  const checkForm = () => {
    const needsBike = who === 'guest' || addingBike;
    if (who === 'guest' && guestName.trim().length < 2) return "Enter the customer's name.";
    if (who === 'guest' && normalizePhone(guestPhone) === null) return 'Enter a valid mobile number, e.g. 0917 123 4567, or leave it blank.';
    if (needsBike && bikeModel.trim().length < 2) return 'Enter the motorcycle model.';
    if (needsBike && bikePlate.trim().length < 3) return 'Enter the plate number.';
    if (addingBike && !bikeOdo) return 'Enter the current odometer reading.';
    return '';
  };

  const save = async () => {
    if (working || !ready || picked.length === 0 || !date || !time) return;
    const problem = checkForm();
    if (problem) return setError(problem);
    setWorking(true);
    setError('');

    let customerId: string | null = null;
    let motorcycleId: string | null = null;
    if (who === 'customer' && customer) {
      customerId = customer.id;
      if (addingBike) {
        const odo = parseInt(bikeOdo, 10);
        const { data, error: e } = await supabase
          .from('motorcycles')
          .insert({ owner_id: customer.id, model: bikeModel.trim(), plate: bikePlate.trim().toUpperCase(), odometer: odo, next_service_km: odo + SERVICE_INTERVAL_KM })
          .select('id')
          .single();
        if (e) {
          setWorking(false);
          return setError(e.code === '23505' ? 'That plate number is already registered.' : e.message);
        }
        motorcycleId = data.id;
        setPickedBike(data.id); // a retry after a failed booking reuses the new motorcycle
      } else {
        motorcycleId = bikeChoice;
      }
    }

    const { data: booked, error: e } = await supabase
      .from('bookings')
      .insert({
        customer_id: customerId,
        motorcycle_id: motorcycleId,
        walk_in_name: who === 'guest' ? guestName.trim() : '',
        walk_in_phone: who === 'guest' ? (normalizePhone(guestPhone) ?? '') : '',
        walk_in_bike: who === 'guest' ? bikeModel.trim() : '',
        walk_in_plate: who === 'guest' ? bikePlate.trim().toUpperCase() : '',
        service_id: picked[0].id, // the database fills names and prices from the services list
        services: picked.map((x) => ({ id: x.id })),
        service_date: date,
        time_slot: time,
        notes: notes.trim(),
      })
      .select('ticket')
      .single();
    setWorking(false);

    if (e) {
      setError(e.code === '23505' ? 'Sorry, that time was just taken. Please choose another.' : e.message);
      if (e.code === '23505') setTime(null);
      await sync();
      return;
    }
    await sync();
    onClose();
    go('jobs');
    say('ok', `Walk-in booked: ${booked.ticket}, ${labelFromKey(date)} at ${time}.${customerId ? ' The customer has been notified.' : ''}`);
  };

  const customerLabel = who === 'guest' ? guestName.trim() || '-' : (customer?.full_name ?? '-');
  const bikeLabel = (() => {
    if (who === 'guest' || addingBike) return bikeModel.trim() ? `${bikeModel.trim()} (${bikePlate.trim().toUpperCase() || '-'})` : '-';
    const bike = theirBikes.find((b) => b.id === bikeChoice);
    return bike ? `${bike.model} (${bike.plate})` : '-';
  })();

  return (
    <Sheet visible title="New walk-in" onClose={onClose}>
      <Text style={s.sub}>Book for a customer at the counter. Walk-ins can be booked from today.</Text>

      {!!error && <Banner type="error" text={error} style={{ marginTop: spacing.md }} />}

      <Section title="Customer" style={{ marginTop: spacing.mdl }}>
        <View style={s.chips}>
          <Chip label="Registered customer" selected={who === 'customer'} onPress={() => setWho('customer')} />
          <Chip label="Guest (no account)" selected={who === 'guest'} onPress={() => setWho('guest')} />
        </View>

        {who === 'customer' && !customer && (
          <>
            <TextField
              icon="search"
              placeholder="Name, email, mobile or plate"
              accessibilityLabel="Find customer"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {!!q && matches.length === 0 && <Text style={s.helper}>No matching customer. Book them as a guest instead.</Text>}
            {matches.length > 0 && (
              <ListGroup>
                {matches.map((p) => (
                  <ListRow
                    key={p.id}
                    icon="person-outline"
                    title={p.full_name || p.email}
                    subtitle={[p.phone ? formatPhone(p.phone) : '', p.email].filter(Boolean).join(' · ')}
                    onPress={() => pickCustomer(p)}
                  />
                ))}
              </ListGroup>
            )}
          </>
        )}

        {who === 'customer' && customer && (
          <ListGroup>
            <ListRow
              icon="person"
              title={customer.full_name || customer.email}
              subtitle={[customer.phone ? formatPhone(customer.phone) : '', customer.email].filter(Boolean).join(' · ')}
              right={<Text style={s.link}>Change</Text>}
              onPress={() => pickCustomer(null)}
              chevron={false}
              accessibilityLabel="Change customer"
            />
          </ListGroup>
        )}

        {who === 'guest' && (
          <View style={s.fields}>
            <TextField label="Name" placeholder="Juan Dela Cruz" value={guestName} onChangeText={setGuestName} maxLength={60} autoCapitalize="words" />
            <TextField label="Mobile (optional)" placeholder="0917 123 4567" value={guestPhone} onChangeText={setGuestPhone} keyboardType="phone-pad" maxLength={16} />
          </View>
        )}
      </Section>

      {(who === 'guest' || customer) && (
        <Section title="Motorcycle">
          {who === 'customer' && theirBikes.length > 0 && (
            <ListGroup>
              {theirBikes.map((b) => (
                <ListRow
                  key={b.id}
                  icon="bicycle-outline"
                  title={b.model}
                  subtitle={`${b.plate} · ${b.odometer.toLocaleString()} km`}
                  right={bikeChoice === b.id ? <Check /> : undefined}
                  onPress={() => setPickedBike(b.id)}
                  chevron={false}
                />
              ))}
              <ListRow icon="add" title="Register another motorcycle" right={addingBike ? <Check /> : undefined} onPress={() => setPickedBike(NEW_BIKE)} chevron={false} />
            </ListGroup>
          )}
          {(who === 'guest' || addingBike) && (
            <View style={s.fields}>
              {who === 'customer' && theirBikes.length === 0 && <Text style={s.helper}>No motorcycles on file. It will be added to their garage.</Text>}
              <View style={s.twoCol}>
                <TextField label="Model" placeholder="Honda Click 125i" value={bikeModel} onChangeText={setBikeModel} maxLength={60} style={{ flex: 1 }} />
                <TextField label="Plate number" placeholder="ABC 1234" value={bikePlate} onChangeText={setBikePlate} maxLength={15} autoCapitalize="characters" style={{ flex: 1 }} />
              </View>
              {addingBike && (
                <TextField label="Odometer (km)" placeholder="e.g. 12500" value={bikeOdo} onChangeText={(t) => setBikeOdo(digitsOnly(t).slice(0, 7))} keyboardType="numeric" />
              )}
            </View>
          )}
        </Section>
      )}

      <Section title={`Services${picked.length ? ` (${picked.length} · ${peso(total)})` : ''}`}>
        <ListGroup>
          {services
            .filter((x) => x.active)
            .map((x) => (
              <ListRow
                key={x.id}
                title={x.title}
                value={peso(x.price)}
                right={picked.some((p) => p.id === x.id) ? <Check /> : undefined}
                onPress={() => toggleService(x)}
                chevron={false}
              />
            ))}
        </ListGroup>
      </Section>

      <Section title="Date">
        <CalendarPicker
          value={date}
          onChange={(key) => {
            if (key !== date) setTime(null);
            setDate(key);
          }}
          minKey={minKey}
          maxKey={maxKey}
          closedWeekdays={CLOSED_WEEKDAYS}
          fullKeys={fullKeys}
          closedKeys={closedKeys}
        />
      </Section>

      {date && (
        <Section title="Time">
          <Text style={s.helper}>
            {labelFromKey(date)} · {freeCount} of {ALL_SLOTS.length} times available
          </Text>
          <TimeSlotGrid value={time} onChange={setTime} isTaken={isTaken} />
        </Section>
      )}

      <Section title="Notes">
        <TextField placeholder="Problem described by the customer (optional)" accessibilityLabel="Notes for the mechanic" value={notes} onChangeText={setNotes} multiline maxLength={300} />
      </Section>

      <Card>
        <InfoRow label="Customer" value={customerLabel} />
        <InfoRow label="Motorcycle" value={bikeLabel} />
        {picked.length === 0 && <InfoRow label="Services" value="-" />}
        {picked.map((x) => (
          <InfoRow key={x.id} label={x.title} value={peso(x.price)} />
        ))}
        <InfoRow label="Schedule" value={date && time ? `${labelFromKey(date)}, ${time}` : '-'} />
        <InfoRow label="Estimated total" value={picked.length ? peso(total) : '-'} strong />
      </Card>

      <View style={{ marginTop: spacing.lg }}>
        <Button title="Book walk-in" icon="checkmark" variant="accent" size="lg" block loading={working} disabled={!ready} onPress={save} />
        <Text style={s.hint}>{who === 'customer' ? 'The customer gets the usual booking emails.' : 'Guests get no notifications.'}</Text>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  sub: type.subhead,
  helper: { ...type.subhead, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.smd },
  fields: { gap: spacing.smd },
  twoCol: { flexDirection: 'row', gap: spacing.smd },
  link: { ...type.label, color: colors.accentInk },
  hint: { ...type.caption, textAlign: 'center', marginTop: spacing.sm },
});
