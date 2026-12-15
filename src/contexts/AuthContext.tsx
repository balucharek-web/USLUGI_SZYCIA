import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  buildStoreLoginEmail,
  googleProvider,
  isStoreLoginEmail,
  waitForDocumentVisible,
} from '../lib/firebase';
import { ensureUserAccountRecords } from '../services/firestoreService';
import type { UserProfile } from '../types/domain';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isStoreAccount: boolean;
  assignedStoreId: string | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signInAsStore: (storeNumer: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadAccount = useCallback(async (user: User): Promise<boolean> => {
    try {
      setAuthError(null);
      const email = user.email || '';
      const result = await ensureUserAccountRecords({
        uid: user.uid,
        email,
        displayName: user.displayName || email.split('@')[0] || 'Użytkownik',
      });

      if (isStoreLoginEmail(email)) {
        if (!result.profile || result.profile.role !== 'store' || !result.profile.assignedStoreId) {
          await signOut(auth);
          setProfile(null);
          setIsAdmin(false);
          setAuthError(
            'Konto tego sklepu nie jest poprawnie przypisane w bazie. Skontaktuj się z administratorem.'
          );
          return false;
        }
        setProfile(result.profile);
        setIsAdmin(false);
        return true;
      }

      // Google accounts are strictly for administrators
      if (!result.isAdmin || !result.profile) {
        await signOut(auth);
        setProfile(null);
        setIsAdmin(false);
        setAuthError(
          'Logowanie kontem Google jest dostępne wyłącznie dla administratora. Sklepy logują się numerem sklepu i hasłem.'
        );
        return false;
      }

      setProfile(result.profile);
      setIsAdmin(true);
      return true;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.toLowerCase().includes('client is offline') || rawMsg.toLowerCase().includes('unavailable')) {
        setAuthError(
          'Brak połączenia z bazą Firebase. Sprawdź połączenie z internetem i odśwież stronę.'
        );
      } else {
        setAuthError('Nie udało się załadować profilu użytkownika. Spróbuj ponownie.');
      }
      setProfile(null);
      setIsAdmin(false);
      return false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        await waitForDocumentVisible();
        if (cancelled) return;
        const ok = await loadAccount(user);
        if (cancelled) return;
        setFirebaseUser(ok ? user : null);
      } else {
        setFirebaseUser(null);
        setProfile(null);
        setIsAdmin(false);
      }
      if (!cancelled) {
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [loadAccount]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return await loadAccount(cred.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Logowanie Google nie powiodło się.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return false;
    }
  }, [loadAccount]);

  const signInAsStore = useCallback(
    async (storeNumer: string, password: string): Promise<boolean> => {
      setAuthError(null);
      try {
        const email = buildStoreLoginEmail(storeNumer);
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return await loadAccount(cred.user);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          setAuthError(
            'Nieprawidłowy numer sklepu lub hasło (lub administrator nie ustawił jeszcze hasła dla tego sklepu w Firebase).'
          );
        } else if (code === 'auth/operation-not-allowed') {
          setAuthError(
            'Logowanie sklepów (Email/Password) wymaga włączenia dostawcy Email/Password w konsoli Firebase projektu uslugi-szycia.'
          );
        } else if (code === 'auth/too-many-requests') {
          setAuthError('Zbyt wiele nieudanych prób logowania. Odczekaj chwilę i spróbuj ponownie.');
        } else {
          setAuthError(err instanceof Error ? err.message : 'Logowanie sklepu nie powiodło się.');
        }
        return false;
      }
    },
    [loadAccount]
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadAccount(firebaseUser);
    }
  }, [firebaseUser, loadAccount]);

  const isStoreAccount = Boolean(
    firebaseUser && !isAdmin && profile?.role === 'store' && profile?.assignedStoreId
  );
  const assignedStoreId = isStoreAccount ? profile?.assignedStoreId || null : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        isAdmin,
        isStoreAccount,
        assignedStoreId,
        loading,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInAsStore,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
