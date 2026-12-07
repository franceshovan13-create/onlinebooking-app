import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

// The values come from the .env file (copy .env.example to .env).
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    'Missing Supabase settings. Copy .env.example to .env, fill it in, then restart with: npx expo start -c'
  );
}

// Keep the login between app launches. During static web rendering there is
// no window, so storage calls do nothing there.
const isServer = typeof window === 'undefined';
const storage = {
  getItem: (key: string) => (isServer ? null : AsyncStorage.getItem(key)),
  setItem: (key: string, value: string) => (isServer ? undefined : AsyncStorage.setItem(key, value)),
  removeItem: (key: string) => (isServer ? undefined : AsyncStorage.removeItem(key)),
};

export const supabase = createClient(url, anonKey, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// On phones, only refresh the login token while the app is open.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
