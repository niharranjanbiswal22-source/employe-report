import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, ArrowLeft, KeyRound } from 'lucide-react';
import { extractEdgeFunctionError, supabase, isSupabaseConfigured } from '../lib/supabase';

interface LoginViewProps {
  recoveryMode: boolean;
  onExitRecovery: () => void;
  onAuthSuccess: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  recoveryMode,
  onExitRecovery,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'otp_login' | 'forgot_otp' | 'forgot_link' | 'recovery'>(
    recoveryMode ? 'recovery' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const verifySuperAdminProfile = async (authUserId: string) => {
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('auth_user_id', authUserId)
      .single();

    if (profErr || !profile || profile.role !== 'super_admin' || profile.status !== 'active') {
      await supabase.auth.signOut();
      setError(
        'Access denied. This portal is strictly reserved for active App Owner (Super Admin) accounts.'
      );
      return false;
    }
    return true;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured. See .env.example.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInErr || !data.user) {
        setError(signInErr?.message ?? 'Invalid credentials');
        return;
      }

      if (await verifySuperAdminProfile(data.user.id)) {
        onAuthSuccess();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (purpose: 'login' | 'forgot_password') => {
    setError(null);
    setNotice(null);
    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('otp-auth', {
        body: { action: 'send_otp', purpose, email: email.trim().toLowerCase() },
      });
      if (fnErr || data?.error) {
        setError(await extractEdgeFunctionError(fnErr, data, 'Unable to send OTP.'));
        return;
      }
      setOtpSent(true);
      setNotice(data?.message ?? '6-digit OTP sent to your email.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('otp-auth', {
        body: {
          action: 'verify_otp_login',
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
        },
      });
      if (fnErr || data?.error || !data?.token_hash) {
        setError(await extractEdgeFunctionError(fnErr, data, 'Invalid or expired OTP.'));
        return;
      }

      const { data: verifyRes, error: verifyErr } = await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: 'magiclink',
      });
      if (verifyErr || !verifyRes.user) {
        setError(verifyErr?.message ?? 'OTP verification failed.');
        return;
      }

      if (await verifySuperAdminProfile(verifyRes.user.id)) {
        onAuthSuccess();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 10) {
      setError('Super Admin password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('otp-auth', {
        body: {
          action: 'verify_otp_reset_password',
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          newPassword,
        },
      });
      if (fnErr || data?.error) {
        setError(await extractEdgeFunctionError(fnErr, data, 'Password reset failed.'));
        return;
      }
      setNotice(data?.message ?? 'Password updated! Sign in with your new password.');
      setOtp('');
      setOtpSent(false);
      setMode('login');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/`,
      });
      setNotice('If an account exists for that email, a secure password reset link has been sent.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updErr) {
        setError(updErr.message);
        return;
      }
      setNotice('Password updated securely. You may now sign in.');
      setMode('login');
      onExitRecovery();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#102B50] via-[#163B6D] to-[#2563EB] p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <img
            src="/logo.png"
            alt="EMPLOYE REPORT"
            className="h-20 w-20 rounded-2xl object-cover shadow-md"
          />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#102B50]">
            EMPLOYE REPORT
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Every Employee. Every Activity. One Report.
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB]">
            <ShieldCheck className="h-3.5 w-3.5" />
            App Owner / Super Admin Portal
          </span>
        </div>

        {(mode === 'login' || mode === 'otp_login') && (
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setNotice(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'login' ? 'bg-[#102B50] text-white shadow' : 'text-slate-600'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" /> Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('otp_login');
                setOtpSent(false);
                setError(null);
                setNotice(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'otp_login' ? 'bg-[#102B50] text-white shadow' : 'text-slate-600'
              }`}
            >
              <Mail className="h-3.5 w-3.5" /> Email OTP
            </button>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
            {notice}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Super Admin Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@employereport.com"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-4 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-10 text-sm focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setOtpSent(false);
                  setMode('forgot_otp');
                }}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Forgot Password (OTP)?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#102B50] py-3 text-sm font-semibold text-white transition hover:bg-[#1a3f73] disabled:opacity-60"
            >
              {loading ? 'Authenticating...' : 'Sign In to Super Admin'}
            </button>
          </form>
        )}

        {mode === 'otp_login' && (
          <form onSubmit={handleVerifyOtpLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Super Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@employereport.com"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {!otpSent ? (
              <button
                type="button"
                disabled={loading || !email.includes('@')}
                onClick={() => handleSendOtp('login')}
                className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loading ? 'Sending OTP...' : 'Send 6-Digit OTP'}
              </button>
            ) : (
              <>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter 6-digit OTP"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-center font-mono text-lg tracking-widest focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#102B50] py-3 text-sm font-semibold text-white hover:bg-[#1a3f73] disabled:opacity-60"
                >
                  {loading ? 'Verifying...' : 'Verify OTP & Sign In'}
                </button>
              </>
            )}
          </form>
        )}

        {mode === 'forgot_otp' && (
          <form onSubmit={handleVerifyOtpResetPassword} className="mt-6 space-y-4">
            <p className="text-xs text-slate-600">
              Reset your Super Admin password via a 6-digit email OTP.
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@employereport.com"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
            />
            {!otpSent ? (
              <button
                type="button"
                disabled={loading || !email.includes('@')}
                onClick={() => handleSendOtp('forgot_password')}
                className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {loading ? 'Sending...' : 'Send Reset OTP'}
              </button>
            ) : (
              <>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="6-digit OTP"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-center font-mono text-lg tracking-widest"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 10 chars)"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#102B50] py-3 text-sm font-semibold text-white"
                >
                  {loading ? 'Updating...' : 'Verify OTP & Reset Password'}
                </button>
              </>
            )}
            <div className="flex justify-between text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="flex items-center gap-1 text-slate-600 hover:text-[#102B50]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={() => setMode('forgot_link')}
                className="text-[#2563EB] hover:underline"
              >
                Use Recovery Link Instead
              </button>
            </div>
          </form>
        )}

        {mode === 'forgot_link' && (
          <form onSubmit={handleForgotLink} className="mt-6 space-y-4">
            <p className="text-xs text-slate-600">
              Enter your registered Super Admin email to receive a password recovery link.
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@employereport.com"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white"
            >
              {loading ? 'Sending...' : 'Send Recovery Link'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-600"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {mode === 'recovery' && (
          <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
            <p className="text-xs font-medium text-slate-600">
              Enter a new strong password (minimum 10 characters).
            </p>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white"
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          Developed by{' '}
          <a
            href="https://niharbiswal.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#2563EB] underline hover:text-blue-700"
          >
            Nihar Ranjan Biswal
          </a>
        </p>
      </div>
    </div>
  );
};
