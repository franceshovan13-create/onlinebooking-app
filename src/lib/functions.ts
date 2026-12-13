import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { t } from './i18n';
import { supabase } from './supabase';

// Calls a Supabase Edge Function as the signed-in user and returns its JSON.
// The functions answer errors as { error: "message" }; that message is thrown.
export async function callFunction<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      const json = await error.context.json().catch(() => null);
      if (json?.error) message = json.error;
    }
    throw new Error(message);
  }
  return data as T;
}

// Pays a completed job online (PayMongo checkout: GCash, Maya, card).
// Phones open the checkout in an in-app browser that closes itself when the
// payment is done; the web app goes to the checkout page and PayMongo sends
// the browser back afterwards. The booking turns paid when PayMongo confirms
// the payment (webhook), which reaches the app as a live update.
// Resolves to 'paid', 'cancelled' or 'left' (the web app is navigating away).
export async function payOnline(bookingId: string): Promise<'paid' | 'cancelled' | 'left'> {
  const returnUrl = Platform.OS === 'web' ? window.location.origin : Linking.createURL('payment');
  const { checkout_url } = await callFunction<{ checkout_url: string }>('create-payment', { booking_id: bookingId, return_url: returnUrl });
  if (!checkout_url) throw new Error(t('Could not start the payment.'));

  if (Platform.OS === 'web') {
    window.location.assign(checkout_url);
    return 'left';
  }
  const result = await WebBrowser.openAuthSessionAsync(checkout_url, returnUrl);
  return result.type === 'success' && result.url.includes('result=paid') ? 'paid' : 'cancelled';
}
