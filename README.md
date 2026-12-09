# MotoCare

Online booking and repair tracking app for C-19 Motor Shop.
Built with Expo (React Native + Expo Router) and Supabase.

## Run it

1. Install Node.js (LTS) and Git.
2. `npm install`
3. Copy `.env.example` to `.env` and fill in the Supabase URL and anon key
   (ask your teammate, do not commit `.env`).
4. `npm run go`, then scan the QR code with Expo Go (`npm run go -- -c`
   clears the cache; do that after editing `.env`). Plain `npx expo start`
   waits for a development build instead of Expo Go.

## Where things are

```
src/
  app/index.tsx            Entry point: loading -> login -> app
  screens/
    WelcomeScreen.tsx      Welcome slides (shown before login)
    LoginScreen.tsx        Login and sign up
    AppShell.tsx           Header, avatar, tab bar, profile panel
    customer/              Home, Book, Status, Garage
    staff/                 Jobs, Services
    shared/                History (customers and staff)
  ui/                      Reusable pieces + styles.ts (all styles)
  hooks/useAppData.ts      Loads data from Supabase + live updates
  lib/
    supabase.ts            Supabase connection (reads .env)
    types.ts               TypeScript types
    constants.ts           Time slots, colours, settings
    format.ts              Date / money helpers
    auth.ts                logout
```

## Database

`schema.sql` (in the Supabase SQL Editor) creates the tables, the security
rules (Row Level Security) and the triggers. Running it again DELETES all data.

To make an account a staff account:

```sql
update public.profiles set role = 'staff' where email = 'staff@motocare.com';
```

## Edge Functions and outside services

The Edge Functions live in `supabase/functions/`. Deploy each one from the
Supabase dashboard or with `supabase functions deploy <name>`:

| Function | JWT verification | Secrets |
| --- | --- | --- |
| `send-notification-email` | off | `GMAIL_USER`, `GMAIL_APP_PASSWORD` |
| `delete-account` | on | none |
| `create-payment` | on | `PAYMONGO_SECRET_KEY` |
| `paymongo-webhook` | off | `PAYMONGO_WEBHOOK_SECRET`, optional `APP_WEB_ORIGINS` |

**Online payment (PayMongo).** Create a PayMongo account and copy its secret
key (`sk_test_...` while testing). Add a webhook for the event
`checkout_session.payment.paid` pointing at
`https://<project>.supabase.co/functions/v1/paymongo-webhook`, and save its
signing secret (`whsk_...`) as `PAYMONGO_WEBHOOK_SECRET`. For the web app, set
`APP_WEB_ORIGINS` to its address (for example `http://localhost:8081`) so
PayMongo can send the browser back to it. Until the keys are set, "Pay online"
tells customers to pay at the shop.

**Google sign-in.** In Google Cloud, create an OAuth client (type "Web
application") with the redirect URI
`https://<project>.supabase.co/auth/v1/callback`. In Supabase, go to
Authentication → Sign In / Providers → Google, enable it and paste the client
ID and secret. Then go to Authentication → URL Configuration and add these
redirect URLs: `motocare://auth`, the `exp://...` address Expo Go shows during
development, and the web app's address.

**Profile photos** go in the `avatars` Storage bucket, which the migration
creates. The image picker is a native module, so after installing it you need
a new development build (Expo Go already includes it).

## Team workflow

- Work on your own branch: `git checkout -b feature/what-you-are-doing`
- `git pull` before you start, commit small and often
- Open a Pull Request and let your teammate check it before merging to `main`
- Tell each other which files you are editing
