// Centralized session-scoped authentication storage helper.
// Uses sessionStorage so authentication persists across page refreshes (F5)
// within the active browser session, but is automatically cleared when the
// browser/tab session ends (no persistent auto-login across browser restarts).

const TOKEN_KEY = 'nursing_token';
const USER_KEY = 'nursing_user';

const USER_SCOPED_LOCAL_KEYS = [
  'nursing_token',
  'token',
  'firebase_token',
  'nursing_user',
  'user',
  'nursing_admin_users',
  'nursing_lms_all_attempts',
  'nursing_lms_completed_units',
  'medpulse_student_progress',
  'nova_clinical_conversations_v4',
  'medpulse_saved_identifier',
  'medpulse_saved_username'
];

export const getSessionToken = () => {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token || token.startsWith('direct-token-')) {
      return null;
    }
    return token;
  } catch {
    return null;
  }
};

export const getSessionUser = () => {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setSessionAuth = (token, user) => {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    }
    if (user) {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore storage errors
  }
};

export const updateSessionUser = (user) => {
  try {
    if (user) {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore storage errors
  }
};

export const clearAllAuthAndUserCaches = () => {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('firebase_token');
    sessionStorage.removeItem('user');

    for (const key of USER_SCOPED_LOCAL_KEYS) {
      localStorage.removeItem(key);
    }

    // Remove per-subtopic quiz caches to prevent cross-account leakage
    const keysToDelete = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('subtopic_quiz_score_')) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
};
