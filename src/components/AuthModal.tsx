import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthModalProps {
  open: boolean;
  user: User | null;
  emailVerified: boolean;
  isAdmin: boolean;
  authBusy: boolean;
  onClose: () => void;
  onSignInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  onSignUpWithEmail: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean }>;
  onSignInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onResendVerification: () => Promise<{ ok: boolean; error?: string }>;
  onRefreshVerification: () => Promise<boolean>;
  onOpenAdmin?: () => void;
  onSignOut: () => Promise<void>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  user,
  emailVerified,
  isAdmin,
  authBusy,
  onClose,
  onSignInWithGoogle,
  onSignUpWithEmail,
  onSignInWithEmail,
  onSendPasswordReset,
  onResendVerification,
  onRefreshVerification,
  onOpenAdmin,
  onSignOut,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [emailDisabledHint, setEmailDisabledHint] = useState(false);

  const userUid = user?.uid ?? null;
  useEffect(() => {
    if (!open) {
      setFeedback(null);
      setEmailDisabledHint(false);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [open]);

  useEffect(() => {
    setFeedback(null);
    setEmailDisabledHint(false);
    setPassword('');
    setConfirmPassword('');
  }, [userUid]);

  if (!open) return null;

  const resetMessages = () => {
    setFeedback(null);
    setEmailDisabledHint(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (mode === 'reset') {
      if (!email.trim()) {
        setFeedback({ type: 'error', text: 'Enter your email address first.' });
        return;
      }
      const res = await onSendPasswordReset(email);
      if (res.ok) {
        setFeedback({
          type: 'success',
          text: 'Password reset link sent. Check your inbox (and spam folder).',
        });
      } else {
        setFeedback({ type: 'error', text: res.error || 'Could not send reset email.' });
      }
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        setFeedback({ type: 'error', text: 'Please enter your name.' });
        return;
      }
      if (password.length < 6) {
        setFeedback({ type: 'error', text: 'Use a password with at least 6 characters.' });
        return;
      }
      if (password !== confirmPassword) {
        setFeedback({ type: 'error', text: 'Passwords do not match. Please re-enter them.' });
        return;
      }
      const res = await onSignUpWithEmail(name, email, password);
      if (res.ok) {
        setPassword('');
        setConfirmPassword('');
        setFeedback({
          type: 'success',
          text: res.needsVerification
            ? 'Account created! Verify your email via the link we sent to unlock cloud sync.'
            : 'Welcome to IKtunes! Your account is ready.',
        });
      } else if (res.error === 'EMAIL_PASSWORD_DISABLED') {
        setEmailDisabledHint(true);
      } else if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      }
      return;
    }

    const res = await onSignInWithEmail(email, password);
    if (res.ok) {
      setPassword('');
      onClose();
    } else if (res.error === 'EMAIL_PASSWORD_DISABLED') {
      setEmailDisabledHint(true);
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    const res = await onSignInWithGoogle();
    if (res.ok) {
      onClose();
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md ik-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={user ? 'Account Settings' : 'Sign in or Sign up'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl border border-blue-400/20 bg-gradient-to-b from-[#0b1834] to-[#050a16] p-6 sm:p-7 shadow-[0_28px_80px_rgba(0,0,0,0.72)] ik-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account dialog"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl text-white/50 hover:bg-white/[0.08] hover:text-white transition-colors"
        >
          <X className="h-5 w-5" />
        </button>

        {user ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3.5 pr-8">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-2xl object-cover border border-white/[0.14]"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/80 text-xl font-bold text-white shadow-lg">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display truncate text-xl font-bold text-white">
                    {user.displayName || 'Listener'}
                  </h2>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                      isAdmin
                        ? 'bg-sky-500/22 text-sky-200 border border-sky-400/35'
                        : 'bg-white/[0.08] text-white/70'
                    }`}
                  >
                    {isAdmin ? 'Admin' : 'Member'}
                  </span>
                </div>
                <p className="truncate text-xs text-white/55 mt-0.5">{user.email}</p>
              </div>
            </div>

            {!emailVerified && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-100 leading-relaxed">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
                  <span>
                    Please verify your email address to activate cloud playlist sync and account privileges. Your songs still save safely on this device in the meantime.
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={async () => {
                      const ok = await onRefreshVerification();
                      setFeedback({
                        type: ok ? 'success' : 'info',
                        text: ok
                          ? 'Email verified! Cloud sync is now active.'
                          : 'Still awaiting verification. Click the link in your inbox, then tap refresh.',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${authBusy ? 'animate-spin' : ''}`} />
                    I&apos;ve verified — refresh
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={async () => {
                      const res = await onResendVerification();
                      setFeedback({
                        type: res.ok ? 'success' : 'error',
                        text: res.ok
                          ? 'Verification email resent. Check your inbox.'
                          : res.error || 'Could not resend email.',
                      });
                    }}
                    className="rounded-xl border border-amber-300/35 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/15 disabled:opacity-50"
                  >
                    Resend email
                  </button>
                </div>
              </div>
            )}

            {emailVerified && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
                <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>
                  {isAdmin
                    ? 'Verified Admin account · API usage dashboard unlocked.'
                    : 'Verified account · Favourites & playlists sync across devices.'}
                </span>
              </div>
            )}

            {feedback && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs ${
                  feedback.type === 'error'
                    ? 'bg-red-500/15 text-red-200 border border-red-400/25'
                    : feedback.type === 'success'
                      ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/25'
                      : 'bg-sky-500/15 text-sky-100 border border-sky-400/25'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdmin();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Open Admin API Usage Dashboard
                </button>
              )}
              <button
                type="button"
                disabled={authBusy}
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white/80 hover:bg-white/[0.1] hover:text-white transition-colors disabled:opacity-50"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="pr-8">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                {mode === 'signup'
                  ? 'Create your account'
                  : mode === 'reset'
                    ? 'Reset password'
                    : 'Welcome back'}
              </h2>
              <p className="mt-1 text-xs text-white/55">
                {mode === 'signup'
                  ? 'Sign up to sync your playlists, favourites & listening history.'
                  : mode === 'reset'
                    ? 'We will email you a link to set a new password.'
                    : 'Sign in with Google or email to sync your IKtunes library.'}
              </p>
            </div>

            {mode !== 'reset' && (
              <div className="grid grid-cols-2 rounded-xl bg-white/[0.06] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    resetMessages();
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                    mode === 'signin'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    resetMessages();
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                    mode === 'signup'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            )}

            {/* Instant Google Sign-In */}
            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogle()}
                  className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#040812] shadow-lg transition-all hover:bg-blue-50 active:scale-[0.98] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.1-6.7-4.93H1.3v3.09A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.32A7.2 7.2 0 0 1 4.92 12c0-.81.14-1.59.38-2.32V6.59H1.3A12 12 0 0 0 0 12c0 1.93.46 3.76 1.3 5.41l4-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.76 0 3.34.6 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.59l4 3.09c.94-2.83 3.58-4.93 6.7-4.93z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-3 text-[11px] text-white/35">
                  <div className="h-px flex-1 bg-white/[0.1]" />
                  <span>or with email</span>
                  <div className="h-px flex-1 bg-white/[0.1]" />
                </div>
              </>
            )}

            {emailDisabledHint && (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/12 p-3.5 text-xs text-amber-100 leading-relaxed space-y-2">
                <p className="font-semibold flex items-center gap-1.5 text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  Email/Password Sign-In Is Turned Off
                </p>
                <p>
                  Email sign-up is currently disabled in Firebase. You can sign in immediately with{' '}
                  <strong>Continue with Google</strong> above, or enable{' '}
                  <strong>Email/Password</strong> in Firebase Console:
                </p>
                <a
                  href="https://console.firebase.google.com/project/modified-transport-r3zd3/authentication/providers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/20 border border-amber-300/35 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/30 transition-colors"
                >
                  <span>Open Firebase Auth Providers</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            {feedback && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  feedback.type === 'error'
                    ? 'bg-red-500/15 text-red-200 border border-red-400/25'
                    : 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/25'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[11px] font-medium text-white/60 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      autoComplete="name"
                      required
                      maxLength={80}
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/32 focus:border-blue-400/70 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-white/60 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/32 focus:border-blue-400/70 focus:outline-none"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-white/60">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          resetMessages();
                        }}
                        className="text-[11px] text-sky-300 hover:text-sky-200"
                      >
                        Forgot?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      required
                      minLength={6}
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-white/32 focus:border-blue-400/70 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-white/45 hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-[11px] font-medium text-white/60 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/32 focus:border-blue-400/70 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(37,99,235,0.38)] transition-all hover:bg-blue-500 active:scale-[0.98] disabled:opacity-55 mt-1"
              >
                {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {mode === 'signup'
                    ? 'Create Account'
                    : mode === 'reset'
                      ? 'Send Reset Link'
                      : 'Sign In'}
                </span>
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    resetMessages();
                  }}
                  className="w-full py-1.5 text-xs text-white/55 hover:text-white"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
