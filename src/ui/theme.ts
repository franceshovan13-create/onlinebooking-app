import type { TextStyle } from 'react-native';

// The one source of design values for MotoCare. Screens and components import
// from here; never hardcode a hex colour, radius or font size elsewhere.
// The app is light-only (status bar is dark-content everywhere).
//
// Look: flat and quiet. White surfaces on a near-white background, hairline
// borders instead of shadows, forest-black for actions, emerald green for
// highlights, links, active tabs and pressed states.

export const colors = {
  // surfaces (soft neutral greys with a hint of green)
  bg: '#F6F7F6', // screen background
  card: '#FFFFFF', // cards, inputs, panels
  soft: '#ECEFEC', // subtle fills: badges, soft buttons
  line: '#E2E6E2', // borders and hairlines
  muted: '#CFD5D0', // inactive dots, timeline nodes, progress track

  // text
  ink: '#0E1411', // primary text (green-black)
  sub: '#5C665F', // secondary text
  hint: '#98A19A', // placeholders, tertiary text
  faint: '#CBD1CC', // unavailable text (closed calendar days)

  // brand: forest-black for actions and dark cards, emerald green for highlights
  primary: '#111814', // main buttons, avatars, selected chips/days/slots, dark bike card
  primaryMuted: '#26302A', // secondary filled buttons
  primarySoft: '#ECFDF5', // green-tinted fill behind icons, selected option cards
  onPrimary: '#FFFFFF', // text/icons on primary or any dark fill
  onPrimaryFill: 'rgba(255,255,255,0.18)', // translucent pill on a dark fill
  onPrimaryMuted: '#9AA69E', // secondary text on dark surfaces
  onPrimaryLine: 'rgba(255,255,255,0.12)', // hairlines and progress track on dark surfaces
  onPrimaryWarn: '#FCD34D', // service reminder text on dark surfaces
  accent: '#10B981', // emerald: key action buttons, progress, active dots (fill only, never text on white)
  onAccent: '#0E1411', // text/icons on the emerald fill (7:1 contrast)
  accentInk: '#047857', // green text/icons on white: links, active tabs, list icons
  accentSoft: '#ECFDF5', // tinted fill for highlighted items
  accentLine: '#A7F3D0', // border for highlighted items
  accentTrack: 'rgba(16,185,129,0.22)', // unfilled progress track on dark surfaces
  brand: '#16A34A', // MotoCare green: onboarding and sign-in buttons, active dots, input focus border (white text on it)
  brandPressed: '#15803D', // brand buttons while pressed; green icons on brandSoft
  brandSoft: '#DCFCE7', // soft green container behind onboarding icons
  brandLine: '#BBF7D0', // border around brandSoft containers
  onBrand: '#FFFFFF', // text/icons on the brand fill
  hero: '#0F1A14', // dark forest hero behind the onboarding slides
  glass: 'rgba(22, 163, 74, 0.16)', // translucent emerald disc on the dark hero
  glassLine: '#22C55E', // bright green ring and icon on the dark hero
  selected: '#16A34A', // green fill behind a picked time slot or drop-off window (white bold text on it)
  onSelected: '#FFFFFF', // text/icons on the selected fill
  pressed: '#E3F5EC', // pressed rows, options and tiles
  star: '#D97706', // filled rating stars (amber, 3:1 on white)

  // feedback
  danger: '#DC2626',
  dangerInk: '#B91C1C',
  dangerSoft: '#FEF2F2',
  dangerLine: '#FECACA',
  success: '#16A34A',
  successInk: '#15803D',
  successSoft: '#F0FDF4',
  successLine: '#BBF7D0',
  warning: '#B45309',
  warningSoft: '#FFFBEB',
  warningLine: '#FDE68A',
  info: '#1D4ED8',
  infoSoft: '#EFF6FF',
  infoLine: '#BFDBFE',

  backdrop: 'rgba(14,20,17,0.4)', // behind modals
} as const;

// Booking status colours (badges, dots). Text uses the colour, fills use it at low opacity,
// so each shade is dark enough to read as text on white.
export const statusColors = {
  Pending: '#B45309',
  'In Progress': '#1D4ED8',
  Delayed: '#DC2626',
  Completed: '#15803D',
  Cancelled: '#64748B',
  'No-show': '#7C3AED',
} as const;

// 4-point grid. 12 and 20 recur in the layouts, so they are named steps.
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
  sm: 6, // small badges
  md: 10, // inputs, buttons, list rows
  lg: 16, // cards and panels
  xl: 20, // large media
  xxl: 24, // sheet-like cards (login form card overlapping the hero)
  sheet: 32, // top corners of the onboarding bottom sheet
  full: 999, // pills, chips, round buttons
} as const;

// Text styles. Use these instead of raw font sizes.
export const type = {
  hero: { fontSize: 30, fontWeight: '700', color: colors.ink, letterSpacing: -0.6, lineHeight: 36 }, // welcome / login titles
  display: { fontSize: 26, fontWeight: '700', color: colors.ink, letterSpacing: -0.5, lineHeight: 32 }, // screen titles
  title: { fontSize: 20, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
  headline: { fontSize: 16, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, fontWeight: '400', color: colors.ink, lineHeight: 21 },
  bodyStrong: { fontSize: 15, fontWeight: '600', color: colors.ink },
  subhead: { fontSize: 14, fontWeight: '400', color: colors.sub, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', color: colors.ink },
  caption: { fontSize: 12, fontWeight: '500', color: colors.hint },
  overline: { fontSize: 12, fontWeight: '600', color: colors.sub, letterSpacing: 0.4, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

// boxShadow strings (the legacy shadow*/elevation props are not used).
// Kept minimal: most surfaces use a hairline border instead.
export const shadows = {
  card: '0 1px 2px rgba(15, 23, 42, 0.04)', // resting cards (with a border)
  raised: '0 4px 12px rgba(15, 23, 42, 0.08)', // floating elements
  focus: '0 0 0 3px rgba(22, 163, 74, 0.15)', // soft green ring around a focused input
} as const;

export const motion = {
  fast: 150,
  base: 220,
  slow: 400,
} as const;
