import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';
import { reloadAppAsync } from 'expo';

// Light or dark look, chosen once at startup.
//
// Every screen builds its StyleSheet from theme.ts when its module is first
// loaded, so theme.ts must know the scheme before any screen is imported.
// src/app/index.tsx therefore waits for loadScheme() and only then requires
// the rest of the app. Changing the setting saves it and reloads the app
// (the same idea as the language switch remounting the app).
//
// "system" follows the phone's setting at launch. While the app runs the
// native look is pinned to the chosen scheme, so system chrome (status bar,
// alerts, keyboards) always matches the app's colours.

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

const systemScheme = (): Scheme => (!isServer && Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');
const resolve = (p: ThemePref): Scheme => (p === 'system' ? systemScheme() : p);

export const getScheme = () => scheme;
export const getThemePref = () => pref;

// Reads the saved choice and settles the scheme. Call before loading screens.
export async function loadScheme() {
  if (isServer) return;
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved === 'light' || saved === 'dark' || saved === 'system') pref = saved;
  scheme = resolve(pref);
  if (Platform.OS !== 'web') Appearance.setColorScheme(scheme);
}

// Saves the choice and restarts the app with the new colours.
export async function setThemePref(next: ThemePref) {
  if (next === pref) return;
  await AsyncStorage.setItem(KEY, next).catch(() => {});
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  // Drop the override first so "system" reads the phone's real setting again.
  Appearance.setColorScheme('auto');
  await reloadAppAsync('Appearance changed');
}
