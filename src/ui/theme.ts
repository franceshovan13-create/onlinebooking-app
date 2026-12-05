import type { TextStyle } from 'react-native';

// The one source of design values for MotoCare. Screens and components import
// from here; never hardcode a hex colour, radius or font size elsewhere.
// The app is light-only (status bar is dark-content everywhere).

export const colors = {
  // surfaces
  bg: '#F4F4F5', // screen background
  card: '#FFFFFF', // cards, inputs, panels
  soft: '#EDEDEF', // subtle fills: badges, secondary buttons, dividers
  line: '#E4E4E7', // borders and hairlines
  muted: '#D4D4D8', // inactive dots, timeline nodes

  // text
  ink: '#1B1C1E', // primary text
  sub: '#6B7075', // secondary text
  hint: '#9A9EA4', // placeholders, tertiary text
  faint: '#C4C6CA', // unavailable text (closed calendar days)

  // brand (monochrome)
  primary: '#202224', // main buttons, active states
  primaryMuted: '#4B4F55', // secondary filled buttons
  onPrimary: '#FFFFFF', // text/icons on primary or any coloured fill
  onPrimaryMuted: '#A1A5AB', // secondary text on dark surfaces
  onPrimaryFill: 'rgba(255,255,255,0.12)', // translucent pill on dark surfaces
  onPrimaryLine: 'rgba(255,255,255,0.14)', // divider on dark surfaces

  // feedback
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerLine: '#FCA5A5',
  success: '#16A34A',
  successInk: '#15803D',
  successSoft: '#F0FDF4',
  successLine: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FFFBEB',

  backdrop: 'rgba(15,16,18,0.5)', // behind modals and the side menu
} as const;

// Booking status colours (badges, dots). Text uses the colour, fills use it at low opacity.
export const statusColors = {
  Pending: '#F59E0B',
  'In Progress': '#1A73E8',
  Delayed: '#EF4444',
  Completed: '#16A34A',
  Cancelled: '#94A3B8',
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
  card: '0 1px 2px rgba(0, 0, 0, 0.04)', // resting cards
  soft: '0 10px 20px rgba(0, 0, 0, 0.07)', // hero cards
  raised: '0 8px 12px rgba(0, 0, 0, 0.18)', // floating buttons
  overlay: '0 -4px 14px rgba(0, 0, 0, 0.07)', // bottom tab bar
} as const;

export const motion = {
  fast: 150,
  base: 220,
  slow: 400,
} as const;
