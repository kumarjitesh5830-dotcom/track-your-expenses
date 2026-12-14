import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '../firebase/config';
import type { UserProfile } from '../types/finance';
import {
  checkIsAdminUser,
  ensureUserProfile,
  updateUserProfileDoc,
  wipeUserSubcollections,
} from '../services/firestoreService';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isConfigured: boolean;
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signupWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: (rememberMe?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerificationState: () => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateDisplayProfile: (displayName: string, photoURL?: string) => Promise<void>;
  deleteAccountCompletely: (currentPassword?: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Please allow popups for this site and retry.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console -> Authentication -> Sign-in method.';
    case 'auth/unauthorized-domain':
      return `This domain (${typeof window !== 'undefined' ? window.location.hostname : ''}) is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/requires-recent-login':
      return 'For your security, please reauthenticate before performing this sensitive action.';
    default:
      return err instanceof Error ? err.message : 'Authentication request failed.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const hydrateInFlightRef = useRef<Map<string, Promise<UserProfile | null>>>(new Map());
  const pendingDisplayNameByEmailRef = useRef<Map<string, string>>(new Map());

  const hydrateUser = useCallback(async (user: User | null): Promise<UserProfile | null> => {
    if (!user) {
      setProfile(null);
      setIsAdmin(false);
      return null;
    }

    const inFlight = hydrateInFlightRef.current.get(user.uid);
    if (inFlight) {
      return inFlight;
    }

    const promise = (async () => {
      try {
        const emailKey = (user.email || '').trim().toLowerCase();
        const pendingName = emailKey ? pendingDisplayNameByEmailRef.current.get(emailKey) : undefined;
        if (pendingName && emailKey) {
          pendingDisplayNameByEmailRef.current.delete(emailKey);
        }
        const prof = await ensureUserProfile(user.uid, {
          displayName: pendingName || user.displayName || user.email?.split('@')[0] || 'Account Owner',
          email: user.email || '',
          photoURL: user.photoURL || undefined,
        });
        setProfile(prof);
        const adminFlag = await checkIsAdminUser(user.uid, user.email, user.emailVerified);
        setIsAdmin(adminFlag);
        return prof;
      } catch (e) {
        console.error('Failed to hydrate user profile:', e);
        return null;
      } finally {
        hydrateInFlightRef.current.delete(user.uid);
      }
    })();

    hydrateInFlightRef.current.set(user.uid, promise);
    return promise;
  }, []);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await hydrateUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateUser]);

  const loginWithEmail = useCallback(async (email: string, password: string, rememberMe: boolean) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    setFirebaseUser(cred.user);
    await hydrateUser(cred.user);
  }, [hydrateUser]);

  const signupWithEmail = useCallback(async (fullName: string, email: string, password: string) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    pendingDisplayNameByEmailRef.current.set(trimmedEmail.toLowerCase(), trimmedName);
    try {
      const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      await updateProfile(cred.user, { displayName: trimmedName });
      await sendEmailVerification(cred.user);
      setFirebaseUser(cred.user);
      await hydrateUser(cred.user);
    } catch (err) {
      pendingDisplayNameByEmailRef.current.delete(trimmedEmail.toLowerCase());
      throw err;
    }
  }, [hydrateUser]);

  const loginWithGoogle = useCallback(async (rememberMe = true) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
    const cred = await signInWithPopup(auth, googleProvider);
    setFirebaseUser(cred.user);
    await hydrateUser(cred.user);
  }, [hydrateUser]);

  const logout = useCallback(async () => {
    if (!auth) return;
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
    setIsAdmin(false);
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth?.currentUser) throw new Error('No active user session.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationState = useCallback(async (): Promise<boolean> => {
    if (!auth?.currentUser) return false;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    setFirebaseUser({ ...auth.currentUser } as User);
    if (auth.currentUser.emailVerified) {
      await hydrateUser(auth.currentUser);
      return true;
    }
    return false;
  }, [hydrateUser]);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    if (!auth?.currentUser || !auth.currentUser.email) {
      throw new Error('Password change requires an email/password account.');
    }
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
    await reauthenticateWithCredential(auth.currentUser, credential);
    await updatePassword(auth.currentUser, newPassword);
  }, []);

  const updateDisplayProfile = useCallback(
    async (displayName: string, photoURL?: string) => {
      if (!auth?.currentUser) throw new Error('Not signed in.');
      await updateProfile(auth.currentUser, {
        displayName: displayName.trim(),
        photoURL: photoURL || auth.currentUser.photoURL,
      });
      await updateUserProfileDoc(auth.currentUser.uid, {
        displayName: displayName.trim(),
        photoURL: photoURL || auth.currentUser.photoURL || undefined,
      });
      await hydrateUser(auth.currentUser);
    },
    [hydrateUser]
  );

  const deleteAccountCompletely = useCallback(async (currentPassword?: string) => {
    if (!auth?.currentUser || !db) throw new Error('Not signed in.');
    const user = auth.currentUser;
    const isGoogleOnly = user.providerData.some((p) => p.providerId === 'google.com') && !currentPassword;
    if (isGoogleOnly) {
      await reauthenticateWithPopup(user, googleProvider);
    } else if (currentPassword && user.email) {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
    }
    await wipeUserSubcollections(user.uid);
    await deleteDoc(doc(db, 'users', user.uid));
    await deleteUser(user);
    setFirebaseUser(null);
    setProfile(null);
    setIsAdmin(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth?.currentUser) await hydrateUser(auth.currentUser);
  }, [hydrateUser]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        isAdmin,
        isConfigured: isFirebaseConfigured,
        loginWithEmail,
        signupWithEmail,
        loginWithGoogle,
        logout,
        sendResetEmail,
        resendVerification,
        refreshVerificationState,
        changePassword,
        updateDisplayProfile,
        deleteAccountCompletely,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
