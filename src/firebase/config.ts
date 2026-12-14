import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import appletConfig from '../../firebase-applet-config.json';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  recaptchaSiteKey?: string;
}

function resolveConfig(): FirebaseAppletConfig | null {
  const envKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  if (envKey && import.meta.env.VITE_FIREBASE_PROJECT_ID) {
    return {
      apiKey: envKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${import.meta.env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || appletConfig.firestoreDatabaseId,
      recaptchaSiteKey: import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || '',
    };
  }

  if (
    appletConfig &&
    appletConfig.apiKey &&
    appletConfig.projectId &&
    appletConfig.projectId !== 'remixed-project-id'
  ) {
    return appletConfig as FirebaseAppletConfig;
  }

  return null;
}

export const firebaseConfigData = resolveConfig();
export const isFirebaseConfigured = Boolean(firebaseConfigData);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let appCheckInstance: AppCheck | null = null;

if (firebaseConfigData) {
  appInstance = getApps().length ? getApps()[0] : initializeApp(firebaseConfigData);
  authInstance = getAuth(appInstance);

  const dbId = firebaseConfigData.firestoreDatabaseId || '(default)';
  try {
    dbInstance = initializeFirestore(
      appInstance,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      dbId
    );
  } catch {
    dbInstance = getFirestore(appInstance, dbId);
  }

  storageInstance = getStorage(appInstance);

  if (typeof window !== 'undefined' && firebaseConfigData.recaptchaSiteKey) {
    try {
      appCheckInstance = initializeAppCheck(appInstance, {
        provider: new ReCaptchaV3Provider(firebaseConfigData.recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      // App Check optional in local preview if reCAPTCHA key isn't provisioned yet
    }
  }
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;
export const storage = storageInstance;
export const appCheck = appCheckInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function testFirestoreConnection(): Promise<'ok' | 'offline' | 'unconfigured'> {
  if (!dbInstance) return 'unconfigured';
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
    return 'ok';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration — Firestore client is offline.');
      return 'offline';
    }
    return 'ok';
  }
}

testFirestoreConnection();
