import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthActionError, useAuth } from '../contexts/AuthContext';

type AuthMode = 'signin' | 'register' | 'reset';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    authModalReason,
    closeAuthModal,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthModalOpen) {
      setErrorText(null);
      setInfoText(null);
      setPassword('');
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthModalOpen, closeAuthModal]);

  if (!isAuthModalOpen) return null;

  const isBusy = isSubmitting || isGoogleSubmitting;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorText(null);
    setInfoText(null);
  };

  const handleGoogleClick = async () => {
    setErrorText(null);
    setInfoText(null);
    setIsGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorText(
        err instanceof AuthActionError
          ? err.message
          : 'Unable to sign in with Google right now.'
      );
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setInfoText(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorText('Please enter your email address.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setErrorText('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(trimmedEmail, password);
      } else if (mode === 'register') {
        await registerWithEmail(trimmedEmail, password, displayName);
      } else {
        await sendPasswordReset(trimmedEmail);
        setInfoText('Password reset email sent. Please check your inbox and spam folder.');
      }
    } catch (err) {
      setErrorText(
        err instanceof AuthActionError
          ? err.message
          : 'Unable to complete authentication right now.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          closeAuthModal();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.1] bg-[#111827] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        {/* Ambient Accent Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[#6366F1]/20 blur-3xl"
        />

        {/* Header */}
        <div className="relative flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_18px_rgba(99,102,241,0.35)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="auth-modal-title"
                className="text-base font-semibold text-slate-100"
              >
                {mode === 'signin'
                  ? 'Sign in to Prompt Master 2.0'
                  : mode === 'register'
                  ? 'Create Free Account'
                  : 'Reset Password'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Unlock Gemini AI generation, scoring, testing & chat
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            disabled={isBusy}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative space-y-4 p-5">
          {authModalReason && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-200">
              {authModalReason}
            </div>
          )}

          {/* Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={isBusy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/[0.12] bg-[#1E293B] px-4 py-2.5 text-sm font-semibold text-slate-100 transition-all duration-150 hover:border-indigo-400/50 hover:bg-[#253349] active:scale-[0.99] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {isGoogleSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
                <span>Connecting Google...</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-2H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.6 7.5l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.5z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.7 5.4 8.8 5.4z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 12.2c0-.6-.1-1.1-.2-2H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.2l3 2.4c1.8-1.6 2.8-4.1 2.8-7.5z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-500">
            <span className="h-px flex-1 bg-white/[0.08]" />
            <span>or email & password</span>
            <span className="h-px flex-1 bg-white/[0.08]" />
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.06] bg-[#0B0F19] p-1">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`min-h-[36px] rounded-lg text-xs font-medium transition-all ${
                mode === 'signin'
                  ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(99,102,241,0.28)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`min-h-[36px] rounded-lg text-xs font-medium transition-all ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(99,102,241,0.28)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {errorText && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs leading-relaxed text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorText}</span>
            </div>
          )}

          {infoText && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs leading-relaxed text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{infoText}</span>
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'register' && (
              <div className="space-y-1">
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-slate-300"
                >
                  Display Name (Optional)
                </label>
                <div className="relative">
                  <UserIcon
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-300"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register' ? 'At least 6 characters' : 'Enter your password'
                    }
                    className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all duration-150 hover:brightness-110 active:scale-[0.99] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>
                    {mode === 'signin'
                      ? 'Signing in...'
                      : mode === 'register'
                      ? 'Creating account...'
                      : 'Sending reset link...'}
                  </span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {mode === 'signin'
                      ? 'Sign In with Email'
                      : mode === 'register'
                      ? 'Create Account'
                      : 'Send Password Reset Email'}
                  </span>
                </>
              )}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full py-1 text-center text-xs font-medium text-slate-400 hover:text-slate-200"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <p className="border-t border-white/[0.08] pt-3 text-center text-[11px] leading-relaxed text-slate-400">
            Free Spark account · Local Prompt Library and Instant Local Check remain available to all visitors without signing in.
          </p>
        </div>
      </div>
    </div>
  );
};
