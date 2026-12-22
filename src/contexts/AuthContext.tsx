import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { clearActiveAiCache, clearAiCacheForUid } from '../utils/aiCache';
import { trackEvent } from '../utils/analytics';

const PROMO_NEXT_AT_KEY = 'prompt_master_2_promo_next_at_v1';
const PROMO_ACTIVE_TAB_KEY = 'prompt_master_2_promo_active_v1';

export class AuthActionError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'AuthActionError';
    this.code = code;
  }
}

function mapFirebaseAuthError(err: unknown): AuthActionError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return new AuthActionError('Google sign-in was closed before completing. Try again when ready.', code);
    case 'auth/cancelled-popup-request':
      return new AuthActionError('Previous sign-in window was cancelled. Please try again.', code);
    case 'auth/popup-blocked':
      return new AuthActionError(
        'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
        code
      );
    case 'auth/operation-not-allowed':
      return new AuthActionError(
        'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method). Enable it there or use Continue with Google.',
        code
      );
    case 'auth/unauthorized-domain':
      return new AuthActionError(
        'This domain is not authorized yet in Firebase Console (Authentication → Settings → Authorized domains).',
        code
      );
    case 'auth/email-already-in-use':
      return new AuthActionError('An account with this email already exists. Try signing in instead.', code);
    case 'auth/invalid-email':
      return new AuthActionError('Please enter a valid email address.', code);
    case 'auth/weak-password':
      return new AuthActionError('Password should be at least 6 characters long.', code);
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new AuthActionError(
        'Incorrect email or password. Please check your details or use Reset Password.',
        code
      );
    case 'auth/too-many-requests':
      return new AuthActionError(
        'Too many attempts right now. Please wait a brief moment before trying again.',
        code
      );
    case 'auth/network-request-failed':
      return new AuthActionError(
        'Network issue while contacting authentication service. Please check your connection and try again.',
        code
      );
    default:
      return new AuthActionError(
        'Authentication could not be completed right now. Please try again.',
        code || undefined
      );
  }
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isConfigured: boolean;
  isAuthModalOpen: boolean;
  authModalReason: string | null;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isFirebaseConfigured);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setIsAuthModalOpen(false);
        setAuthModalReason(null);
        try {
          localStorage.removeItem(PROMO_NEXT_AT_KEY);
          localStorage.removeItem(PROMO_ACTIVE_TAB_KEY);
        } catch {
          // Ignore storage errors
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const openAuthModal = useCallback((reason?: string) => {
    setAuthModalReason(reason ?? null);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!auth) {
      throw new AuthActionError('Firebase Authentication is not configured.');
    }
    try {
      await signInWithPopup(auth, googleProvider);
      trackEvent('auth_success', { method: 'google' });
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!auth) {
      throw new AuthActionError('Firebase Authentication is not configured.');
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      trackEvent('auth_success', { method: 'email_signin' });
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      if (!auth) {
        throw new AuthActionError('Firebase Authentication is not configured.');
      }
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const trimmedName = displayName?.trim();
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        trackEvent('auth_success', { method: 'email_register' });
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!auth) {
      throw new AuthActionError('Firebase Authentication is not configured.');
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    const activeUid = auth?.currentUser?.uid ?? null;
    clearAiCacheForUid(activeUid);
    clearActiveAiCache();
    if (!auth) return;
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isConfigured: isFirebaseConfigured,
        isAuthModalOpen,
        authModalReason,
        openAuthModal,
        closeAuthModal,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
