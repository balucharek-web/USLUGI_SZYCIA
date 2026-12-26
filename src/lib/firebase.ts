import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signOut,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore';

// Dedicated Firebase project provided by owner: uslugi-szycia
const firebaseConfig = {
  apiKey: 'AIzaSyBEUBwae3DItWQHfUyFHy_ReoHknsdHP-A',
  authDomain: 'uslugi-szycia.firebaseapp.com',
  projectId: 'uslugi-szycia',
  storageBucket: 'uslugi-szycia.firebasestorage.app',
  messagingSenderId: '104253482374',
  appId: '1:104253482374:web:4c27d67df516579dccf807',
};

export const FIRESTORE_DATABASE_ID = 'ai-studio-uslugiszycia-fa1c5179-ca46-4855-ae9e-bb9812721f72';

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function initFirestoreClient(): Firestore {
  // Force HTTP long-polling to prevent 10s WebChannel stalls inside cross-origin iframes,
  // mobile LTE carriers, and restrictive proxies.
  // Inside embedded iframes (e.g. preview reloads on mobile), use memoryLocalCache to avoid
  // IndexedDB multi-tab primary-lease lockups across suspended iframe instances.
  if (isEmbeddedIframe()) {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          localCache: memoryLocalCache(),
        },
        FIRESTORE_DATABASE_ID
      );
    } catch {
      return getFirestore(app, FIRESTORE_DATABASE_ID);
    }
  }

  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          localCache: memoryLocalCache(),
        },
        FIRESTORE_DATABASE_ID
      );
    } catch {
      return getFirestore(app, FIRESTORE_DATABASE_ID);
    }
  }
}

export const db = initFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Immediately nudge Firestore to reconnect when a mobile device regains connectivity or resumes foreground
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void enableNetwork(db).catch(() => {});
      }
    });
  }
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'baluch.arek@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const STORE_LOGIN_EMAIL_DOMAIN = 'uslugi-szycia.local';

export function normalizeStoreNumerForLogin(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_-]/g, '').toLowerCase();
}

export function buildStoreLoginEmail(storeNumer: string): string {
  const clean = normalizeStoreNumerForLogin(storeNumer);
  if (!clean) {
    throw new Error('Podaj poprawny numer sklepu.');
  }
  return `sklep.${clean}@${STORE_LOGIN_EMAIL_DOMAIN}`;
}

export function isStoreLoginEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${STORE_LOGIN_EMAIL_DOMAIN}`));
}

/**
 * Provisions a real Firebase Auth Email/Password account for a store using an isolated
 * secondary Firebase app instance so the logged-in Google Admin session stays intact.
 */
export async function provisionStoreFirebaseAccount(
  storeNumer: string,
  password: string
): Promise<{ uid: string; email: string }> {
  const email = buildStoreLoginEmail(storeNumer);
  if (password.length < 8) {
    throw new Error('Hasło sklepu musi mieć co najmniej 8 znaków (zalecane bezpieczeństwo).');
  }

  const secondaryName = 'store-account-provisioner';
  const secondaryApp =
    getApps().find((a) => a.name === secondaryName) ??
    initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    const uid = cred.user.uid;
    await signOut(secondaryAuth);
    return { uid, email };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error(
        `Konto logowania dla sklepu ${storeNumer} (${email}) już istnieje w Firebase Auth. Jeśli chcesz zmienić jego hasło, usuń konto ${email} w konsoli Firebase (Authentication → Users) i utwórz je tutaj ponownie.`
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Logowanie Email/Password nie jest jeszcze włączone w projekcie Firebase uslugi-szycia (Authentication → Sign-in method → Email/Password → Enable).'
      );
    }
    if (code === 'auth/weak-password') {
      throw new Error('Hasło jest zbyt słabe — użyj co najmniej 6 znaków.');
    }
    throw err;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    isSignedIn: boolean;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      isSignedIn: Boolean(auth.currentUser),
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
    },
    operationType,
    path,
  };
  if (import.meta.env.DEV) {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  } else {
    console.error(`Firestore Error (${operationType})`);
  }
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Clears local IndexedDB Firestore cache on logout for shared store devices.
 * Returns true if IndexedDB persistence was cleared and the caller should reload the app
 * (since a terminated Firestore instance cannot be reused).
 */
export async function clearFirestoreOfflineCacheOnLogout(): Promise<boolean> {
  if (isEmbeddedIframe()) return false;
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
    return true;
  } catch {
    return false;
  }
}

function isTransientOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code || '';
  return (
    code === 'unavailable' ||
    error.message.includes('the client is offline') ||
    error.message.includes('Could not reach Cloud Firestore backend')
  );
}

export function waitForDocumentVisible(): Promise<void> {
  if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') {
        document.removeEventListener('visibilitychange', onVisible);
        resolve();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
  });
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isTransientOfflineError(error)) {
      console.warn('Firestore działa w trybie offline — oczekiwanie na połączenie z serwerem.');
    }
  }
}

void waitForDocumentVisible().then(() => testConnection());
