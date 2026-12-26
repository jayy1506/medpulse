import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getDestinationForRole } from './LoginPage';
import { Lock, Eye, EyeOff, ShieldCheck, AlertCircle, CheckCircle2, LogOut, User } from 'lucide-react';

const getStrength = (pw) => {
  const checks = {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    numberOrSymbol: /[0-9!@#$%^&*(),.?":{}|<>_-]/.test(pw)
  };
  const score = Object.values(checks).filter(Boolean).length;
  const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-teal-500', 'bg-emerald-600'];
  return { checks, score, label: labels[score], color: colors[score] };
};

export const ChangePasswordPage = () => {
  const { currentUser, updateUserPassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const strength = useMemo(() => getStrength(newPassword), [newPassword]);
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const isFormValid =
    currentPassword.length > 0 &&
    strength.score === 4 &&
    passwordsMatch &&
    newPassword !== currentPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!currentPassword) {
      return setError('Please enter your temporary or current password.');
    }
    if (strength.score < 4) {
      return setError('New password must be at least 8 characters and include uppercase, lowercase, and a number or symbol.');
    }
    if (newPassword !== confirmPassword) {
      return setError('New password and confirmation do not match.');
    }
    if (newPassword === currentPassword) {
      return setError('New password must be different from your temporary password.');
    }

    setLoading(true);
    try {
      await updateUserPassword(newPassword, currentPassword);
      const dest = getDestinationForRole(currentUser?.role);
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F0F6F8] text-[#263746] flex flex-col justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-6">
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#159A91] mb-1">
            MedPulse Security Enforcement
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#123B50] tracking-tight">
            Mandatory Password Change
          </h1>
          <p className="text-xs text-[#263746]/75 font-medium mt-1">
            Set a strong personal password before accessing your workstation.
          </p>
        </div>

        <div className="bg-white border border-[#123B50]/10 rounded-3xl p-6 sm:p-8 shadow-xl shadow-[#123B50]/5">
          <div className="mb-5 p-3.5 bg-[#E9F5F3] border border-[#159A91]/30 rounded-2xl flex items-start gap-2.5 text-xs text-[#123B50]">
            <ShieldCheck className="w-4 h-4 text-[#159A91] shrink-0 mt-0.5" />
            <span>
              Your account requires a password update before dashboard, modules, EEQB, or Lexi Intelligence access is unlocked.
            </span>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-xs text-red-700 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Read-only Username */}
            <div>
              <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider mb-1.5">
                Username (Read-Only)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  readOnly
                  value={currentUser?.username || currentUser?.email || ''}
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-100 border border-neutral-200 rounded-xl text-sm font-semibold text-neutral-600 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Current / Temporary Password */}
            <div>
              <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider mb-1.5">
                Temporary / Current Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter temporary or current password"
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-neutral-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#159A91]/30 focus:border-[#159A91]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#123B50]"
                  aria-label="Toggle temporary password visibility"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider mb-1.5">
                New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-neutral-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#159A91]/30 focus:border-[#159A91]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#123B50]"
                  aria-label="Toggle new password visibility"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Password Strength Indicator */}
              {newPassword && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-neutral-500">Password Strength</span>
                    <span className={strength.score >= 3 ? 'text-emerald-700' : 'text-amber-700'}>
                      {strength.label}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${(strength.score / 4) * 100}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] text-neutral-600 pt-1">
                    <span className={strength.checks.length ? 'text-emerald-700 font-semibold' : ''}>
                      {strength.checks.length ? '✓' : '○'} 8+ characters
                    </span>
                    <span className={strength.checks.upper ? 'text-emerald-700 font-semibold' : ''}>
                      {strength.checks.upper ? '✓' : '○'} Uppercase letter
                    </span>
                    <span className={strength.checks.lower ? 'text-emerald-700 font-semibold' : ''}>
                      {strength.checks.lower ? '✓' : '○'} Lowercase letter
                    </span>
                    <span className={strength.checks.numberOrSymbol ? 'text-emerald-700 font-semibold' : ''}>
                      {strength.checks.numberOrSymbol ? '✓' : '○'} Number or symbol
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-[11px] font-extrabold text-[#123B50] uppercase tracking-wider mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-neutral-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#159A91]/30 focus:border-[#159A91]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#123B50]"
                  aria-label="Toggle confirm password visibility"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword && (
                <div className={`mt-1 text-[11px] font-semibold flex items-center gap-1 ${passwordsMatch ? 'text-emerald-700' : 'text-red-600'}`}>
                  {passwordsMatch ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                  <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !isFormValid}
              className="w-full py-3 bg-[#123B50] hover:bg-[#159A91] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md transition-all cursor-pointer"
            >
              {loading ? 'Updating Password...' : 'Change Password & Continue'}
            </button>
          </form>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 w-full py-2.5 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChangePasswordPage;
