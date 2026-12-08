// Sends queued MotoCare notifications as push notifications through Expo's
// push service (https://docs.expo.dev/push-notifications/sending-notifications/).
//
// Called by the database (ping_push_sender trigger) after notifications are
// inserted. The request body is ignored: the function only sends rows the
// database has already queued, so calling it cannot push arbitrary text.
// Deploy with JWT verification OFF.
//
// Optional secret EXPO_ACCESS_TOKEN: needed only when "Enhanced push security"
// is on for the project at expo.dev.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Row = { id: string; user_id: string; booking_id: string | null; subject: string; kind: string };
type Ticket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const EXPO_ACCESS_TOKEN = Deno.env.get('EXPO_ACCESS_TOKEN')?.trim();
const PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100; // Expo accepts up to 100 messages per request

async function mark(ids: string[], push_status: 'sent' | 'failed' | 'skipped', push_error: string | null) {
  if (ids.length === 0) return;
  await supabase.from('notifications').update({ push_status, push_error, push_sent_at: new Date().toISOString() }).in('id', ids);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const { data: rows, error } = await supabase.rpc('claim_pending_pushes', { max_rows: 50 });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const queue = (rows ?? []) as Row[];
  if (queue.length === 0) return Response.json({ sent: 0 });

  const userIds = [...new Set(queue.map((r) => r.user_id))];
  const [{ data: tokens }, { data: unreadRows }] = await Promise.all([
    supabase.from('push_tokens').select('token, user_id').in('user_id', userIds),
    // Unread count per user, for the app icon badge.
    supabase.from('notifications').select('user_id').in('user_id', userIds).is('read_at', null).limit(5000),
  ]);
  const tokensOf = new Map<string, string[]>();
  for (const t of tokens ?? []) tokensOf.set(t.user_id, [...(tokensOf.get(t.user_id) ?? []), t.token]);
  const unreadOf = new Map<string, number>();
  for (const r of unreadRows ?? []) unreadOf.set(r.user_id, (unreadOf.get(r.user_id) ?? 0) + 1);

  // One message per (notification, device).
  const messages: { rowId: string; token: string; body: Record<string, unknown> }[] = [];
  const noDevice: string[] = [];
  for (const row of queue) {
    const devices = tokensOf.get(row.user_id) ?? [];
    if (devices.length === 0) noDevice.push(row.id);
    for (const token of devices) {
      messages.push({
        rowId: row.id,
        token,
        body: {
          to: token,
          title: 'MotoCare',
          body: row.subject,
          sound: 'default',
          badge: unreadOf.get(row.user_id) ?? 1,
          channelId: 'default',
          priority: 'high',
          // Read by the app when the push is tapped (src/lib/push.ts).
          data: { notificationId: row.id, bookingId: row.booking_id, kind: row.kind },
        },
      });
    }
  }
  await mark(noDevice, 'skipped', 'No device registered');

  const okRows = new Set<string>();
  const errorOf = new Map<string, string>();
  const deadTokens = new Set<string>();
  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH);
    try {
      const res = await fetch(PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => m.body)),
      });
      const json = await res.json().catch(() => ({}));
      const tickets: Ticket[] = Array.isArray(json?.data) ? json.data : [];
      if (!res.ok || tickets.length !== batch.length) {
        const msg = `Expo push ${res.status}: ${JSON.stringify(json?.errors ?? json).slice(0, 200)}`;
        batch.forEach((m) => errorOf.set(m.rowId, msg));
        continue;
      }
      tickets.forEach((ticket, j) => {
        const m = batch[j];
        if (ticket.status === 'ok') okRows.add(m.rowId);
        else {
          errorOf.set(m.rowId, `${ticket.details?.error ?? 'Error'}: ${ticket.message ?? ''}`.slice(0, 300));
          // The app was uninstalled or the token expired: stop sending to it.
          if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.add(m.token);
        }
      });
    } catch (e) {
      batch.forEach((m) => errorOf.set(m.rowId, String(e).slice(0, 300)));
    }
  }

  if (deadTokens.size > 0) await supabase.from('push_tokens').delete().in('token', [...deadTokens]);

  // A notification counts as sent when it reached at least one device.
  const sentIds = [...new Set(messages.map((m) => m.rowId))].filter((id) => okRows.has(id));
  const failedIds = [...new Set(messages.map((m) => m.rowId))].filter((id) => !okRows.has(id));
  await mark(sentIds, 'sent', null);
  for (const id of failedIds) await mark([id], 'failed', errorOf.get(id) ?? 'Unknown error');

  return Response.json({ sent: sentIds.length, failed: failedIds.length, skipped: noDevice.length });
});
