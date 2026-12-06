import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Booking, Motorcycle, Notice, Profile, Service, TakenSlot } from '../lib/types';

type Lists = {
  allBookings: Booking[];
  allBikes: Motorcycle[];
  notices: Notice[];
  services: Service[];
  takenSlots: TakenSlot[];
  people: Profile[];
};
type AppData = Lists & { loaded: boolean; loadError: string };
// A list is null when its query failed, so the last good copy is kept.
type FetchResult = { [K in keyof Lists]: Lists[K] | null } & { error: string };

const EMPTY: AppData = { allBookings: [], allBikes: [], notices: [], services: [], takenSlots: [], people: [], loaded: false, loadError: '' };

// bookings link to profiles twice (customer + mechanic), so name the foreign key.
const BOOKING_SELECT =
  '*, motorcycles(model, plate, odometer), profiles:profiles!bookings_customer_id_fkey(full_name, email, phone, address), mechanic:profiles!bookings_assigned_mechanic_id_fkey(full_name)';

// Fetches everything in one go. Row Level Security in the database decides
// what each user is allowed to see.
async function fetchAll(me: Profile): Promise<FetchResult> {
  const [b, m, n, s, t, p] = await Promise.all([
    supabase.from('bookings').select(BOOKING_SELECT).order('created_at', { ascending: false }),
    supabase.from('motorcycles').select('*').order('created_at', { ascending: false }),
    // Staff may read every notification (for booking activity), but the bell only shows their own.
    supabase.from('notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(200),
    supabase.from('services').select('*').order('price', { ascending: true }),
    supabase.rpc('taken_slots'),
    me.role === 'staff'
      ? supabase.from('profiles').select('id, email, full_name, role, phone, address').order('full_name')
      : Promise.resolve({ data: [] as Profile[], error: null }),
  ]);
  const firstError = b.error || m.error || n.error || s.error || t.error || p.error;
  return {
    allBookings: (b.data as unknown as Booking[] | null) ?? null,
    allBikes: (m.data as Motorcycle[] | null) ?? null,
    notices: (n.data as Notice[] | null) ?? null,
    services: (s.data as Service[] | null) ?? null,
    takenSlots: (t.data as TakenSlot[] | null) ?? null,
    people: (p.data as Profile[] | null) ?? null,
    error: firstError ? firstError.message : '',
  };
}

const merge = (prev: AppData, r: FetchResult): AppData => ({
  allBookings: r.allBookings ?? prev.allBookings,
  allBikes: r.allBikes ?? prev.allBikes,
  notices: r.notices ?? prev.notices,
  services: r.services ?? prev.services,
  takenSlots: r.takenSlots ?? prev.takenSlots,
  people: r.people ?? prev.people,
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

  // first load + live updates: refresh whenever a booking or notification changes
  useEffect(() => {
    let active = true;
    const refresh = () =>
      fetchAll(me).then((r) => {
        if (active) setData((prev) => merge(prev, r));
      });

    refresh();
    const channel = supabase
      .channel('motocare-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, refresh)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [me]);

  return { ...data, sync };
}
