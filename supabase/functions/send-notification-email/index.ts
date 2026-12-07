// Sends queued MotoCare notifications by email through a Gmail account (SMTP).
//
// Called by the database (ping_email_sender trigger) after notifications are
// inserted. The request body is ignored: the function only sends rows the
// database has already queued, so calling it cannot send arbitrary email.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   GMAIL_USER          the Gmail address that sends, e.g. yourshop@gmail.com
//   GMAIL_APP_PASSWORD  a 16-character Google app password (needs 2-Step Verification),
//                       not the normal Gmail password
// Without both, rows are marked 'skipped'. Edge Functions block ports 25 and
// 587, so this uses Gmail's SSL port 465. Gmail allows about 500 emails a day.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6';

type Row = { id: string; user_id: string; booking_id: string | null; subject: string };
type Booking = {
  id: string;
  ticket: string;
  service_title: string;
  service_date: string;
  time_slot: string;
  status: string;
  delay_reason: string;
  cancel_reason: string;
  mechanic_notes: string;
  final_price: number | null;
  price: number;
  walk_in_bike?: string; // guest walk-ins have no motorcycle row
  walk_in_plate?: string;
  motorcycles: { model: string; plate: string } | null;
};

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
// Pasted secrets sometimes carry spaces or quotation marks around the address.
const RAW_GMAIL_USER = Deno.env.get('GMAIL_USER') ?? '';
const GMAIL_USER = RAW_GMAIL_USER.trim().replace(/^["']+|["']+$/g, '').trim();
// e.g. "yo***@gmail.com", so a failed login shows which account it tried without exposing it.
const maskedUser = () => {
  const [name, domain] = GMAIL_USER.split('@');
  return `${name.slice(0, 2)}***@${domain ?? '(no @domain)'}${RAW_GMAIL_USER !== GMAIL_USER ? ', spaces/quotes removed' : ''}`;
};
// Google shows app passwords in groups of four; the spaces are not part of it.
const GMAIL_APP_PASSWORD = Deno.env.get('GMAIL_APP_PASSWORD')?.replace(/\s/g, '');

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const peso = (n: number) => `PHP ${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
const dateLabel = (key: string) =>
  new Date(`${key}T00:00:00+08:00`).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });

function buildEmail(name: string, row: Row, b: Booking | undefined) {
  const lines: [string, string][] = [];
  if (b) {
    lines.push(['Ticket', b.ticket], ['Service', b.service_title], ['Schedule', `${dateLabel(b.service_date)}, ${b.time_slot}`], ['Status', b.status]);
    if (b.motorcycles) lines.push(['Motorcycle', `${b.motorcycles.model} (${b.motorcycles.plate})`]);
    else if (b.walk_in_bike) lines.push(['Motorcycle', `${b.walk_in_bike} (${b.walk_in_plate}), walk-in`]);
    if (b.status === 'Delayed' && b.delay_reason) lines.push(['Reason for delay', b.delay_reason]);
    if (b.status === 'Cancelled' && b.cancel_reason) lines.push(['Reason', b.cancel_reason]);
    if (b.status === 'Completed') {
      lines.push(['Total', peso(b.final_price ?? b.price)]);
      if (b.mechanic_notes) lines.push(['Mechanic notes', b.mechanic_notes]);
    }
  }

  const text = [`Hi ${name},`, '', row.subject, '', ...lines.map(([k, v]) => `${k}: ${v}`), '', 'Open the MotoCare app for details.', '', 'C-19 Motor Shop'].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f4f4f5;padding:24px;color:#1b1c1e">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:24px;border:1px solid #e4e4e7">
    <p style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#6b7075;margin:0 0 12px">MOTOCARE · C-19 MOTOR SHOP</p>
    <p style="margin:0 0 8px">Hi ${esc(name)},</p>
    <h2 style="font-size:18px;margin:0 0 16px">${esc(row.subject)}</h2>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${lines.map(([k, v]) => `<tr><td style="padding:8px 0;color:#6b7075;border-top:1px solid #ededef">${esc(k)}</td><td style="padding:8px 0;text-align:right;font-weight:bold;border-top:1px solid #ededef">${esc(v)}</td></tr>`).join('')}
    </table>
    <p style="font-size:13px;color:#6b7075;margin:20px 0 0">Open the MotoCare app for details. This is an automatic message; please do not reply.</p>
  </div></body></html>`;
  return { subject: `MotoCare: ${row.subject}`, text, html };
}

async function mark(id: string, email_status: 'sent' | 'failed' | 'skipped', email_error: string | null) {
  await supabase.from('notifications').update({ email_status, email_error, email_sent_at: new Date().toISOString() }).eq('id', id);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const { data: rows, error } = await supabase.rpc('claim_pending_emails', { max_rows: 20 });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const queue = (rows ?? []) as Row[];
  if (queue.length === 0) return Response.json({ sent: 0 });

  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    await Promise.all(queue.map((r) => mark(r.id, 'skipped', 'GMAIL_USER or GMAIL_APP_PASSWORD is not set')));
    return Response.json({ sent: 0, skipped: queue.length });
  }

  const userIds = [...new Set(queue.map((r) => r.user_id))];
  const bookingIds = [...new Set(queue.map((r) => r.booking_id).filter((x): x is string => !!x))];
  const [{ data: people }, { data: bookings }] = await Promise.all([
    supabase.from('profiles').select('id, email, full_name').in('id', userIds),
    bookingIds.length
      ? supabase
          .from('bookings')
          .select('id, ticket, service_title, service_date, time_slot, status, delay_reason, cancel_reason, mechanic_notes, final_price, price, walk_in_bike, walk_in_plate, motorcycles(model, plate)')
          .in('id', bookingIds)
      : Promise.resolve({ data: [] }),
  ]);
  const personById = new Map((people ?? []).map((p) => [p.id, p]));
  const bookingById = new Map(((bookings ?? []) as unknown as Booking[]).map((b) => [b.id, b]));

  const smtp = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
  });

  let sent = 0;
  for (const row of queue) {
    const person = personById.get(row.user_id);
    if (!person?.email) {
      await mark(row.id, 'skipped', 'No email address');
      continue;
    }
    const mail = buildEmail(person.full_name || 'there', row, row.booking_id ? bookingById.get(row.booking_id) : undefined);
    try {
      await smtp.sendMail({ from: `MotoCare <${GMAIL_USER}>`, to: person.email, subject: mail.subject, text: mail.text, html: mail.html });
      sent++;
      await mark(row.id, 'sent', null);
    } catch (e) {
      // Login failures: show which account was tried (masked) and the password length (an app password has 16 letters).
      const hint = /Invalid login/.test(String(e)) ? ` [user ${maskedUser()}; password ${GMAIL_APP_PASSWORD.length} chars]` : '';
      await mark(row.id, 'failed', (String(e).slice(0, 220) + hint).slice(0, 300));
    }
  }
  smtp.close();
  return Response.json({ sent, total: queue.length });
});
