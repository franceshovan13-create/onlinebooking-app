import type { TextStyle } from 'react-native';

// The one source of design values for MotoCare. Screens and components import
// from here; never hardcode a hex colour, radius or font size elsewhere.
// The app is light-only (status bar is dark-content everywhere).

export const colors = {
  // surfaces (cool-tinted neutrals)
  bg: '#F3F5F9', // screen background
  card: '#FFFFFF', // cards, inputs, panels
  soft: '#EAEEF4', // subtle fills: badges, secondary buttons, dividers
  line: '#E1E6EE', // borders and hairlines
  muted: '#CBD2DD', // inactive dots, timeline nodes

  // text
  ink: '#111A2E', // primary text (deep navy)
  sub: '#5A6479', // secondary text
  hint: '#8C95A8', // placeholders, tertiary text
  faint: '#C2C9D5', // unavailable text (closed calendar days)

  // brand: deep navy for actions, orange accent for highlights
  primary: '#172554', // main buttons, avatars, hero cards
  primaryMuted: '#3B4A6B', // secondary filled buttons
  onPrimary: '#FFFFFF', // text/icons on primary or any coloured fill
  onPrimaryMuted: '#A9B4CC', // secondary text on dark surfaces
  onPrimaryFill: 'rgba(255,255,255,0.12)', // translucent pill on dark surfaces
  onPrimaryLine: 'rgba(255,255,255,0.14)', // divider on dark surfaces
  accent: '#EA580C', // brand orange: fills behind white icons (book button, progress)
  accentInk: '#C2410C', // orange text/icons on white (links, prices, active tab)
  accentSoft: '#FFF1E7', // tinted fill for selected items
  accentLine: '#FDCBA8', // border for selected items

  // feedback
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerLine: '#FCA5A5',
  success: '#16A34A',
  successInk: '#15803D',
  successSoft: '#F0FDF4',
  successLine: '#BBF7D0',
  warning: '#B45309',
  warningSoft: '#FFFBEB',

  backdrop: 'rgba(10,16,32,0.5)', // behind modals and the side menu
} as const;

// Booking status colours (badges, dots). Text uses the colour, fills use it at low opacity,
// so each shade is dark enough to read as text on white.
export const statusColors = {
  Pending: '#B45309',
  'In Progress': '#2563EB',
  Delayed: '#DC2626',
  Completed: '#15803D',
  Cancelled: '#64748B',
} as const;

// 4-point grid. 12 and 20 recur in the existing layouts, so they are named steps.
export const spacing = {
  xs: 4,
  sm: 8,
  smd: 12,
  md: 16,
  mdl: 20,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8, // small badges
  md: 14, // inputs inside cards, list groups
  lg: 22, // cards and panels
  xl: 30, // hero cards, side menu, tab bar
  full: 999, // pills, chips, round buttons
} as const;

// Text styles. Use these instead of raw font sizes.
export const type = {
  hero: { fontSize: 32, fontWeight: '900', color: colors.ink, letterSpacing: -0.8, lineHeight: 38 }, // big page titles (welcome, login, home)
  display: { fontSize: 28, fontWeight: '900', color: colors.ink, letterSpacing: -0.6 },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  headline: { fontSize: 16, fontWeight: '800', color: colors.ink },
  body: { fontSize: 14, fontWeight: '500', color: colors.ink },
  bodyStrong: { fontSize: 14, fontWeight: '700', color: colors.ink },
  subhead: { fontSize: 13, fontWeight: '500', color: colors.sub },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink },
  caption: { fontSize: 12, fontWeight: '600', color: colors.hint },
  overline: { fontSize: 11, fontWeight: '800', color: colors.hint, letterSpacing: 2 },
} as const satisfies Record<string, TextStyle>;

// boxShadow strings (the legacy shadow*/elevation props are not used).
export const shadows = {
  card: '0 1px 2px rgba(17, 26, 46, 0.04), 0 4px 12px rgba(17, 26, 46, 0.06)', // resting cards (no border, so the shadow defines the edge)
  soft: '0 12px 24px rgba(17, 26, 46, 0.10)', // hero cards
  raised: '0 8px 16px rgba(23, 37, 84, 0.25)', // floating buttons
  accent: '0 8px 18px rgba(234, 88, 12, 0.35)', // the orange book button
  overlay: '0 -4px 16px rgba(17, 26, 46, 0.08)', // bottom tab bar
} as const;

export const motion = {
  fast: 150,
  base: 220,
  slow: 400,
} as const;
