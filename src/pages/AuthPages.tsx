import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Eye,
  EyeOff,
  ArrowRight,
  MailCheck,
  RefreshCw,
  LogOut,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { formatAuthError, useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { BrandMark } from '../components/ui/BrandMark';
import { GENERATED_AUTH_BACKDROP } from '../utils/defaultData';
import { useToast } from '../components/ui/Toast';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  rememberMe: z.boolean().optional(),
});

const signupSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required').max(100),
    email: z.string().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Use at least 8 characters')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v === true, 'You must accept the Terms & Privacy Policy'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const forgotSchema = z.object({
  email: z.string().email('Enter a valid email address'),
});

function passwordStrength(pw: string): { label: string; score: number; barColor: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: 'Weak', score: 25, barColor: 'bg-rose-500' };
  if (score === 2) return { label: 'Fair', score: 50, barColor: 'bg-amber-500' };
  if (score === 3) return { label: 'Strong', score: 75, barColor: 'bg-emerald-500' };
  return { label: 'Very Strong', score: 100, barColor: 'bg-violet-500' };
}

const AuthLayout: React.FC<{ headline: string; children: React.ReactNode }> = ({ headline, children }) => {
  const { branding } = useBranding();
  const bgUrl = branding.authBranding.loginBgUrl || GENERATED_AUTH_BACKDROP;
  const logoUrl = branding.authBranding.loginLogoUrl || branding.logoUrl;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--brand-bg)] text-[var(--brand-text)]">
      <div className="relative hidden lg:flex lg:col-span-6 flex-col justify-between overflow-hidden border-r border-white/10 p-10">
        <img
          src={bgUrl}
          alt={branding.appName}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/60 to-[#0B0C10]/30" />

        <div className="relative z-10 flex items-center gap-3">
          <BrandMark size="md" overrideSrc={logoUrl} />
          <div>
            <p className="font-display text-lg font-semibold tracking-tight text-white">{branding.appName}</p>
            <p className="text-xs text-slate-300">{branding.tagline}</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-4">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white">
            {headline}
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Every account, transaction, budget, and savings milestone is isolated to your verified profile with integer minor-unit precision.
          </p>
          <div className="flex items-center gap-3 pt-2 text-xs text-slate-400">
            <span>Integer Ledger</span>
            <span aria-hidden="true">·</span>
            <span>Private Cloud Sync</span>
            <span aria-hidden="true">·</span>
            <span>Explainable Intelligence</span>
          </div>
        </div>
      </div>

      <div className="flex lg:col-span-6 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <div className="flex items-center gap-3 min-w-0">
              <BrandMark size="md" overrideSrc={logoUrl} />
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold">{branding.appName}</p>
                <p className="truncate text-xs text-[var(--brand-text-muted)]">{branding.tagline}</p>
              </div>
            </div>
            <PWAInstallButton variant="header" alwaysShowTrigger />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
};

export const FirebaseUnconfiguredScreen: React.FC = () => {
  const { branding } = useBranding();
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--brand-bg)] p-6 text-[var(--brand-text)]">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Firebase Configuration Required</h1>
            <p className="text-xs text-[var(--brand-text-muted)]">{branding.appName}</p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-[var(--brand-text-muted)]">
          Authentication and Cloud Firestore are not configured in this environment yet. Provide valid Firebase web credentials in <code className="text-[var(--brand-text)]">firebase-applet-config.json</code> or <code className="text-[var(--brand-text)]">.env</code> (<code className="text-[var(--brand-text)]">VITE_FIREBASE_*</code>) and restart the server.
        </p>
      </div>
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { loginWithEmail, loginWithGoogle } = useAuth();
  const { branding } = useBranding();
  const { pushToast } = useToast();
  const [showPw, setShowPw] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: true },
  });

  const rememberMe = watch('rememberMe') ?? true;

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setAuthErr(null);
    try {
      await loginWithEmail(values.email, values.password, Boolean(values.rememberMe));
      pushToast({ kind: 'success', title: 'Signed in successfully' });
    } catch (err) {
      setAuthErr(formatAuthError(err));
    }
  };

  const handleGoogle = async () => {
    setAuthErr(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle(rememberMe);
      pushToast({ kind: 'success', title: 'Signed in with Google' });
    } catch (err) {
      setAuthErr(formatAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AuthLayout headline={branding.authBranding.loginHeadline}>
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold tracking-tight">Sign in</h2>
        <p className="mt-1 text-sm text-[var(--brand-text-muted)]">Access your private financial workspace.</p>

        {authErr && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {authErr}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Email Address</label>
            <input
              type="email"
              autoComplete="email"
              {...register('email')}
              placeholder="name@example.com"
              className="mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 dark:bg-black/25 bg-slate-50 px-3.5 py-2.5 text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)]/60"
            />
            {errors.email && <p className="mt-1 text-xs text-rose-400">{errors.email.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Password</label>
              <Link to="/forgot-password" className="text-xs font-medium text-[var(--brand-accent)] hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1.5">
              <input
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('password')}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 dark:bg-black/25 bg-slate-50 px-3.5 py-2.5 pr-10 text-sm text-[var(--brand-text)]"
              />
              <button
                type="button"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="mt-1 text-xs text-rose-400">{errors.password.message}</p>}
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--brand-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              {...register('rememberMe')}
              className="h-4 w-4 rounded border-white/20 accent-[var(--brand-primary)]"
            />
            Remember me on this device
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-[var(--brand-text-muted)]">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <button
          type="button"
          disabled={googleLoading}
          onClick={handleGoogle}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-black/10 dark:border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-[var(--brand-text)] hover:bg-white/10 transition-colors disabled:opacity-50"
        >
          <span className="font-semibold text-[var(--brand-accent)]">G</span>
          {googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
        </button>

        <p className="mt-6 text-center text-xs text-[var(--brand-text-muted)]">
          New here?{' '}
          <Link to="/signup" className="font-medium text-[var(--brand-accent)] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export const SignupPage: React.FC = () => {
  const { signupWithEmail, loginWithGoogle } = useAuth();
  const { branding } = useBranding();
  const { pushToast } = useToast();
  const [showPw, setShowPw] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof signupSchema>>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '', acceptTerms: false },
  });

  const pwValue = watch('password') || '';
  const strength = passwordStrength(pwValue);

  const onSubmit = async (values: z.infer<typeof signupSchema>) => {
    setAuthErr(null);
    try {
      await signupWithEmail(values.fullName, values.email, values.password);
      pushToast({ kind: 'success', title: 'Account created', message: 'Verification email sent to your inbox.' });
    } catch (err) {
      setAuthErr(formatAuthError(err));
    }
  };

  return (
    <AuthLayout headline={branding.authBranding.signupHeadline}>
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold tracking-tight">Create account</h2>
        <p className="mt-1 text-sm text-[var(--brand-text-muted)]">Start tracking with isolated cloud persistence.</p>

        {authErr && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {authErr}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Full Name</label>
            <input
              type="text"
              {...register('fullName')}
              placeholder="Aarav Sharma"
              className="mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 px-3.5 py-2.5 text-sm text-[var(--brand-text)]"
            />
            {errors.fullName && <p className="mt-1 text-xs text-rose-400">{errors.fullName.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Email Address</label>
            <input
              type="email"
              {...register('email')}
              placeholder="name@example.com"
              className="mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 px-3.5 py-2.5 text-sm text-[var(--brand-text)]"
            />
            {errors.email && <p className="mt-1 text-xs text-rose-400">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Password</label>
            <div className="relative mt-1.5">
              <input
                type={showPw ? 'text' : 'password'}
                {...register('password')}
                placeholder="Min 8 chars, letters & numbers"
                className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 px-3.5 py-2.5 pr-10 text-sm text-[var(--brand-text)]"
              />
              <button
                type="button"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--brand-text-muted)]"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {pwValue.length > 0 && (
              <div className="mt-2 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full transition-all duration-200 ${strength.barColor}`} style={{ width: `${strength.score}%` }} />
                </div>
                <p className="text-[11px] text-[var(--brand-text-muted)]">Strength: {strength.label}</p>
              </div>
            )}
            {errors.password && <p className="mt-1 text-xs text-rose-400">{errors.password.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Confirm Password</label>
            <input
              type={showPw ? 'text' : 'password'}
              {...register('confirmPassword')}
              placeholder="Re-enter password"
              className="mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 px-3.5 py-2.5 text-sm text-[var(--brand-text)]"
            />
            {errors.confirmPassword && <p className="mt-1 text-xs text-rose-400">{errors.confirmPassword.message}</p>}
          </div>

          <label className="flex items-start gap-2 text-xs text-[var(--brand-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              {...register('acceptTerms')}
              className="mt-0.5 h-4 w-4 rounded border-white/20 accent-[var(--brand-primary)]"
            />
            <span>I accept the Terms of Service and Privacy Policy for isolated financial data storage.</span>
          </label>
          {errors.acceptTerms && <p className="text-xs text-rose-400">{errors.acceptTerms.message}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {isSubmitting ? 'Creating account...' : 'Create Account'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-[var(--brand-text-muted)]">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <button
          type="button"
          onClick={() => loginWithGoogle(true).catch((e) => setAuthErr(formatAuthError(e)))}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-black/10 dark:border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium hover:bg-white/10"
        >
          <span className="font-semibold text-[var(--brand-accent)]">G</span>
          Sign up with Google
        </button>

        <p className="mt-6 text-center text-xs text-[var(--brand-text-muted)]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[var(--brand-accent)] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { sendResetEmail } = useAuth();
  const { branding } = useBranding();
  const [sent, setSent] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof forgotSchema>>({
    resolver: zodResolver(forgotSchema),
  });

  const onSubmit = async (values: z.infer<typeof forgotSchema>) => {
    setErrMsg(null);
    try {
      await sendResetEmail(values.email);
      setSent(true);
    } catch (err) {
      setErrMsg(formatAuthError(err));
    }
  };

  return (
    <AuthLayout headline={branding.authBranding.forgotHeadline}>
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold">Reset password</h2>
        <p className="mt-1 text-sm text-[var(--brand-text-muted)]">
          We will send a secure password recovery link to your verified email.
        </p>

        {errMsg && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {errMsg}
          </div>
        )}

        {sent ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-medium">Recovery email sent</p>
                <p className="mt-1 text-xs text-emerald-200/80">
                  Check your inbox and spam folder, then follow the reset link.
                </p>
              </div>
            </div>
            <Link
              to="/login"
              className="flex w-full items-center justify-center rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white"
            >
              Return to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Email Address</label>
              <input
                type="email"
                {...register('email')}
                placeholder="name@example.com"
                className="mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/20 px-3.5 py-2.5 text-sm text-[var(--brand-text)]"
              />
              {errors.email && <p className="mt-1 text-xs text-rose-400">{errors.email.message}</p>}
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isSubmitting ? 'Sending link...' : 'Send Reset Link'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-[var(--brand-text-muted)]">
          Remembered your password?{' '}
          <Link to="/login" className="font-medium text-[var(--brand-accent)] hover:underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export const VerifyEmailGatePage: React.FC = () => {
  const { firebaseUser, resendVerification, refreshVerificationState, logout } = useAuth();
  const { pushToast } = useToast();
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const ok = await refreshVerificationState();
      if (ok) {
        pushToast({ kind: 'success', title: 'Email verified', message: 'Welcome to your workspace.' });
      } else {
        pushToast({ kind: 'warning', title: 'Not verified yet', message: 'Click the link in your inbox first, then refresh.' });
      }
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    try {
      await resendVerification();
      pushToast({ kind: 'success', title: 'Verification email sent', message: `Sent to ${firebaseUser?.email}` });
    } catch (err) {
      pushToast({ kind: 'error', title: 'Could not resend', message: formatAuthError(err) });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--brand-bg)] p-6 text-[var(--brand-text)]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
          <MailCheck className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-2xl font-semibold">Verify your email</h2>
        <p className="mt-2 text-sm text-[var(--brand-text-muted)]">
          To protect your financial records, we sent a verification link to{' '}
          <span className="font-medium text-[var(--brand-text)]">{firebaseUser?.email}</span>. Open the link and confirm below.
        </p>
        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : "I've Verified — Continue"}
          </button>
          <button
            type="button"
            onClick={handleResend}
            className="w-full rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium hover:bg-white/5"
          >
            Resend Verification Email
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
