import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../lib/authContext.tsx';
import type { Role } from '../shared/types.ts';

const ROLE_WEIGHT: Record<Role, number> = {
  STUDENT: 1,
  STAFF: 2,
  MANAGER: 3,
  SUPER_ADMIN: 4,
};

export function AdminGuard({
  minRole = 'STAFF',
  children,
}: {
  minRole?: Role;
  children: React.ReactNode;
}) {
  const { authReady, firebaseUser, role, profile, logout } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1117]">
        <div className="text-sm text-slate-500">Verifying staff session...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/admin/login" replace />;
  }

  const userWeight = role ? ROLE_WEIGHT[role] : 0;
  const requiredWeight = ROLE_WEIGHT[minRole];

  if (userWeight < ROLE_WEIGHT.STAFF || profile?.isDisabled) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-xl font-bold">Access Denied</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This account does not have permission to access the FoT Canteen Admin Portal.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              to="/home"
              className="px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold"
            >
              Student Portal
            </Link>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (userWeight < requiredWeight) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-xl font-bold">Restricted Section</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This page requires <span className="font-mono-tabular font-semibold">{minRole}</span> permissions.
          </p>
          <Link
            to="/admin"
            className="inline-block px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
