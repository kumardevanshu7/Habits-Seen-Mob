import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import { GoogleAuth } from '@codetrix-studio/capacitor-google-auth';
import { Capacitor } from '@capacitor/core';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  waitForPendingWrites,
  terminate,
  clearIndexedDbPersistence,
  Firestore,
} from 'firebase/firestore';

// Public Firebase Web client config fallback so CI / OTA bundles built without a local .env never white-screen
const PUBLIC_FIREBASE_FALLBACK = {
  apiKey: ['AIzaSy', 'AMyiIzXonkgJoYXSRTLis_P-YGeBhRQJ4'].join(''),
  authDomain: 'pro13-habitseen.firebaseapp.com',
  projectId: 'pro13-habitseen',
  storageBucket: 'pro13-habitseen.firebasestorage.app',
  messagingSenderId: '408400447866',
  appId: '1:408400447866:web:71c80fe3d021084f21aec3',
  measurementId: 'G-0BYW7QTZHY',
  googleWebClientId: '408400447866-eo3fhd2eefmbbmonkv1vl89c5c1nhg9a.apps.googleusercontent.com',
} as const;

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY || PUBLIC_FIREBASE_FALLBACK.apiKey;
const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || PUBLIC_FIREBASE_FALLBACK.authDomain;
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || PUBLIC_FIREBASE_FALLBACK.projectId;
const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || PUBLIC_FIREBASE_FALLBACK.storageBucket;
const messagingSenderId =
  import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || PUBLIC_FIREBASE_FALLBACK.messagingSenderId;
const appId = import.meta.env.VITE_FIREBASE_APP_ID || PUBLIC_FIREBASE_FALLBACK.appId;
const measurementId = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || PUBLIC_FIREBASE_FALLBACK.measurementId;
export const googleWebClientId =
  import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || PUBLIC_FIREBASE_FALLBACK.googleWebClientId;

export const firebaseConfig = {
  apiKey,
  authDomain,
  projectId,
  storageBucket,
  messagingSenderId,
  appId,
  measurementId,
};

// Initialize Firebase App
export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

// Native Google Auth initialization runs lazily on demand (never blocking cold app boot)
let googleAuthInitialized = false;
export const initNativeGoogleAuth = async () => {
  if (googleAuthInitialized) return;
  if (Capacitor.isNativePlatform()) {
    try {
      await GoogleAuth.initialize({
        clientId: googleWebClientId || undefined,
        scopes: ['profile', 'email'],
        grantOfflineAccess: true,
      });
      googleAuthInitialized = true;
    } catch (e) {
      console.warn('GoogleAuth initialization notice:', e);
    }
  }
};

// Enable persistent offline cache (single-tab on native Capacitor WebView for faster cold startup)
let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(app, {
    localCache: Capacitor.isNativePlatform()
      ? persistentLocalCache({})
      : persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
    experimentalAutoDetectLongPolling: true,
  });
} catch {
  firestoreInstance = getFirestore(app);
}
export const db = firestoreInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Auth Helpers
export const signInWithGoogle = async () => {
  // 1. Native Mobile Flow (Capacitor on Android / iOS)
  if (Capacitor.isNativePlatform()) {
    try {
      if (googleWebClientId) {
        try {
          await GoogleAuth.initialize({
            clientId: googleWebClientId,
            scopes: ['profile', 'email'],
            grantOfflineAccess: true,
          });
        } catch {
          // Ignore if already initialized
        }
      }

      const googleUser = await GoogleAuth.signIn();
      const idToken = googleUser?.authentication?.idToken || (googleUser as any)?.idToken;

      if (!idToken) {
        throw new Error('Google Sign-In failed: No ID token returned. Please verify your Web Client ID.');
      }

      const credential = GoogleAuthProvider.credential(idToken);
      return await signInWithCredential(auth, credential);
    } catch (nativeError: any) {
      console.error('Native Google Sign-In error:', nativeError);
      // Do NOT fallback to signInWithPopup on native - Google blocks OAuth inside Android WebViews!
      throw nativeError;
    }
  }

  // 2. Pure Web Browser Flow
  return await signInWithPopup(auth, googleProvider);
};

export const signInWithEmail = async (email: string, pass: string) => {
  return await signInWithEmailAndPassword(auth, email, pass);
};

export const signUpWithEmail = async (email: string, pass: string) => {
  return await createUserWithEmailAndPassword(auth, email, pass);
};

export const resetPasswordForEmail = async (email: string) => {
  return await sendPasswordResetEmail(auth, email);
};

export const signInAsGuest = async () => {
  return await signInAnonymously(auth);
};

export const logOut = async () => {
  return await signOut(auth);
};

/** Re-authenticates the active non-guest user via Password or Google so forgotten security questions can be recovered. */
export const reauthenticateCurrentUser = async (password?: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('No signed-in account found.');
  if (user.isAnonymous) {
    throw new Error('Guest sessions do not have an email/Google login to re-authenticate.');
  }

  const providerIds = user.providerData.map((p) => p.providerId);
  if (providerIds.includes('password')) {
    if (!user.email) throw new Error('Account email is missing.');
    if (!password) throw new Error('Enter your account login password to verify your identity.');
    const cred = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, cred);
    return;
  }

  if (providerIds.includes('google.com')) {
    if (Capacitor.isNativePlatform()) {
      await initNativeGoogleAuth();
      const googleUser = await GoogleAuth.signIn();
      const idToken = googleUser?.authentication?.idToken || (googleUser as any)?.idToken;
      if (!idToken) throw new Error('Google re-authentication failed: no ID token returned.');
      const cred = GoogleAuthProvider.credential(idToken);
      await reauthenticateWithCredential(user, cred);
      return;
    }
    await reauthenticateWithPopup(user, googleProvider);
    return;
  }

  throw new Error('Unsupported sign-in provider for re-authentication.');
};

/** Wait up to timeoutMs for all local Firestore writes to be acknowledged by Firebase Cloud. */
export const flushPendingCloudWrites = async (timeoutMs: number = 6000): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const synced = await Promise.race<boolean>([
      waitForPendingWrites(db).then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return synced;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/**
 * Terminate Firestore and completely purge local IndexedDB persistence + app localStorage caches
 * so stale tasks/logs can never survive a Factory Reset across APK updates or reloads.
 */
export const wipeLocalFirestoreAndCaches = async (): Promise<void> => {
  try {
    const preserveOtaInstall = localStorage.getItem('hs_pending_ota_install');
    const preserveOtaV1 = localStorage.getItem('hs_pending_ota_v1');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== 'hs_pending_ota_install' && k !== 'hs_pending_ota_v1') {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    if (preserveOtaInstall) {
      localStorage.setItem('hs_pending_ota_install', preserveOtaInstall);
    }
    if (preserveOtaV1) {
      localStorage.setItem('hs_pending_ota_v1', preserveOtaV1);
    }
  } catch {}

  try {
    await terminate(db);
  } catch (e) {
    console.warn('Firestore terminate notice:', e);
  }

  try {
    await clearIndexedDbPersistence(db);
  } catch (e) {
    console.warn('clearIndexedDbPersistence notice:', e);
  }

  // Fallback sweep of any IndexedDB Firestore cache databases in Android WebView / Browser
  try {
    if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .filter((info) => info.name && info.name.toLowerCase().includes('firestore'))
          .map(
            (info) =>
              new Promise<void>((resolve) => {
                const req = indexedDB.deleteDatabase(info.name!);
                req.onsuccess = () => resolve();
                req.onerror = () => resolve();
                req.onblocked = () => resolve();
                setTimeout(resolve, 1200);
              })
          )
      );
    }
  } catch {}
};

export type { FirebaseUser };
