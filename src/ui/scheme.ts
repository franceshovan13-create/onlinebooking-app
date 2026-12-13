import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';
import { reloadAppAsync } from 'expo';

// Light or dark look, chosen at startup.
//
// Every screen builds its StyleSheet from theme.ts when its module is first
// loaded, so theme.ts must know the scheme before any screen is imported.
// src/app/index.tsx therefore waits for loadScheme() and only then requires
// the rest of the app. Changing the setting saves it and reloads the app
// (the same idea as the language switch remounting the app).
//
// "system" follows the phone's setting: it is read at launch, and while the
// app runs a change of the phone's setting reloads the app with the new
// colours.
//
// The native appearance is never overridden (Appearance.setColorScheme). An
// override survives an in-app reload, and while it is set
// Appearance.getColorScheme() reports the pinned value instead of the phone's
// real one, which made "system" stay dark after switching away from Dark.
// Keyboards follow the app's scheme through `keyboardAppearance` instead.

export type ThemePref = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export const THEME_PREFS: { key: ThemePref; label: string; icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline' }[] = [
  { key: 'system', label: 'System', icon: 'phone-portrait-outline' },
  { key: 'light', label: 'Light', icon: 'sunny-outline' },
  { key: 'dark', label: 'Dark', icon: 'moon-outline' },
];

const KEY = 'motocare.theme';
const isServer = typeof window === 'undefined';

let pref: ThemePref = 'system';
let scheme: Scheme = 'light';
let reloading = false;

const toScheme = (s: string | null | undefined): Scheme => (s === 'dark' ? 'dark' : 'light');
const systemScheme = (): Scheme => (isServer ? 'light' : toScheme(Appearance.getColorScheme()));
const resolve = (p: ThemePref): Scheme => (p === 'system' ? systemScheme() : p);

export const getScheme = () => scheme;
export const getThemePref = () => pref;

function reload() {
  if (reloading) return;
  reloading = true;
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  reloadAppAsync('Appearance changed').catch(() => {
    reloading = false;
  });
}

// Reads the saved choice and settles the scheme. Call before loading screens.
export async function loadScheme() {
  if (isServer) return;
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved === 'light' || saved === 'dark' || saved === 'system') pref = saved;
  // Clear any override left by an older build in this same process.
  if (Platform.OS !== 'web') Appearance.setColorScheme('unspecified');
  scheme = resolve(pref);

  // Follow the phone while the app runs.
  Appearance.addChangeListener(({ colorScheme }) => {
    if (pref === 'system' && toScheme(colorScheme) !== scheme) reload();
  });
}

// Saves the choice and restarts the app with the new colours.
export async function setThemePref(next: ThemePref) {
  if (next === pref) return;
  await AsyncStorage.setItem(KEY, next).catch(() => {});
  reload();
}
