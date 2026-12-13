// Deletes the signed-in user's account (Profile -> Delete account).
//
// Deploy with JWT verification ON: only a signed-in user can call it, and it
// only ever deletes that user. delete_account_data() checks the account can go
// (not staff, no repair in progress, nothing unpaid), cancels upcoming
// bookings and keeps past jobs without the person's details; then the profile
// photo and the login itself are deleted (which removes the profile row and
// everything that belongs to it).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply({ error: 'Please log in again.' }, 401);
  const uid = auth.user.id;

  // Photos the person sent in chats; delete_account_data() deletes their messages.
  const { data: sent } = await admin.from('booking_messages').select('image_path').eq('sender_id', uid).not('image_path', 'is', null);

  const { error } = await admin.rpc('delete_account_data', { target: uid });
  if (error) return reply({ error: error.message }, 400);

  const chatPhotos = (sent ?? []).map((m) => m.image_path as string);
  if (chatPhotos.length) await admin.storage.from('chat-photos').remove(chatPhotos);

  // Profile photos (the bucket may hold an old photo or two as well).
  const { data: files } = await admin.storage.from('avatars').list(uid, { limit: 100 });
  if (files?.length) await admin.storage.from('avatars').remove(files.map((f) => `${uid}/${f.name}`));

  // Motorcycle photos (their rows go with the profile).
  const { data: bikeFiles } = await admin.storage.from('bike-photos').list(uid, { limit: 100 });
  if (bikeFiles?.length) await admin.storage.from('bike-photos').remove(bikeFiles.map((f) => `${uid}/${f.name}`));

  const { error: deleteError } = await admin.auth.admin.deleteUser(uid);
  if (deleteError) return reply({ error: deleteError.message }, 500);
  return reply({ deleted: true });
});
