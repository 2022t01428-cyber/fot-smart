import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch } from '../../lib/api.ts';

export default function AdminLoginPage() {
  const { authReady, firebaseUser, role, signInAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminReady, setAdminReady] = useState(true);

  useEffect(() => {
    apiFetch<{ adminFirestoreReady: boolean }>('/api/public/health')
      .then((h) => setAdminReady(h.adminFirestoreReady))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (authReady && firebaseUser && role && role !== 'STUDENT') {
      navigate('/admin', { replace: true });
    }
  }, [authReady, firebaseUser, role, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your staff email and password.');
      return;
    }
    setLoading(true);
    const res = await signInAdmin(email, password);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
      return;
    }
    navigate('/admin', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
      <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#166534] dark:text-[#4ADE80]">
            <Lock className="w-4 h-4" />
            <span>FoT Smart Canteen Operations</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Staff &amp; Admin Sign In</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Authorized canteen staff, managers, and faculty administrators only.
          </p>
        </div>

        {!adminReady && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              Server Admin SDK lacks Firestore permissions on <span className="font-mono-tabular">unicanteen-83bc5</span>. Grant Cloud Datastore User &amp; Firebase Auth Admin IAM roles (or set <span className="font-mono-tabular">FIREBASE_CLIENT_EMAIL</span> &amp; <span className="font-mono-tabular">FIREBASE_PRIVATE_KEY</span>) and provision a staff role via <span className="font-mono-tabular">scripts/set-role.ts</span>.
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold mb-1.5">
              Staff Email
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm"
            />
          </div>

          <div>
            <label htmlFor="admin-pass" className="block text-xs font-semibold mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="admin-pass"
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm"
              />
              <button
                type="button"
                aria-label={showPass ? 'Hide password' : 'Show password'}
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-60 transition-colors"
          >
            {loading ? 'Signing in...' : 'Sign In to Operations'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex justify-between">
          <span>Looking to order a meal?</span>
          <Link to="/login" className="font-semibold text-[#166534] dark:text-[#4ADE80] hover:underline">
            Student Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
