import { useEffect, useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  isFirebaseConfigured,
} from '../lib/firebase.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { NeuralMeshCanvas } from './NeuralMeshCanvas.tsx';

type OpeningStep = 'landing' | 'auth';
type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthGateProps {
  initialMode?: 'login' | 'signup';
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this work email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid work email address.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in Firebase Authentication. Use Continue with Google or enable Email/Password in Firebase Console.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Authentication OAuth popups.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait briefly before trying again.';
    case 'auth/network-request-failed':
      return 'Network error contacting Firebase Authentication. Check your connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthGate({ initialMode = 'login' }: AuthGateProps) {
  const [step, setStep] = useState<OpeningStep>('auth');
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setNotice(null);
  }, [initialMode]);

  function openAuthStep(nextMode: 'login' | 'signup') {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setStep('auth');
  }

  function backToLanding() {
    setError(null);
    setNotice(null);
    setStep('landing');
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  }

  function clearFeedback() {
    if (error) setError(null);
    if (notice) setNotice(null);
  }

  async function handleGoogleSignIn() {
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError('Firebase configuration is missing. Configure Firebase before signing in.');
      return;
    }
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError('Firebase configuration is missing. Configure Firebase before signing in.');
      return;
    }
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (password.length < 6) {
      setError('Please enter a password with at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUpSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError('Firebase configuration is missing. Configure Firebase before creating an account.');
      return;
    }

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (password.length < 6) {
      setError('Please choose a password with at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user).catch(() => undefined);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError('Firebase configuration is missing.');
      return;
    }
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setNotice(
        'If an account exists for that work email, a password reset email has been sent.',
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/user-not-found') {
        setNotice(
          'If an account exists for that work email, a password reset email has been sent.',
        );
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#090A0F] text-slate-100 relative overflow-hidden">
      {/* Full-Viewport Interactive Geometric Plexus Network */}
      <div className="fixed inset-0 z-0">
        <NeuralMeshCanvas />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_center,rgba(124,58,237,0.16)_0%,rgba(9,10,15,0.68)_62%,rgba(9,10,15,0.92)_100%)]"
        />
      </div>

      {/* View 1 — Centered Hero Landing Page */}
      {step === 'landing' && (
        <main className="relative z-10 min-h-screen flex items-center justify-center px-6 py-12 pointer-events-none">
          <div className="w-full max-w-3xl mx-auto text-center flex flex-col items-center space-y-6 transition-all duration-300">
            {/* Top Center: Purple Icon Badge + Prominent Bold Display Title */}
            <div className="flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#7C3AED] via-violet-600 to-purple-600 flex items-center justify-center shadow-xl shadow-[#7C3AED]/40 ring-1 ring-white/20">
                <svg viewBox="0 0 32 32" fill="none" className="w-9 h-9" aria-hidden="true">
                  <path
                    d="M8 11L16 6.5L24 11V21L16 25.5L8 21V11Z"
                    stroke="white"
                    strokeOpacity="0.45"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M8 11L16 16M24 11L16 16M16 16V25.5M8 21L16 16M24 21L16 16"
                    stroke="white"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <circle cx="16" cy="6.5" r="2.2" fill="white" />
                  <circle cx="8" cy="11" r="2" fill="#E0E7FF" />
                  <circle cx="24" cy="11" r="2" fill="#E0E7FF" />
                  <circle cx="8" cy="21" r="2" fill="#E0E7FF" />
                  <circle cx="24" cy="21" r="2" fill="#E0E7FF" />
                  <circle cx="16" cy="25.5" r="2.2" fill="white" />
                  <circle cx="16" cy="16" r="2.8" fill="white" />
                </svg>
              </div>
              <div
                className="font-bold tracking-tight text-white leading-none"
                style={{ fontSize: 'clamp(2.5rem, 5.5vw, 4.25rem)' }}
              >
                ECHO NEXUS
              </div>
            </div>

            {/* Tagline, Bold Headline, and Concise Subtitle */}
            <div className="space-y-4">
              <p className="text-sm sm:text-base font-semibold tracking-wide text-violet-300">
                Proactive Organizational Intelligence
              </p>

              <h1
                className="font-bold tracking-tight text-slate-100 leading-[1.12]"
                style={{ fontSize: 'clamp(1.75rem, 3.4vw, 2.75rem)' }}
              >
                Never solve the same problem twice.
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mx-auto">
                Transform scattered postmortems, architecture decisions, and meeting transcripts into
                living organizational memory that answers questions with cited sources and surfaces
                proven solutions automatically.
              </p>
            </div>

            {/* Primary Glowing Purple Gradient CTA */}
            <div className="pt-2 flex flex-col items-center gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() => openAuthStep('login')}
                className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-gradient-to-r from-[#7C3AED] via-violet-600 to-purple-600 hover:from-[#6D28D9] hover:via-violet-500 hover:to-purple-500 text-white text-base font-semibold shadow-xl shadow-[#7C3AED]/40 ring-1 ring-white/20 transition-all cursor-pointer whitespace-nowrap"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </main>
      )}

      {/* View 2 — Dedicated Login / Sign Up Page */}
      {step === 'auth' && (
        <main className="relative z-10 min-h-screen flex flex-col justify-between p-6 sm:p-10 pointer-events-none">
          {/* Top-Left Back Button */}
          <div className="pointer-events-auto flex items-center justify-between">
            <button
              type="button"
              onClick={backToLanding}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1F2436] bg-[#11131D]/80 hover:bg-[#1A1D2B] backdrop-blur-md text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <BrandLogo size="sm" showText variant="light" />
          </div>

          {/* Centered Glassmorphic Authentication Card */}
          <div className="my-auto py-8 flex items-center justify-center pointer-events-auto">
            <div className="w-full max-w-[430px] rounded-2xl bg-[#11131D]/85 backdrop-blur-xl border border-[#1F2436] p-6 sm:p-8 shadow-2xl shadow-black/75 transition-all duration-300">
              {mode !== 'forgot' ? (
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 p-1 rounded-xl bg-[#090A0F]/80 border border-[#1F2436]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-gradient-to-r from-[#7C3AED] to-violet-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    onClick={() => switchMode('signup')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-gradient-to-r from-[#7C3AED] to-violet-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Log In</span>
                </button>
              )}

              <div className="mt-6 space-y-1.5">
                <h1 className="text-xl font-bold text-white tracking-tight">
                  {mode === 'forgot' ? 'Reset your password' : 'Access your workspace'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  {mode === 'forgot'
                    ? 'Enter your work email and we will prepare password reset instructions.'
                    : 'Enter your credentials to open ECHO NEXUS.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 leading-relaxed"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="mt-5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 leading-relaxed"
                >
                  {notice}
                </div>
              )}

              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Work Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        clearFeedback();
                        setEmail(e.target.value);
                      }}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/15 bg-white/[0.05] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-400 transition-colors"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => {
                          clearFeedback();
                          setPassword(e.target.value);
                        }}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 focus:border-[#7C3AED] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#7C3AED] via-violet-600 to-purple-600 hover:from-[#6D28D9] hover:via-violet-500 hover:to-purple-500 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-[#7C3AED]/30 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>{loading ? 'Signing In...' : 'Sign In to Workspace'}</span>
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              )}

              {mode === 'signup' && (
                <form onSubmit={handleSignUpSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => {
                        clearFeedback();
                        setFullName(e.target.value);
                      }}
                      placeholder="Full name"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 focus:border-[#7C3AED] transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="signup-email"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Work Email
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        clearFeedback();
                        setEmail(e.target.value);
                      }}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 focus:border-[#7C3AED] transition-colors"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="signup-password"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => {
                          clearFeedback();
                          setPassword(e.target.value);
                        }}
                        placeholder="At least 6 characters"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 focus:border-[#7C3AED] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#7C3AED] via-violet-600 to-purple-600 hover:from-[#6D28D9] hover:via-violet-500 hover:to-purple-500 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-[#7C3AED]/30 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>{loading ? 'Creating Account...' : 'Create Workspace Account'}</span>
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              )}

              {mode === 'forgot' && (
                <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Work Email
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        clearFeedback();
                        setEmail(e.target.value);
                      }}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 focus:border-[#7C3AED] transition-colors"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#7C3AED] via-violet-600 to-purple-600 hover:from-[#6D28D9] hover:via-violet-500 hover:to-purple-500 disabled:opacity-60 text-white text-sm font-semibold transition-all cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Mail className="w-4 h-4" />
                    )}
                    <span>{loading ? 'Sending Reset Link...' : 'Send Reset Link'}</span>
                  </button>
                </form>
              )}

              {mode !== 'forgot' && (
                <div className="mt-5">
                  <div className="relative flex items-center justify-center my-4">
                    <div className="border-t border-[#1F2436] w-full" />
                    <span className="px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider shrink-0">
                      OR
                    </span>
                    <div className="border-t border-[#1F2436] w-full" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading || googleLoading}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-[#1F2436] bg-[#090A0F]/75 hover:bg-[#1A1D2B] disabled:opacity-60 text-slate-100 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {googleLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    )}
                    <span>{googleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
                  </button>
                </div>
              )}

              {/* Footer Security Badges */}
              <div className="mt-6 pt-5 border-t border-[#1F2436] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-300">
                <div className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>Workspace-isolated memory</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>Evidence-grounded retrieval</span>
                </div>
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="h-6" />
        </main>
      )}
    </div>
  );
}

interface VerifyEmailGateProps {
  user: User;
  onRefreshStatus: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function VerifyEmailGate({
  user,
  onRefreshStatus,
  onSignOut,
}: VerifyEmailGateProps) {
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleResend() {
    setSending(true);
    setError(null);
    setMessage(null);
    try {
      await sendEmailVerification(user);
      setCooldown(60);
      setMessage(
        `Verification email sent to ${user.email}. Click the link in your inbox, then click Refresh Status below.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setSending(false);
    }
  }

  async function handleCheckVerified() {
    setRefreshing(true);
    setError(null);
    setMessage(null);
    try {
      await onRefreshStatus();
      if (!auth.currentUser?.emailVerified) {
        setMessage(
          'Your email is still unverified. Open the verification link in your inbox first, then check again.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh verification status.');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090A0F] text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-[#11131D] backdrop-blur-xl border border-[#1F2436] rounded-2xl p-7 shadow-2xl space-y-5">
        <BrandLogo size="md" showText variant="light" />

        <div className="space-y-2 pt-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
            <Mail className="w-4 h-4" />
            <span>Email verification required</span>
          </div>
          <h1 className="text-xl font-bold text-white">
            Verify your email to open your workspace
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            For workspace security, ECHO NEXUS requires a verified email address before accessing
            your organization&apos;s documents.
          </p>
          <p className="text-xs font-medium text-slate-400">
            Signed in as: <span className="text-white">{user.email}</span>
          </p>
        </div>

        {message && (
          <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-400/35 text-xs text-indigo-100 leading-relaxed flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 leading-relaxed">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleCheckVerified}
            disabled={refreshing}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 text-white text-sm font-semibold transition-all cursor-pointer"
          >
            {refreshing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{refreshing ? 'Checking verification...' : "I've Verified — Refresh Status"}</span>
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={sending || cooldown > 0}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-60 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            <span>
              {cooldown > 0
                ? `Resend available in ${cooldown}s`
                : sending
                  ? 'Sending email...'
                  : 'Resend Verification Email'}
            </span>
          </button>
        </div>

        <div className="pt-3 border-t border-white/10 flex items-center justify-between">
          <span className="text-xs text-slate-400">Wrong email address?</span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-rose-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
