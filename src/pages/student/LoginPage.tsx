import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { UI_STRINGS } from '../../shared/strings.ts';

export default function LoginPage() {
  const {
    authReady,
    firebaseUser,
    profile,
    role,
    needsOnboarding,
    redirectError,
    signInWithUniversityGoogle,
    signInWithUniversityGoogleRedirect,
  } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (redirectError) {
      setError(redirectError.message);
      setErrorCode(redirectError.code || null);
    }
  }, [redirectError]);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (role && role !== 'STUDENT') {
      navigate('/admin', { replace: true });
    } else if (needsOnboarding) {
      navigate('/onboarding', { replace: true });
    } else if (profile?.status === 'APPROVED') {
      navigate('/home', { replace: true });
    } else if (profile) {
      navigate('/pending', { replace: true });
    }
  }, [authReady, firebaseUser, profile, role, needsOnboarding, navigate]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setErrorCode(null);
    setLoading(true);
    const res = await signInWithUniversityGoogle();
    setLoading(false);
    if (res.redirecting) return;
    if (!res.ok) {
      setError(res.error || UI_STRINGS.restrictedDomainError);
      setErrorCode(res.errorCode || null);
      return;
    }
    if (res.needsOnboarding) {
      navigate('/onboarding', { replace: true });
    } else if (res.profile?.status === 'APPROVED') {
      navigate('/home', { replace: true });
    } else {
      navigate('/pending', { replace: true });
    }
  };

  const handleRedirectSignIn = async () => {
    setError(null);
    setErrorCode(null);
    setLoading(true);
    const res = await signInWithUniversityGoogleRedirect();
    setLoading(false);
    if (!res.ok) {
      setError(res.error || UI_STRINGS.restrictedDomainError);
      setErrorCode(res.errorCode || null);
    }
  };

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  return (
    <StudentLayout>
      <div className="max-w-md mx-auto py-8">
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#166534] dark:text-[#4ADE80]">
              <ShieldCheck className="w-4 h-4" />
              <span>University of Colombo · FoT</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Student Sign In</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with your verified University of Colombo student Google account (
              <span className="font-mono-tabular">@stu.cmb.ac.lk</span>).
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-800 dark:text-red-200 space-y-3"
            >
              <p>{error}</p>

              {errorCode === 'auth/unauthorized-domain' && currentHost && (
                <div className="pt-2 border-t border-red-200 dark:border-red-900/60 text-xs space-y-2">
                  <p className="font-semibold">
                    Add this domain in Firebase Console → Authentication → Settings → Authorized domains:
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2 py-1.5 rounded-lg bg-white/80 dark:bg-[#0B1117] font-mono-tabular break-all text-[11px]">
                      {currentHost}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(currentHost);
                        toast.success('Copied hostname');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-700 text-white font-semibold shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                  <a
                    href="https://console.firebase.google.com/project/unicanteen-83bc5/authentication/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    Open Firebase Authorized Domains
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-3"
            >
              {loading ? 'Verifying university account...' : 'Continue with University Google Account'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleRedirectSignIn}
              className="w-full py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors"
            >
              Popup blocked? Sign in via full-page redirect
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {UI_STRINGS.pdpaNotice}
          </p>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Canteen staff or faculty admin?</span>
            <Link to="/admin/login" className="font-semibold text-[#166534] dark:text-[#4ADE80] hover:underline">
              Staff Login
            </Link>
          </div>
        </div>
      </div>
    </StudentLayout>
  );
}
