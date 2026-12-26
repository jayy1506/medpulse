import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getApiUrl } from '../api/client';
import {
  getSessionToken,
  getSessionUser,
  setSessionAuth,
  updateSessionUser,
  clearAllAuthAndUserCaches
} from '../utils/authSession';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(() => {
    const token = getSessionToken();
    return token ? getSessionUser() : null;
  });

  const [token, setToken] = useState(() => getSessionToken());

  // Always verify active session token with backend on mount before rendering protected routes
  const [loading, setLoading] = useState(() => Boolean(getSessionToken()));
  const [authError, setAuthError] = useState(null);

  // Verify session token with /api/auth/me on mount (survives page refresh, rejects expired/invalid tokens)
  useEffect(() => {
    const activeToken = getSessionToken();
    if (!activeToken) {
      clearAllAuthAndUserCaches();
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    fetch(getApiUrl('/api/auth/me'), {
      method: 'GET',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${activeToken}`
      },
      signal: controller.signal
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Session expired or invalid');
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data && data.success && data.user) {
          const u = data.user;
          const verifiedUser = {
            uid: u.id || u._id || u.firebaseUid || String(u._id || ''),
            _id: u._id || u.id,
            id: u.id || u._id,
            email: u.email,
            username: u.username || u.name,
            displayName: u.username || u.name || u.email?.split('@')[0],
            name: u.name || u.username || u.email?.split('@')[0],
            role: u.role || 'student',
            status: u.status || 'active',
            isActive: u.isActive !== false,
            isDefaultPassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
            mustChangePassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
            collegeId: u.collegeId || 'COLLEGE_001',
            photoURL: null
          };
          setSessionAuth(activeToken, verifiedUser);
          setCurrentUser(verifiedUser);
          setToken(activeToken);
        } else {
          throw new Error('Invalid session payload');
        }
      })
      .catch(() => {
        if (cancelled) return;
        clearAllAuthAndUserCaches();
        setCurrentUser(null);
        setToken(null);
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  // 1. Authoritative Backend Email/Password Login
  const login = useCallback(async (email, password, username = '') => {
    setAuthError(null);
    const emailNorm = (email || '').toLowerCase().trim();

    if (!emailNorm || !password) {
      const err = new Error('Institutional email and password are required.');
      setAuthError(err.message);
      throw err;
    }

    // Clear any prior account's cached state before authenticating a new user
    clearAllAuthAndUserCaches();
    setCurrentUser(null);
    setToken(null);

    const loginUrl = getApiUrl('/api/auth/login');
    const backendRes = await fetch(loginUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailNorm,
        password,
        ...(username ? { username: username.trim() } : {})
      })
    });

    const contentType = backendRes.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const configErr =
        'Backend API unreachable (received HTML instead of JSON). Set VITE_API_BASE_URL in Cloudflare build environment variables to your Render backend URL.';
      setAuthError(configErr);
      throw new Error(configErr);
    }

    const backendData = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok || !backendData.success || !backendData.token || !backendData.user) {
      // Fallback: verify against Firebase Authentication if configured (handles users whose password was set/changed in Firebase)
      if (backendRes.status === 401 && emailNorm.includes('@') && import.meta.env.VITE_FIREBASE_API_KEY) {
        try {
          const [{ signInWithEmailAndPassword, setPersistence, browserSessionPersistence }, { auth }] =
            await Promise.all([import('firebase/auth'), import('../config/firebase')]);
          await setPersistence(auth, browserSessionPersistence);
          const fbCred = await signInWithEmailAndPassword(auth, emailNorm, password);
          const fbToken = await fbCred.user.getIdToken(true);
          const meRes = await fetch(getApiUrl('/api/auth/me'), {
            method: 'GET',
            credentials: 'include',
            headers: { Authorization: `Bearer ${fbToken}` }
          });
          const meData = await meRes.json().catch(() => ({}));
          if (meRes.ok && meData.success && meData.user) {
            const u = meData.user;
            const fbUser = {
              uid: u.id || u._id || u.firebaseUid || fbCred.user.uid,
              _id: u._id || u.id,
              id: u.id || u._id,
              email: u.email || emailNorm,
              username: u.username || username || u.name,
              displayName: u.username || u.name || emailNorm.split('@')[0],
              name: u.name || u.username || emailNorm.split('@')[0],
              role: u.role || 'student',
              status: u.status || 'active',
              isActive: u.isActive !== false,
              isDefaultPassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
              mustChangePassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
              collegeId: u.collegeId || 'COLLEGE_001',
              photoURL: null
            };
            setSessionAuth(fbToken, fbUser);
            setToken(fbToken);
            setCurrentUser(fbUser);
            setLoading(false);
            return fbUser;
          }
        } catch {
          // Fall through to standard invalid credentials message
        }
      }

      const message = backendData.error || 'Invalid email or password.';
      setAuthError(message);
      throw new Error(message);
    }

    const u = backendData.user;
    const authUser = {
      uid: u.id || u._id || u.firebaseUid || String(u._id || ''),
      _id: u._id || u.id,
      id: u.id || u._id,
      email: u.email || emailNorm,
      username: u.username || username || u.name,
      displayName: u.username || u.name || emailNorm.split('@')[0],
      name: u.name || u.username || emailNorm.split('@')[0],
      role: u.role || 'student',
      status: u.status || 'active',
      isActive: u.isActive !== false,
      isDefaultPassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
      mustChangePassword: Boolean(u.mustChangePassword || u.isDefaultPassword),
      collegeId: u.collegeId || 'COLLEGE_001',
      photoURL: null
    };

    setSessionAuth(backendData.token, authUser);
    setToken(backendData.token);
    setCurrentUser(authUser);
    setLoading(false);

    return authUser;
  }, []);

  // 2. Public registration is closed; handled by admin provisioning
  const signup = useCallback(async () => {
    throw new Error('Public registration is disabled. Please contact your Course Administrator.');
  }, []);

  // 3. Google OAuth Sign-In (lazy-loads Firebase SDK only when invoked)
  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    clearAllAuthAndUserCaches();
    try {
      const [{ signInWithPopup, signOut, setPersistence, browserSessionPersistence }, { auth, googleProvider }] =
        await Promise.all([import('firebase/auth'), import('../config/firebase')]);
      await setPersistence(auth, browserSessionPersistence);
      const result = await signInWithPopup(auth, googleProvider);
      try {
        sessionStorage.setItem('medpulse_fb_auth', '1');
      } catch { /* ignore */ }
      const fbToken = await result.user.getIdToken(true);

      const meRes = await fetch(getApiUrl('/api/auth/me'), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${fbToken}`
        }
      });

      const meData = await meRes.json().catch(() => ({}));
      if (!meRes.ok || !meData.success || !meData.user) {
        await signOut(auth).catch(() => {});
        const accessErr = new Error(
          meData.error ||
            `Access denied: Google account "${result.user.email}" is not registered by an administrator.`
        );
        setAuthError(accessErr.message);
        throw accessErr;
      }

      const u = meData.user;
      const verifiedUser = {
        uid: u.id || u._id || u.firebaseUid || result.user.uid,
        _id: u._id || u.id,
        id: u.id || u._id,
        email: u.email || result.user.email,
        displayName: u.name || result.user.displayName,
        name: u.name || result.user.displayName,
        role: u.role || 'student',
        status: u.status || 'active',
        isActive: u.isActive !== false,
        isDefaultPassword: Boolean(u.isDefaultPassword),
        collegeId: u.collegeId || 'COLLEGE_001',
        photoURL: result.user.photoURL || null
      };

      setSessionAuth(fbToken, verifiedUser);
      setToken(fbToken);
      setCurrentUser(verifiedUser);
      setLoading(false);
      return verifiedUser;
    } catch (error) {
      setAuthError(error.message);
      throw error;
    }
  }, []);

  // 4. One-Time Password Update Method
  const updateUserPassword = useCallback(async (newPassword, currentPassword = '') => {
    if (!currentUser) return;
    const activeToken = getSessionToken();
    if (!activeToken) {
      throw new Error('Authentication session expired. Please sign in again.');
    }

    const res = await fetch(getApiUrl('/api/auth/change-password'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`
      },
      body: JSON.stringify({
        currentPassword,
        newPassword
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const detailMsg = Array.isArray(data.details) && data.details[0]?.message ? data.details[0].message : '';
      throw new Error(detailMsg || data.error || 'Failed to update password.');
    }

    const updated = {
      ...currentUser,
      ...(data.user || {}),
      isDefaultPassword: false,
      mustChangePassword: false
    };
    if (data.token) {
      setSessionAuth(data.token, updated);
      setToken(data.token);
    } else {
      updateSessionUser(updated);
    }
    setCurrentUser(updated);
  }, [currentUser]);

  // 5. Logout: Invalidate server cookie & Redis session, clear all session/user caches, reset state
  const logout = useCallback(async () => {
    const activeToken = getSessionToken();
    try {
      await fetch(getApiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {}
      }).catch(() => {});
      if (sessionStorage.getItem('medpulse_fb_auth') === '1') {
        const [{ signOut }, { auth }] = await Promise.all([
          import('firebase/auth'),
          import('../config/firebase')
        ]);
        await signOut(auth).catch(() => {});
        sessionStorage.removeItem('medpulse_fb_auth');
      }
    } finally {
      clearAllAuthAndUserCaches();
      setToken(null);
      setCurrentUser(null);
      setAuthError(null);
      setLoading(false);
    }
  }, []);

  const value = {
    currentUser,
    userProfile: currentUser,
    token,
    role: currentUser?.role || null,
    isAuthenticated: Boolean(currentUser && token),
    isAdmin: currentUser?.role === 'admin' || currentUser?.role === 'super_admin',
    isSuperAdmin: currentUser?.role === 'super_admin',
    isFaculty: currentUser?.role === 'faculty' || currentUser?.role === 'admin' || currentUser?.role === 'super_admin',
    isStudent: currentUser?.role === 'student',
    loading,
    authError,
    login,
    signup,
    loginWithGoogle,
    logout,
    updateUserPassword
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
