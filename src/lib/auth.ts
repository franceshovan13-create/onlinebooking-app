import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { unregisterPush } from './push';
import { supabase } from './supabase';

// Removes this phone's push token first, while the session can still do it.
export const logout = async () => {
  await unregisterPush();
  return supabase.auth.signOut();
};

// Google sign-in (Supabase OAuth, implicit flow: the tokens come back in the
// redirect URL's #fragment).
//
// Setup (once): Supabase dashboard -> Authentication -> Sign In / Providers ->
// Google: enable it with a Google Cloud OAuth client ID and secret. Under
// Authentication -> URL Configuration add the redirect URLs: motocare://auth
// (installed app), the exp://... URL Expo Go prints for development, and the
// web app's address. New Google users get a customer profile from their
// Google name (handle_new_user()); they add a mobile number in Profile.

// Phones: opens Google in an in-app browser and signs in when it returns.
// Web: the whole page goes to Google and comes back (see completeWebOAuth).
// Resolves to false if the user closed the browser.
export async function signInWithGoogle(): Promise<boolean> {
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) throw error;
    return true;
  }
  const redirectTo = Linking.createURL('auth');
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;
  await sessionFromUrl(result.url);
  return true;
}

async function sessionFromUrl(url: string) {
  const params = new URLSearchParams(url.split('#')[1] ?? url.split('?')[1] ?? '');
  const problem = params.get('error_description') ?? params.get('error');
  if (problem) throw new Error(problem.replace(/\+/g, ' '));
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) throw new Error('Google sign-in did not finish. Please try again.');
  const { error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) throw error;
}

// Web only: after Google sends the browser back, read the tokens from the
// address bar, sign in and tidy the address. Call once at startup.
export async function completeWebOAuth() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const { hash } = window.location;
  if (!hash.includes('access_token=') && !hash.includes('error=')) return;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  await sessionFromUrl(`#${hash.slice(1)}`);
}
