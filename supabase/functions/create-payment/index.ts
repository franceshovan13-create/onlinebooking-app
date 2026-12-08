// Starts an online payment for a completed, unpaid job (customer, History ->
// service details -> Pay online). Creates a PayMongo checkout session (GCash,
// Maya, card) for the job's final price and returns its checkout_url; the
// paymongo-webhook function records the payment when PayMongo confirms it.
//
// Deploy with JWT verification ON.
// Secrets: PAYMONGO_SECRET_KEY (sk_test_... while testing, sk_live_... for real
// payments). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SECRET = Deno.env.get('PAYMONGO_SECRET_KEY')?.trim() ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

// PayMongo's smallest e-wallet charge is PHP 20.00.
const MIN_CENTAVOS = 2000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (!SECRET) return reply({ error: 'Online payment is not set up yet. Please pay at the shop.' }, 503);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply({ error: 'Please log in again.' }, 401);

  let bookingId = '';
  let returnUrl = '';
  try {
    const body = await req.json();
    bookingId = String(body.booking_id ?? '');
    returnUrl = String(body.return_url ?? '');
  } catch {
    return reply({ error: 'Bad request' }, 400);
  }

  const { data: b } = await admin
    .from('bookings')
    .select('id, ticket, customer_id, status, payment_method, final_price, price, service_title')
    .eq('id', bookingId)
    .maybeSingle();
  if (!b || b.customer_id !== auth.user.id) return reply({ error: 'Booking not found.' }, 404);
  if (b.status !== 'Completed') return reply({ error: 'You can pay once the job is completed.' }, 400);
  if (b.payment_method !== '') return reply({ error: 'This job is already paid.' }, 400);

  const amount = Math.round(Number(b.final_price ?? b.price) * 100);
  if (amount < MIN_CENTAVOS) return reply({ error: 'Online payment needs at least ₱20. Please pay at the shop.' }, 400);

  // After paying (or giving up) PayMongo sends the browser here, which hands
  // the user back to the app (see paymongo-webhook, GET).
  const back = (result: string) => `${SUPABASE_URL}/functions/v1/paymongo-webhook?result=${result}&to=${encodeURIComponent(returnUrl)}`;

  const res = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${SECRET}:`)}` },
    body: JSON.stringify({
      data: {
        attributes: {
          line_items: [{ currency: 'PHP', amount, quantity: 1, name: `${b.ticket} · ${b.service_title}`.slice(0, 255) }],
          payment_method_types: ['gcash', 'paymaya', 'card'],
          description: `C-19 Motor Shop, job ${b.ticket}`,
          reference_number: b.ticket,
          show_description: true,
          show_line_items: true,
          send_email_receipt: false,
          success_url: back('paid'),
          cancel_url: back('cancelled'),
          metadata: { booking_id: b.id },
        },
      },
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data?.id) {
    const detail = json?.errors?.[0]?.detail ?? `PayMongo error ${res.status}`;
    return reply({ error: `Could not start the payment: ${detail}` }, 502);
  }

  const { error } = await admin
    .from('payment_sessions')
    .insert({ id: json.data.id, booking_id: b.id, customer_id: b.customer_id, amount: amount / 100 });
  if (error) return reply({ error: error.message }, 500);

  return reply({ checkout_url: json.data.attributes.checkout_url });
});
