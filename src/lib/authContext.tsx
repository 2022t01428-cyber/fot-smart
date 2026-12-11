import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, createUniversityGoogleProvider } from './firebase.ts';
import { apiFetch, ApiError } from './api.ts';
import { isValidStudentEmail } from '../shared/validation.ts';
import { UI_STRINGS } from '../shared/strings.ts';
import type { Role, UserDoc } from '../shared/types.ts';

function extractFirebaseAuthError(err: unknown): { code: string; message: string } {
  if (err instanceof ApiError) {
    return { code: `api/${err.status}`, message: err.message };
  }
  const rawCode =
    typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
  const rawMessage = err instanceof Error ? err.message : String(err || 'Authentication failed.');

  switch (rawCode) {
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        message: `This preview domain (${window.location.hostname}) is not yet authorized in Firebase Authentication for unicanteen-83bc5.`,
      };
    case 'auth/popup-blocked':
      return {
        code: rawCode,
        message: 'Sign-in popup was blocked by your browser.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code: rawCode,
        message: 'Google sign-in popup was closed before completing authentication.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        message: 'Previous sign-in popup was superseded. Please try again.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code: rawCode,
        message: 'Incorrect staff email or password.',
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        message: 'This sign-in method is not enabled in Firebase Authentication Console.',
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        message: 'This account has been disabled in Firebase Authentication.',
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        message: 'Too many failed attempts. Wait a few minutes and try again.',
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        message: 'Network error reaching Firebase Authentication. Check your connection.',
      };
    default:
      return { code: rawCode || 'auth/unknown', message: rawMessage };
  }
}

interface AuthActionResult {
  ok: boolean;
  needsOnboarding?: boolean;
  profile?: UserDoc | null;
  role?: Role;
  redirecting?: boolean;
  errorCode?: string;
  error?: string;
}

interface AuthState {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  profile: UserDoc | null;
  role: Role | null;
  needsOnboarding: boolean;
  pendingAcademicRequest: unknown | null;
  redirectError: { code?: string; message: string } | null;
  signInWithUniversityGoogle: () => Promise<AuthActionResult>;
  signInWithUniversityGoogleRedirect: () => Promise<AuthActionResult>;
  signInAdmin: (email: string, password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [pendingAcademicRequest, setPendingAcademicRequest] = useState<unknown | null>(null);
  const [redirectError, setRedirectError] = useState<{ code?: string; message: string } | null>(null);

  const authFlowLockRef = useRef(false);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await apiFetch<{
        uid: string;
        email: string;
        role: Role;
        needsOnboarding: boolean;
        profile: UserDoc | null;
        pendingAcademicRequest: unknown | null;
      }>('/api/auth/me');
      setRole(res.role);
      setProfile(res.profile);
      setNeedsOnboarding(res.needsOnboarding);
      setPendingAcademicRequest(res.pendingAcademicRequest);
    } catch {
      setProfile(null);
      setRole(null);
      setNeedsOnboarding(false);
      setPendingAcademicRequest(null);
    }
  }, []);

  const completeStudentSession = useCallback(async (user: FirebaseUser): Promise<AuthActionResult> => {
    const email = user.email || '';
    if (!user.emailVerified || !isValidStudentEmail(email)) {
      await signOut(auth).catch(() => {});
      return {
        ok: false,
        errorCode: 'auth/restricted-domain',
        error: email
          ? `Signed in as ${email}. ${UI_STRINGS.restrictedDomainError}`
          : UI_STRINGS.restrictedDomainError,
      };
    }

    const idToken = await user.getIdToken(true);
    const sessionRes = await apiFetch<{
      ok: boolean;
      role: Role;
      needsOnboarding: boolean;
      profile: UserDoc | null;
    }>('/api/auth/session', {
      method: 'POST',
      headers: { 'X-Firebase-Auth': idToken },
      body: JSON.stringify({ idToken, portal: 'student' }),
    });

    setRole(sessionRes.role);
    setProfile(sessionRes.profile);
    setNeedsOnboarding(sessionRes.needsOnboarding);
    return {
      ok: true,
      role: sessionRes.role,
      needsOnboarding: sessionRes.needsOnboarding,
      profile: sessionRes.profile,
    };
  }, []);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        const redirectCred = await getRedirectResult(auth);
        if (redirectCred?.user && active) {
          authFlowLockRef.current = true;
          try {
            const res = await completeStudentSession(redirectCred.user);
            if (!res.ok && res.error) {
              setRedirectError({ code: res.errorCode, message: res.error });
            }
          } catch (err) {
            const parsed = extractFirebaseAuthError(err);
            setRedirectError({ code: parsed.code, message: parsed.message });
            await signOut(auth).catch(() => {});
          } finally {
            authFlowLockRef.current = false;
          }
        }
      } catch (err) {
        if (active) {
          const parsed = extractFirebaseAuthError(err);
          setRedirectError({ code: parsed.code, message: parsed.message });
        }
      }
    };

    void init();

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        if (!authFlowLockRef.current) {
          await refreshProfile();
        }
      } else {
        setProfile(null);
        setRole(null);
        setNeedsOnboarding(false);
        setPendingAcademicRequest(null);
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [completeStudentSession, refreshProfile]);

  const signInWithUniversityGoogleRedirect = async (): Promise<AuthActionResult> => {
    setRedirectError(null);
    try {
      const provider = createUniversityGoogleProvider();
      await signInWithRedirect(auth, provider);
      return { ok: true, redirecting: true };
    } catch (err) {
      const parsed = extractFirebaseAuthError(err);
      return { ok: false, errorCode: parsed.code, error: parsed.message };
    }
  };

  const signInWithUniversityGoogle = async (): Promise<AuthActionResult> => {
    setRedirectError(null);
    authFlowLockRef.current = true;
    try {
      const provider = createUniversityGoogleProvider();
      const cred = await signInWithPopup(auth, provider);
      return await completeStudentSession(cred.user);
    } catch (err) {
      const parsed = extractFirebaseAuthError(err);
      if (
        parsed.code === 'auth/popup-blocked' ||
        parsed.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        authFlowLockRef.current = false;
        return await signInWithUniversityGoogleRedirect();
      }
      await signOut(auth).catch(() => {});
      return { ok: false, errorCode: parsed.code, error: parsed.message };
    } finally {
      authFlowLockRef.current = false;
    }
  };

  const signInAdmin = async (email: string, password: string): Promise<AuthActionResult> => {
    authFlowLockRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const idToken = await cred.user.getIdToken(true);
      const sessionRes = await apiFetch<{
        ok: boolean;
        role: Role;
        profile: UserDoc | null;
      }>('/api/auth/session', {
        method: 'POST',
        headers: { 'X-Firebase-Auth': idToken },
        body: JSON.stringify({ idToken, portal: 'admin' }),
      });
      setRole(sessionRes.role);
      setProfile(sessionRes.profile);
      setNeedsOnboarding(false);
      return { ok: true, role: sessionRes.role, profile: sessionRes.profile };
    } catch (err) {
      await signOut(auth).catch(() => {});
      const parsed = extractFirebaseAuthError(err);
      return { ok: false, errorCode: parsed.code, error: parsed.message };
    } finally {
      authFlowLockRef.current = false;
    }
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await signOut(auth).catch(() => {});
    setProfile(null);
    setRole(null);
    setNeedsOnboarding(false);
    setRedirectError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        role,
        needsOnboarding,
        pendingAcademicRequest,
        redirectError,
        signInWithUniversityGoogle,
        signInWithUniversityGoogleRedirect,
        signInAdmin,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
