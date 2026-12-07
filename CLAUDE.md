# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

See [AGENTS.md](AGENTS.md) for Expo-specific rules (Expo SDK 57 — check versioned docs before touching Expo/RN APIs, use `npx expo install` for packages, never hand-edit `ios/`/`android/`).

## Project

MotoCare — online booking and repair tracking app for C-19 Motor Shop (a capstone project). Expo (React Native + Expo Router) front end, Supabase (Postgres, Auth, Realtime, Edge Functions) back end. Three roles in `profiles.role`: `customer`, `staff` (front desk / admin) and `mechanic`.

## Commands

```bash
npm install
npx expo start -c        # dev server; -c clears cache (needed after editing .env)
npx expo lint            # lint (ESLint flat config in eslint.config.js)
npx tsc --noEmit         # typecheck
npx expo export --platform web --output-dir <tmp>   # catches static-render/bundling errors
```

There is no test suite. Run lint and typecheck before declaring work done. `supabase/functions/` is Deno code and is excluded from both.

Setup: copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`. `src/lib/supabase.ts` throws at startup if they are missing. Only the anon key belongs in `.env`.

## Architecture

**Navigation is not route-based.** Expo Router has a single page, `src/app/index.tsx`, which acts as a state machine: auth loading → `WelcomeScreen` → `LoginScreen` (login / sign-up / code-based password reset) → fetch `profiles` row → `AppShell`. Inside `AppShell` (`src/screens/AppShell.tsx`), "screens" are switched with a `screen` state value (`Screen` type in `src/lib/types.ts`). `AppShell` derives `isStaff` / `isMechanic` / `isCustomer` and picks the bottom tabs per role: customers get Home/Status/Book/History/Garage (Book is the `primary` tab), staff get Jobs/Customers/History/Services, mechanics get My jobs/History. There is no side menu; the avatar opens `ProfilePanel` (account, garage shortcut, log out). To add a screen: extend the `Screen` union, render it conditionally in `AppShell`, and add it to `tabs` for the relevant role.

**Data flow.** `src/hooks/useAppData.ts` (`useAppData(profile)`) loads everything in one fetch and re-fetches on Realtime changes to `bookings` and `notifications`. Bookings reference `profiles` twice, so embeds must name the foreign key (`profiles!bookings_customer_id_fkey`, `profiles!bookings_assigned_mechanic_id_fkey`). Notifications are filtered to the signed-in user (staff may read all of them; `HistoryDetail` loads a booking's full activity itself). Staff also get `people` (all profiles). `AppShell` builds one `AppCtx` (role flags, role-filtered bookings/bikes, derived active/closed lists, `sync`, `say` for flash banners, `go` for navigation) and passes it to every screen as `ctx`. Screens write directly with `supabase.from(...)` and then call `ctx.sync()`. Use `confirmAction` (`src/lib/confirm.ts`) before irreversible actions; `Alert` buttons do not work on web.

**Security lives in the database.** RLS decides what each user can see, so the client relies on it for scoping. Roles are only changed server-side: `set_user_role()` lets staff toggle customer ↔ mechanic; staff accounts are set by SQL (`update public.profiles set role = 'staff' where email = ...`). Booking rules are triggers on `bookings`: `prepare_booking` validates inserts (dates in Philippine time via `shop_today()`) and overwrites price/status/owner; `guard_booking_update` enforces which columns each role may change and the allowed status moves (Pending → In Progress/Cancelled/No-show, In Progress → Delayed/Completed/Cancelled, Delayed → In Progress/Completed/Cancelled; Completed/Cancelled/No-show are closed; only staff mark a No-show, on or after the booked day). Pending bookings can be rescheduled (`service_date`/`time_slot`) by the customer (from tomorrow) or staff (from today). New and rescheduled dates go through `check_booking_slot()`, which also rejects closed days: `shop_closures` rows (holidays, managed by staff on the Services tab) and `shop_closed_weekdays()`. `after_booking_change` writes `notifications` (customer on status changes and reschedules, mechanic on assignment and reschedules, every staff account when a customer books, cancels or reschedules) and updates the bike's odometer on completion. Every notification row is queued for email and sent by the `send-notification-email` Edge Function (Resend; needs the `RESEND_API_KEY` / `EMAIL_FROM` secrets).

**Database changes go in `supabase/migrations/`** as timestamped SQL files, reviewed before they are applied to the live project. [schema.sql](schema.sql) is a full snapshot for rebuilding from scratch: it drops and recreates every table (deletes all data). Regenerate it from the live database after migrations are applied. Use the Supabase MCP server (`.mcp.json`, project "MotoCare") to inspect the live schema and run advisors.

**Client/DB constants that must stay in sync** (`src/lib/constants.ts`): `TIME_SLOTS` must match the list in `check_booking_slot()`, `MAX_ADVANCE_DAYS` must match `shop_today() + 90` in the same function, `CLOSED_WEEKDAYS` must match `shop_closed_weekdays()`, and `SERVICE_INTERVAL_KM` must match `+ 3000` in `after_booking_change()`. `DEV_VIEW_SWITCH` lets staff preview customer screens and must be `false` for release.

**React Compiler is on** (`app.json` experiments) and its lint rules are enforced: don't call `setState` synchronously inside `useEffect` or read refs during render. Derive values during render, set state in async callbacks, or mount components only while open.

**Design system.** The look is flat and quiet: white surfaces on a near-white background, hairline borders instead of shadows, forest-black for actions and selected states, emerald green for highlights, links, active tabs and pressed states. `src/ui/theme.ts` is the single source of design tokens: `colors` (forest-black `primary` for actions, selected states and the dark Home card, green-tinted `primarySoft`; emerald `accent` is a fill only, with `onAccent` text on it; `accentInk` is the readable green for links, active tabs and list icons on white; `accentTrack` is the progress track on dark; `pressed` is the green pressed-state fill; plus danger/success/warning/info tints), `statusColors`, `spacing` (4-pt grid), `radius`, `type` (text styles), `shadows` (minimal `boxShadow` strings; no legacy `shadow*`/`elevation` props) and `motion`. Never hardcode a colour outside `theme.ts`. Build UI from the shared components in `src/ui/`: `ScreenHeader` (title block at the top of every tab screen), `Section` (overline heading with optional link), `Card` (tones default/muted/danger) and `Divider`, `ListGroup`/`ListRow` (grouped rows with icon, subtitle, meta, right slot, chevron) and `InfoRow` (label/value pairs for details and summaries), `Button`/`ButtonRow` (variants primary, accent (emerald with dark text, only for a flow's key action such as confirming a booking), secondary, soft, outline, success, warning, danger, dangerOutline; sizes sm/md/lg, where lg is the call to action on full-page screens; `iconRight` for forward arrows), `IconButton` (round icon-only button; tones soft/outline/primary), `TextField` (optional `icon` and `secure` show/hide toggle), `Chip` (optional `count`), `Banner` (error/ok/warning/info, optional title), `StatusBadge`/`Badge`, `Avatar`, `Sheet` (native page sheet for panels), `EmptyState`. `BikeCard` takes children for actions; `serviceReminder` is reused on Home, which shows `ServiceGauge` (react-native-svg dial of km to next service) on the dark bike card. Screen-specific styles live in a `StyleSheet` at the bottom of each file, using theme tokens. The app is light-only.

## Team workflow (from README)

Work on feature branches (`feature/...`) and merge to `main` through PRs reviewed by a teammate.
