import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { toDay } from '../lib/format';
import type { Booking, BookingItem, Closure, Motorcycle, Notice, Profile, Review, Service, ShopSettings, TakenSlot, WaitlistEntry } from '../lib/types';

type Lists = {
  allBookings: Booking[];
  allBikes: Motorcycle[];
  notices: Notice[];
  services: Service[];
  takenSlots: TakenSlot[];
  closures: Closure[];
  people: Profile[];
  items: BookingItem[];
  reviews: Review[];
  waitlist: WaitlistEntry[];
  settings: ShopSettings;
};
type AppData = Lists & { loaded: boolean; loadError: string };
// A list is null when its query failed, so the last good copy is kept.
type FetchResult = { [K in keyof Lists]: Lists[K] | null } & { error: string };

const EMPTY: AppData = { allBookings: [], allBikes: [], notices: [], services: [], takenSlots: [], closures: [], people: [], items: [], reviews: [], waitlist: [], settings: { slot_capacity: 1 }, loaded: false, loadError: '' };

// How long to wait after a live change before re-fetching (changes in that window are batched).
const LIVE_DEBOUNCE_MS = 400;

// bookings link to profiles twice (customer + mechanic), so name the foreign key.
const BOOKING_SELECT =
  '*, motorcycles(model, plate, odometer), profiles:profiles!bookings_customer_id_fkey(full_name, email, phone, address), mechanic:profiles!bookings_assigned_mechanic_id_fkey(full_name)';

// Shapes each booking the same way for every screen:
// - guest walk-ins have no profile or motorcycle row, so those come from the
//   details typed in at the front desk;
// - services always lists at least the booked service, with numeric prices.
const normalize = (b: Booking): Booking => {
  const services = (b.services?.length ? b.services : [{ id: b.service_id, title: b.service_title, price: b.price }]).map((x) => ({ ...x, price: Number(x.price) }));
  return b.customer_id
    ? { ...b, services }
    : {
        ...b,
        services,
        profiles: { full_name: b.walk_in_name, email: '', phone: b.walk_in_phone, address: '' },
        motorcycles: { model: b.walk_in_bike, plate: b.walk_in_plate, odometer: 0 },
      };
};

// Fetches everything in one go. Row Level Security in the database decides
// what each user is allowed to see.
async function fetchAll(me: Profile): Promise<FetchResult> {
  const today = toDay(new Date()).key;
  const [b, m, n, s, t, c, p, i, r, g, w] = await Promise.all([
    supabase.from('bookings').select(BOOKING_SELECT).order('created_at', { ascending: false }),
    supabase.from('motorcycles').select('*').order('created_at', { ascending: false }),
    // Staff may read every notification (for booking activity), but the bell only shows their own.
    supabase.from('notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(200),
    supabase.from('services').select('*').order('price', { ascending: true }),
    supabase.rpc('taken_slots'),
    supabase.from('shop_closures').select('day, reason').gte('day', today).order('day'),
    me.role === 'staff'
      ? supabase.from('profiles').select('id, email, full_name, role, phone, address, avatar_path').order('full_name')
      : Promise.resolve({ data: [] as Profile[], error: null }),
    supabase.from('booking_items').select('*').order('created_at'),
    supabase.from('booking_reviews').select('*').order('created_at', { ascending: false }),
    supabase.from('shop_settings').select('slot_capacity').maybeSingle(),
    // Only customers wait for slots (staff could read everyone's).
    me.role === 'customer'
      ? supabase.from('slot_waitlist').select('*').eq('customer_id', me.id).gt('service_date', today).order('service_date')
      : Promise.resolve({ data: [] as WaitlistEntry[], error: null }),
  ]);
  const firstError = b.error || m.error || n.error || s.error || t.error || c.error || p.error || i.error || r.error || g.error || w.error;
  return {
    allBookings: (b.data as unknown as Booking[] | null)?.map(normalize) ?? null,
    allBikes: (m.data as Motorcycle[] | null) ?? null,
    notices: (n.data as Notice[] | null) ?? null,
    services: (s.data as Service[] | null) ?? null,
    takenSlots: (t.data as TakenSlot[] | null) ?? null,
    closures: (c.data as Closure[] | null) ?? null,
    people: (p.data as Profile[] | null) ?? null,
    // numeric columns can arrive as strings; keep amounts as numbers
    items: (i.data as BookingItem[] | null)?.map((x) => ({ ...x, unit_price: Number(x.unit_price) })) ?? null,
    reviews: (r.data as Review[] | null) ?? null,
    waitlist: (w.data as WaitlistEntry[] | null) ?? null,
    settings: g.error ? null : ((g.data as ShopSettings | null) ?? { slot_capacity: 1 }),
    error: firstError ? firstError.message : '',
  };
}

const merge = (prev: AppData, r: FetchResult): AppData => ({
  allBookings: r.allBookings ?? prev.allBookings,
  allBikes: r.allBikes ?? prev.allBikes,
  notices: r.notices ?? prev.notices,
  services: r.services ?? prev.services,
  takenSlots: r.takenSlots ?? prev.takenSlots,
  closures: r.closures ?? prev.closures,
  people: r.people ?? prev.people,
  items: r.items ?? prev.items,
  reviews: r.reviews ?? prev.reviews,
  waitlist: r.waitlist ?? prev.waitlist,
  settings: r.settings ?? prev.settings,
  loaded: true,
  loadError: r.error,
});

// Loads everything from Supabase and keeps it fresh (live updates).
// AppShell is keyed by profile id, so `me` never changes for one instance.
export function useAppData(me: Profile) {
  const [data, setData] = useState<AppData>(EMPTY);

  const sync = useCallback(async () => {
    const r = await fetchAll(me);
    setData((prev) => merge(prev, r));
  }, [me]);

  // first load + live updates: refresh whenever a booking, notification, item or review changes
  // (closed days have no live feed; they refresh with everything else)
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () =>
      fetchAll(me).then((r) => {
        if (active) setData((prev) => merge(prev, r));
      });
    // One change usually arrives as a burst (a booking update plus the
    // notifications its trigger writes), so wait for it to settle and fetch once.
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, LIVE_DEBOUNCE_MS);
    };

    refresh();
    const channel = supabase
      .channel('motocare-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_items' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_reviews' }, refreshSoon)
      .subscribe();
    return () => {
      active = false;
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [me]);

  return { ...data, sync };
}
