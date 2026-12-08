import type { TextStyle } from 'react-native';

// The one source of design values for MotoCare. Screens and components import
// from here; never hardcode a hex colour, radius or font size elsewhere.
// The app is light-only (status bar is dark-content everywhere).
//
// Look: "Alpine Garage & Warm Stone". Flat and quiet: white cards on a warm
// stone background, hairline borders instead of shadows, deep cypress pine for
// actions, moss sage for highlights, links and active tabs, obsidian pine for
// dark surfaces, and a warm copper accent on the instrument-style gauge.

export const colors = {
  // surfaces (warm stone neutrals)
  bg: '#F5F4F0', // warm alabaster stone: screen background
  card: '#FFFFFF', // cards, inputs, panels
  soft: '#EEEDE8', // subtle fills: badges, soft buttons
  line: '#E4E4E7', // stone hairline: borders
  muted: '#D4D4D8', // inactive dots, timeline nodes, progress track

  // text
  ink: '#18181B', // matte asphalt: primary text
  sub: '#71717A', // warm slate: secondary text
  hint: '#A1A1AA', // placeholders, tertiary text
  faint: '#D4D4D8', // unavailable text (closed calendar days)

  // brand: cypress pine for actions, moss sage for highlights, obsidian pine for dark surfaces
  primary: '#1B4332', // deep cypress pine: main buttons, avatars, selected chips/days
  primaryPressed: '#133024', // primary buttons while pressed
  primaryMuted: '#2D4A3C', // secondary filled buttons
  primarySoft: '#E8EFEA', // muted eucalyptus: fill behind icons, selected option cards
  onPrimary: '#FFFFFF', // text/icons on primary or any dark fill
  onPrimaryFill: 'rgba(255,255,255,0.14)', // translucent pill on a dark fill
  onPrimaryMuted: '#9CA8A1', // secondary text on dark surfaces
  onPrimaryLine: 'rgba(255,255,255,0.12)', // hairlines and progress track on dark surfaces
  onPrimaryWarn: '#F0A04B', // warm copper text on dark surfaces (service reminders)
  dark: '#0D1612', // obsidian pine: dark bike card, staff overview hero, login hero
  accent: '#2D6A4F', // moss sage fill: key action buttons, progress, active dots
  onAccent: '#FFFFFF', // text/icons on the moss sage fill
  accentInk: '#2D6A4F', // moss sage text/icons on white: links, active tabs, list icons
  accentSoft: '#E8EFEA', // tinted fill for highlighted / unread items
  accentLine: '#C5D6CB', // border for highlighted items
  accentTrack: 'rgba(64,145,108,0.22)', // unfilled progress track on dark surfaces
  gauge: '#40916C', // moss sage arc on the dark odometer gauge
  gaugeCopper: '#D97706', // warm copper: gauge major ticks and the due/overdue arc
  brand: '#1B4332', // onboarding and sign-in buttons, active dots, input focus border (white text on it)
  brandPressed: '#133024', // brand buttons while pressed; green icons on brandSoft
  brandSoft: '#E8EFEA', // soft eucalyptus container behind onboarding icons
  brandLine: '#C5D6CB', // border around brandSoft containers
  onBrand: '#FFFFFF', // text/icons on the brand fill
  hero: '#0D1612', // obsidian pine hero behind the onboarding slides
  glass: 'rgba(64, 145, 108, 0.16)', // translucent sage disc on the dark hero
  glassLine: '#40916C', // sage ring and icon on the dark hero
  selected: '#2D6A4F', // moss sage fill/border on a picked time slot or drop-off window (white bold text on it)
  onSelected: '#FFFFFF', // text/icons on the selected fill
  pressed: '#E8EFEA', // pressed rows, options and tiles
  star: '#D97706', // filled rating stars (copper/amber, 3:1 on white)

  // feedback
  danger: '#DC2626',
  dangerInk: '#B91C1C',
  dangerSoft: '#FEF2F2',
  dangerLine: '#FECACA',
  success: '#2D6A4F',
  successInk: '#1B4332',
  successSoft: '#E8EFEA',
  successLine: '#C5D6CB',
  warning: '#B45309',
  warningSoft: '#FFFBEB',
  warningLine: '#FDE68A',
  info: '#1D4ED8',
  infoSoft: '#EFF6FF',
  infoLine: '#BFDBFE',

  backdrop: 'rgba(13,22,18,0.4)', // behind modals
} as const;

// Booking status colours (badges, dots). Text uses the colour, fills use it at low opacity,
// so each shade is dark enough to read as text on white.
export const statusColors = {
  Pending: '#B45309',
  'In Progress': '#1D4ED8',
  Delayed: '#DC2626',
  Completed: '#2D6A4F',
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
  card: '0 1px 2px rgba(24, 24, 27, 0.04)', // resting cards (with a border)
  raised: '0 4px 12px rgba(24, 24, 27, 0.08)', // floating elements
  focus: '0 0 0 3px rgba(45, 106, 79, 0.18)', // soft sage ring around a focused input
} as const;

export const motion = {
  fast: 150,
  base: 220,
  slow: 400,
  gauge: 900, // the service gauge filling up
  pressScale: 0.97, // how far tappable buttons and cards shrink while held
  pressIn: 90, // ms to shrink on touch
  spring: { damping: 18, stiffness: 380, mass: 0.6 }, // quick, barely-bouncing spring back on release
  slide: 24, // px a step or slide drifts sideways while it fades in
} as const;
