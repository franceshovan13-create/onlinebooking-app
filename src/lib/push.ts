import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { supabase } from './supabase';

// Push notifications (phones only). The database queues a push for every
// notification row and the send-push Edge Function delivers it to each device
// registered here. Tapping a push opens the same place as tapping the
// notification in the bell (AppShell).
//
// Needs a development or store build: Expo Go on Android can't receive push.
// The token is tied to the EAS project id (app.json extra.eas.projectId, set
// by `eas init`); Android also needs FCM credentials uploaded to EAS.

export type PushData = { notificationId?: string; bookingId?: string | null; kind?: string };

const supported = Platform.OS !== 'web' && Device.isDevice && !(Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient);

if (supported) {
  // A push that arrives while the app is open still shows as a banner; the bell
  // updates at the same time through Realtime.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
  });
}

let myToken: string | null = null;

// Asks for permission (once; the OS remembers the answer) and saves this
// device's token for the signed-in user. Never throws: push is optional.
export async function registerPush() {
  if (!supported) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Booking updates',
        importance: AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.warn('Push notifications are off: no EAS projectId (run `npx eas-cli@latest init`).');
      return;
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
    if (error) throw error;
    myToken = token;
  } catch (e) {
    console.warn('Could not register for push notifications:', e);
  }
}

// Called on logout, so the next person on this phone doesn't get these pushes.
export async function unregisterPush() {
  if (!myToken) return;
  const token = myToken;
  myToken = null;
  try {
    await supabase.rpc('unregister_push_token', { p_token: token });
    await Notifications.setBadgeCountAsync(0);
  } catch (e) {
    console.warn('Could not remove push token:', e);
  }
}

// Keeps the app icon badge equal to the unread count in the bell.
export function setBadge(count: number) {
  if (supported) Notifications.setBadgeCountAsync(count).catch(() => {});
}

// Calls onOpen for a push the user tapped: the one that launched the app (if
// any) and every later one. Returns the unsubscribe function.
export function listenForPushTaps(onOpen: (data: PushData) => void) {
  if (!supported) return () => {};
  const handle = (response: Notifications.NotificationResponse | null) => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    // Cleared so the same tap isn't handled again when the app remounts (language change).
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    onOpen((response.notification.request.content.data ?? {}) as PushData);
  };
  Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
