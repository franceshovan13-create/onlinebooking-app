// PayMongo webhook + the page PayMongo returns the customer to.
//
//   POST: PayMongo calls this when a checkout session is paid
//         (event "checkout_session.payment.paid"). The signature is checked
//         with PAYMONGO_WEBHOOK_SECRET, then record_online_payment() marks
//         the booking paid (it ignores repeats).
//   GET:  success_url / cancel_url of the checkout. Sends the browser back to
//         the app (motocare://, Expo Go's exp://, or an allowed web origin);
//         otherwise shows a short "you can close this page" message.
//
// Deploy with JWT verification OFF (PayMongo and the browser call it without
// a Supabase token). Create the webhook in the PayMongo dashboard (or API)
// pointing at https://<project>.supabase.co/functions/v1/paymongo-webhook
// with the event checkout_session.payment.paid, and save its secret (whsk_...)
// as PAYMONGO_WEBHOOK_SECRET.
// Optional secret APP_WEB_ORIGINS: comma-separated web origins the GET may
// return to, e.g. https://motocare.example.com,http://localhost:8081
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const WEBHOOK_SECRET = Deno.env.get('PAYMONGO_WEBHOOK_SECRET')?.trim() ?? '';
const WEB_ORIGINS = (Deno.env.get('APP_WEB_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

// Only hand the browser to the app itself, never to another website.
function allowedReturn(to: string) {
  if (/^(motocare|exp|exps):\/\//.test(to)) return true;
  try {
    return WEB_ORIGINS.includes(new URL(to).origin);
  } catch {
    return false;
  }
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Paymongo-Signature: t=<timestamp>,te=<test signature>,li=<live signature>
async function verified(header: string, raw: string, livemode: boolean) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=', 2) as [string, string]));
  const expected = livemode ? parts.li : parts.te;
  if (!parts.t || !expected) return false;
  const actual = await hmacHex(WEBHOOK_SECRET, `${parts.t}.${raw}`);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const result = url.searchParams.get('result') === 'paid' ? 'paid' : 'cancelled';
    const to = url.searchParams.get('to') ?? '';
    if (to && allowedReturn(to)) {
      const target = `${to}${to.includes('?') ? '&' : '?'}result=${result}`;
      return new Response(null, { status: 302, headers: { Location: target } });
    }
    return new Response(
      result === 'paid'
        ? 'Payment received. Thank you! You can close this page and go back to the MotoCare app.'
        : 'Payment cancelled. You can close this page and go back to the MotoCare app.',
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
    );
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!WEBHOOK_SECRET) return new Response('Webhook secret not set', { status: 503 });

  const raw = await req.text();
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  const attrs = event?.data?.attributes;
  if (!(await verified(req.headers.get('Paymongo-Signature') ?? '', raw, !!attrs?.livemode))) {
    return new Response('Invalid signature', { status: 401 });
  }

  // Other events are acknowledged and ignored.
  if (attrs?.type !== 'checkout_session.payment.paid') return Response.json({ ignored: attrs?.type ?? null });

  const session = attrs.data;
  const payment = session?.attributes?.payments?.[0];
  const method = session?.attributes?.payment_method_used ?? payment?.attributes?.source?.type ?? '';
  const amount = Number(payment?.attributes?.amount ?? 0) / 100;

  const { error } = await admin.rpc('record_online_payment', {
    session_id: session?.id ?? '',
    pay_id: payment?.id ?? '',
    pay_method: method,
    paid_amount: amount,
  });
  // A 500 makes PayMongo retry later.
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
});
