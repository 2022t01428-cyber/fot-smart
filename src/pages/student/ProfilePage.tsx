import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { uploadImageWithFallback } from '../../lib/firebase.ts';
import type { Department } from '../../shared/types.ts';

export default function ProfilePage() {
  const { authReady, firebaseUser, profile, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [saving, setSaving] = useState(false);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [reqDept, setReqDept] = useState('');
  const [reqIndex, setReqIndex] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (profile) {
      setFullName(profile.fullName || '');
      setContactNumber(profile.contactNumber || '');
      setPhotoURL(profile.photoURL || '');
      setReqDept(profile.departmentId || '');
      setReqIndex(profile.normalizedIndex || '');
    }
  }, [authReady, firebaseUser, profile, navigate]);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>('/api/public/bootstrap')
      .then((res) => setDepartments(res.departments || []))
      .catch(() => {});
  }, []);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    try {
      const { url } = await uploadImageWithFallback(file, `students/${firebaseUser.uid}/avatar.webp`);
      setPhotoURL(url);
      toast.success('Photo ready — click Save Changes.');
    } catch {
      toast.error('Could not process photo.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, contactNumber, photoURL }),
      });
      await refreshProfile();
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleAcademicRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      await apiFetch('/api/auth/academic-request', {
        method: 'POST',
        body: JSON.stringify({
          requestedDepartmentId: reqDept,
          requestedIndexNumber: reqIndex,
          reason: reqReason,
        }),
      });
      toast.success('Academic change request submitted for manager approval.');
      setReqReason('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Request failed.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const deptName = departments.find((d) => d.id === profile?.departmentId)?.name || profile?.departmentId;
  const activeStrikes = (profile?.noShowStrikes || []).filter((s) => !s.cleared);

  return (
    <StudentLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">My Profile</h1>
          <button
            type="button"
            onClick={logout}
            className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
          >
            Sign Out
          </button>
        </div>

        {/* Account & Contact */}
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <div className="flex items-center gap-4">
            {photoURL ? (
              <img
                src={photoURL}
                alt={fullName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-slate-200 dark:bg-slate-800" />
            )}
            <div className="space-y-1">
              <div className="font-semibold text-base">{profile?.fullName}</div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                {profile?.normalizedIndex} · {deptName}
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="text-xs text-slate-500 block pt-1"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Contact Number</label>
              <input
                type="tel"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl bg-[#166534] text-white text-sm font-semibold"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        {/* No-Show Strikes */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <h2 className="font-semibold text-base">No-Show Strikes ({activeStrikes.length})</h2>
          {activeStrikes.length === 0 ? (
            <p className="text-xs text-slate-500">
              Clean record — no active no-show strikes.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {activeStrikes.map((s) => (
                <div
                  key={s.orderId}
                  className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800"
                >
                  <span className="font-mono-tabular font-semibold">{s.reference}</span>
                  <span className="text-slate-500 font-mono-tabular">{s.at.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Academic Change Request */}
        <form
          onSubmit={handleAcademicRequest}
          className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <div>
            <h2 className="font-semibold text-base">Request Department or Index Correction</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Academic fields are locked after registration. Requests are reviewed by a manager.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <select
              value={reqDept}
              onChange={(e) => setReqDept(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={reqIndex}
              onChange={(e) => setReqIndex(e.target.value)}
              placeholder="Index number"
              className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular uppercase"
            />
          </div>
          <input
            type="text"
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Reason for correction (min 5 characters)"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={submittingReq || reqReason.trim().length < 5}
            className="min-h-[44px] px-4 rounded-xl border border-[#166534] text-[#166534] dark:border-[#4ADE80] dark:text-[#4ADE80] text-xs font-semibold disabled:opacity-40"
          >
            Submit Academic Request
          </button>
        </form>
      </div>
    </StudentLayout>
  );
}
