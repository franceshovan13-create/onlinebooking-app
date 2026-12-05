# MotoCare

Online booking and repair tracking app for C-19 Motor Shop.
Built with Expo (React Native + Expo Router) and Supabase.

## Run it

1. Install Node.js (LTS) and Git.
2. `npm install`
3. Copy `.env.example` to `.env` and fill in the Supabase URL and anon key
   (ask your teammate, do not commit `.env`).
4. `npx expo start -c`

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

## Team workflow

- Work on your own branch: `git checkout -b feature/what-you-are-doing`
- `git pull` before you start, commit small and often
- Open a Pull Request and let your teammate check it before merging to `main`
- Tell each other which files you are editing
