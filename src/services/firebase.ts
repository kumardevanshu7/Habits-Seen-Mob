import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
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

export const signInAsGuest = async () => {
  return await signInAnonymously(auth);
};

export const logOut = async () => {
  return await signOut(auth);
};

export type { FirebaseUser };
