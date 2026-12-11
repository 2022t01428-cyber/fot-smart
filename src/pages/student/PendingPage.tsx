import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, XCircle } from 'lucide-react';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';

export default function PendingPage() {
  const { authReady, firebaseUser, profile, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (profile?.status === 'APPROVED') {
      navigate('/home', { replace: true });
    }
  }, [authReady, firebaseUser, profile, navigate]);

  const status = profile?.status || 'PENDING';

  return (
    <StudentLayout>
      <div className="max-w-md mx-auto py-8">
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-5">
          {status === 'PENDING' && (
            <>
              <Clock className="w-8 h-8 text-[#F97316]" />
              <h1 className="text-2xl font-bold">Approval Pending</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Your registration ({profile?.normalizedIndex}) has been submitted and is waiting for canteen manager verification.
              </p>
              <button
                type="button"
                onClick={refreshProfile}
                className="w-full min-h-[44px] rounded-xl bg-[#166534] text-white text-sm font-semibold"
              >
                Check Approval Status
              </button>
            </>
          )}

          {status === 'REJECTED' && (
            <>
              <XCircle className="w-8 h-8 text-red-600" />
              <h1 className="text-2xl font-bold">Registration Needs Correction</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Reason: <span className="font-semibold">{profile?.statusReason || 'Please verify your index number or contact details.'}</span>
              </p>
              <Link
                to="/onboarding"
                className="block w-full text-center min-h-[44px] leading-[44px] rounded-xl bg-[#166534] text-white text-sm font-semibold"
              >
                Correct and Resubmit
              </Link>
            </>
          )}

          {status === 'SUSPENDED' && (
            <>
              <AlertTriangle className="w-8 h-8 text-red-600" />
              <h1 className="text-2xl font-bold">Account Suspended</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Reason: <span className="font-semibold">{profile?.statusReason || 'Policy violation'}</span>
              </p>
              {profile?.suspendedUntil && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Suspended until: {profile.suspendedUntil}
                </p>
              )}
            </>
          )}

          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium"
          >
            Sign Out
          </button>
        </div>
      </div>
    </StudentLayout>
  );
}
