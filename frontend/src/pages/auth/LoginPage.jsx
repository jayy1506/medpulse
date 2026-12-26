import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getApiUrl } from '../../api/client';
import { Lock, Mail, ArrowRight, ShieldCheck, AlertCircle, Eye, EyeOff, User, X } from 'lucide-react';

const REMEMBERED_ID_KEY = 'medpulse_remembered_identifier';
const REMEMBERED_USER_KEY = 'medpulse_remembered_username';
const ADMIN_CONTACT_EMAIL = 'jthakre62@gmail.com';

export const getDestinationForRole = (role) => {
  if (role === 'admin' || role === 'super_admin') return '/admin/dashboard';
  if (role === 'faculty') return '/faculty/dashboard';
  return '/dashboard';
};

export const LoginPage = () => {
  const [identifier, setIdentifier] = useState(() => {
    try {
      return localStorage.getItem(REMEMBERED_ID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem(REMEMBERED_USER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { currentUser, role, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname;

  // Derive clean fallback username from email prefix if backend lookup is unavailable or returns null
  const deriveFallbackUsername = (rawId) => {
    const clean = String(rawId || '').trim().toLowerCase();
    if (!clean) return '';
    if (clean.includes('@')) {
      return clean.split('@')[0].replace(/[^a-z0-9._-]/g, '');
    }
    return clean;
  };

  // Auto-fill username lookup from backend when identifier is typed or browser-autofilled
  useEffect(() => {
    const norm = identifier.trim().toLowerCase();
    if (!norm || norm.length < 3 || usernameManuallyEdited) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(getApiUrl(`/api/auth/lookup-username?identifier=${encodeURIComponent(norm)}`));
        const data = await res.json();
        if (cancelled) return;
        if (data && data.success && data.username) {
          setUsername(data.username);
          return;
        }
      } catch {
        // Fallback below if backend is cold-starting or unreachable
      }
      if (!cancelled && norm.includes('@')) {
        const fallback = deriveFallbackUsername(norm);
        if (fallback) {
          setUsername((prev) => prev || fallback);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [identifier, usernameManuallyEdited]);

  // Redirect to role-specific dashboard once authenticated
  useEffect(() => {
    if (!authLoading && currentUser) {
      const roleDest = getDestinationForRole(role);
      if (from && from !== '/' && from !== '/login') {
        navigate(from, { replace: true });
      } else {
        navigate(roleDest, { replace: true });
      }
    }
  }, [authLoading, currentUser, role, navigate, from]);

  const handleClearRemembered = () => {
    setIdentifier('');
    setUsername('');
    setUsernameManuallyEdited(false);
    try {
      localStorage.removeItem(REMEMBERED_ID_KEY);
      localStorage.removeItem(REMEMBERED_USER_KEY);
    } catch {
      // ignore storage error
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!identifier || !password || !username) {
      setError('Please provide your institutional email, username, and password.');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const trimmedUser = username.trim();
      const emailToUse = identifier.trim();

      const authedUser = await login(emailToUse, password, trimmedUser);

      // Remember only identifier and username (never store password)
      try {
        localStorage.setItem(REMEMBERED_ID_KEY, emailToUse);
        localStorage.setItem(REMEMBERED_USER_KEY, trimmedUser);
      } catch {
        // ignore storage error
      }

      if (authedUser?.mustChangePassword || authedUser?.isDefaultPassword) {
        navigate('/change-password', { replace: true });
      } else {
        const dest = getDestinationForRole(authedUser?.role);
        navigate(dest, { replace: true });
      }
    } catch (err) {
      console.error(err);
      if (
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/user-not-found' ||
        err.code === 'auth/wrong-password'
      ) {
        setError('Invalid institutional email or password. Please verify credentials.');
      } else if (err.code === 'auth/too-many-requests') {
        setError('Too many failed attempts. Please wait a moment and try again.');
      } else {
        setError(err.message || 'Failed to sign in. Please contact your Course Administrator.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] flex flex-col justify-between p-4 sm:p-6 font-sans selection:bg-[#12352E] selection:text-white">
      {/* Top Header */}
      <header className="flex items-center justify-between max-w-xl mx-auto w-full pt-2">
        <Link
          to="/"
          className="text-xs font-bold text-[#12352E] hover:text-[#8E7C52] transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <span>&larr; Back to MedPulse</span>
        </Link>
        <span className="text-[11px] font-bold text-[#12352E] uppercase tracking-wider bg-white px-3 py-1 rounded-full border border-[#C7B58A]/60">
          INC CBME v2026
        </span>
      </header>

      {/* Main Container */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        {/* Brand & Heading */}
        <div className="text-center mb-6">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8E7C52] mb-1">
            GyaanLab &bull; House of Intelligent Learning
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#12352E] tracking-tight">
            GyaanLab MedPulse
          </h1>
          <div className="text-xs text-[#525854] font-semibold tracking-wide mt-0.5">
            School of Nursing Intelligence &bull; Institutional Portal
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          {/* Invite-Only Access Box */}
          <div className="p-3.5 rounded-xl bg-[#EBF2EF] border border-[#12352E]/15 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#12352E] shrink-0 mt-0.5" />
            <div className="text-xs text-[#202522] leading-relaxed">
              <span className="font-bold text-[#12352E]">Invite-Only Access: </span>
              Accounts are provisioned exclusively by course administrators for authorized students, faculty, and staff.
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl text-xs bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="font-semibold leading-relaxed">{error}</p>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {/* Field 1: Institutional Email or Username */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider">
                  Institutional Email or Username
                </label>
                {(identifier || username) && (
                  <button
                    type="button"
                    onClick={handleClearRemembered}
                    className="text-[10px] font-bold text-[#159A91] hover:text-[#123B50] flex items-center gap-0.5 cursor-pointer"
                    title="Clear remembered username"
                  >
                    <X className="w-3 h-3" />
                    <span>Clear remembered</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setUsernameManuallyEdited(false);
                  }}
                  placeholder="eg. user@nursing.edu"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-neutral-300 focus:border-[#159A91] focus:ring-2 focus:ring-[#159A91]/20 outline-none text-xs sm:text-sm font-medium transition-all bg-white"
                />
              </div>
            </div>

            {/* Field 2: Username (Editable & Auto-filled) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider">
                  Username
                </label>
                {username && (
                  <span className="text-[10px] text-[#159A91] font-semibold">
                    Auto-filled
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setUsernameManuallyEdited(true);
                  }}
                  placeholder="Enter your username"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-neutral-300 focus:border-[#159A91] focus:ring-2 focus:ring-[#159A91]/20 outline-none text-xs sm:text-sm font-medium transition-all bg-white"
                />
                {username && (
                  <button
                    type="button"
                    onClick={() => {
                      setUsername('');
                      setUsernameManuallyEdited(false);
                      try {
                        localStorage.removeItem(REMEMBERED_USER_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    aria-label="Clear username"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Field 3: Password */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-neutral-300 focus:border-[#159A91] focus:ring-2 focus:ring-[#159A91]/20 outline-none text-xs sm:text-sm font-medium transition-all bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-neutral-400 hover:text-neutral-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-[#12352E] hover:bg-[#0D2822] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <span>{loading ? 'Authenticating...' : 'Sign In to Workstation'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Support / Contact Admin Notice */}
            <p className="text-center text-xs text-neutral-600 pt-1">
              Facing login issues or have any queries?{' '}
              <a
                href={`mailto:${ADMIN_CONTACT_EMAIL}?subject=${encodeURIComponent('MedPulse Login Support / Query')}`}
                className="font-bold text-[#159A91] hover:text-[#123B50] underline underline-offset-2"
              >
                Contact Admin.
              </a>
            </p>
          </form>

          {/* DPDP Act Consent Statement */}
          <div className="pt-2 text-center">
            <p className="text-[10px] text-neutral-500 leading-relaxed">
              By accessing this portal, you affirm you are 18+ or enrolled with verified institutional
              guardian consent under the <span className="font-bold text-neutral-700">DPDP Act, 2023 (Sec 9)</span>.
              Telemetry is processed solely for academic grading with zero keystroke recording or commercial tracking.
            </p>
          </div>
        </div>

        {/* Sub-card Footer Info */}
        <div className="text-center mt-5 space-y-1 text-xs text-neutral-500">
          <div className="text-[11px] text-neutral-400">
            Adani University (AIHER) &bull; Accredited Academic Workstation
          </div>
        </div>
      </div>

      {/* Bottom Legal Footer */}
      <footer className="text-center text-[11px] text-neutral-400 pb-2">
        MedPulse &copy; {new Date().getFullYear()} &bull; Developed by <span className="text-neutral-700 font-bold">Jay</span>
      </footer>
    </div>
  );
};

export default LoginPage;
