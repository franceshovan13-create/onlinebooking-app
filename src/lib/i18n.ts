import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fil } from './i18n.fil';

// App language: English (the source text) or Filipino.
//
// Wrap user-facing text in t('English text'). The English text is the key:
// a missing Filipino translation simply shows the English. Values go in
// braces: t('Booking {ticket} received', { ticket }). Add translations to
// i18n.fil.ts.
//
// The root (src/app/index.tsx) remounts the app when the language changes, so
// every screen renders again with the new language. Messages written by the
// database (notifications, error messages) stay in English.

export type Lang = 'en' | 'fil';
export const LANGUAGES: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'fil', label: 'Filipino' },
];

const KEY = 'motocare.lang';
let current: Lang = 'en';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export const getLang = () => current;

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  if (typeof window !== 'undefined') AsyncStorage.setItem(KEY, lang).catch(() => {});
  notify();
}

// Reads the saved choice once at startup.
export async function loadLang() {
  if (typeof window === 'undefined') return;
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if ((saved === 'en' || saved === 'fil') && saved !== current) {
    current = saved;
    notify();
  }
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

// The current language; re-renders when it changes.
export const useLang = () => useSyncExternalStore(subscribe, getLang, () => 'en' as Lang);

export function t(text: string, vars?: Record<string, string | number>) {
  const out = current === 'fil' ? (fil[text] ?? text) : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
