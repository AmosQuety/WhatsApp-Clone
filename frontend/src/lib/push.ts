/**
 * Push notifications (Android, via Firebase Cloud Messaging).
 *
 * The backend sends with FCM, so the app registers its native FCM token.
 * This needs a development or production build with google-services.json;
 * Expo Go can't receive remote pushes, so there it quietly does nothing.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AuthStorage } from '../utils/storage';
import { api } from '../api';

const PUSH_TOKEN_KEY = 'pushToken';
const PUSH_ENABLED_KEY = 'pushEnabled';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const inExpoGo = Constants.executionEnvironment === 'storeClient';

export async function isPushEnabled() {
  return (await AuthStorage.getItem(PUSH_ENABLED_KEY)) !== 'false';
}

/** Asks for permission and saves this phone's token on the server. Returns false if it couldn't. */
export async function registerForPush(): Promise<boolean> {
  if (Platform.OS !== 'android' || !Device.isDevice || inExpoGo) return false;
  try {
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: Notifications.AndroidImportance.HIGH,
    });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return false;

    const { data: token } = await Notifications.getDevicePushTokenAsync();
    if (typeof token !== 'string') return false;
    await api.savePushToken(token);
    await AuthStorage.setItem(PUSH_TOKEN_KEY, token);
    await AuthStorage.setItem(PUSH_ENABLED_KEY, 'true');
    return true;
  } catch (e) {
    console.log('Push registration skipped:', (e as Error).message);
    return false;
  }
}

/** Removes this phone's token from the server (sign out, or notifications turned off). */
export async function unregisterPush(opts: { remember?: boolean } = {}) {
  const token = await AuthStorage.getItem(PUSH_TOKEN_KEY);
  if (token) {
    try {
      await api.removePushToken(token);
    } catch {
      // Best effort: a stale token is cleaned up by the server when FCM rejects it.
    }
    await AuthStorage.deleteItem(PUSH_TOKEN_KEY);
  }
  if (opts.remember) await AuthStorage.setItem(PUSH_ENABLED_KEY, 'false');
}

export const pushSupportedHere = () => Platform.OS === 'android' && !inExpoGo;
