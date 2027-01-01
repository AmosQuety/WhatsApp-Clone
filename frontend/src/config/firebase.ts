import { initializeApp, getApps, getApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { Platform } from 'react-native';

/**
 * Firebase web config (these values are public by design; access is controlled
 * by the security rules in backend/firebase.rules). Only Auth and Firestore are used:
 * photos go through the backend to Cloudinary.
 *
 * For local testing against the Firebase emulators, set in frontend/.env:
 *   EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=localhost   (or your computer's LAN IP)
 *   EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-prism     (must match the backend)
 */
const EMULATOR_HOST = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'whatsapp-e2189';

const firebaseConfig = {
  apiKey: 'AIzaSyAnCQ0bc745_BmXHIhmNrEZBLEKRUNsFE8',
  authDomain: 'whatsapp-e2189.firebaseapp.com',
  projectId,
  storageBucket: 'whatsapp-e2189.firebasestorage.app',
  messagingSenderId: '821719888216',
  appId: '1:821719888216:web:6058939427',
};

// Initialize Firebase App eagerly
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

/* eslint-disable @typescript-eslint/no-require-imports -- the auth module must be loaded per platform at runtime */
let _auth: any = null;

export function getFirebaseAuth() {
  if (!_auth) {
    if (Platform.OS === 'web') {
      const { getAuth } = require('firebase/auth');
      _auth = getAuth(app);
    } else {
      // Native: initializeAuth with AsyncStorage persistence (avoids the SDK 53 registry crash)
      const { initializeAuth, getReactNativePersistence } = require('@firebase/auth');
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      try {
        _auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
      } catch {
        // Fast refresh: auth already initialized
        const { getAuth } = require('@firebase/auth');
        _auth = getAuth(app);
      }
    }
    if (EMULATOR_HOST) {
      // Metro needs a fixed string inside each require(), so choose between two calls.
      const { connectAuthEmulator } = Platform.OS === 'web' ? require('firebase/auth') : require('@firebase/auth');
      connectAuthEmulator(_auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    }
  }
  return _auth;
}
/* eslint-enable @typescript-eslint/no-require-imports */

export const db = getFirestore(app);
if (EMULATOR_HOST) connectFirestoreEmulator(db, EMULATOR_HOST, 8080);

export default app;
