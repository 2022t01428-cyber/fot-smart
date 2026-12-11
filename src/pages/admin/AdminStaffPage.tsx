import React, { useEffect, useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import type { Role, UserDoc } from '../../shared/types.ts';

export default function AdminStaffPage() {
  const [staff, setStaff] = useState<UserDoc[]>([]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [uidInput, setUidInput] = useState('');
  const [role, setRole] = useState<'STAFF' | 'MANAGER' | 'SUPER_ADMIN'>('STAFF');
  const [lastResetLink, setLastResetLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ staff: UserDoc[] }>('/api/admin/staff');
      setStaff(res.staff);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load staff list');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLastResetLink(null);
    try {
      const res = await apiFetch<{ resetLink: string | null }>('/api/admin/staff/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          fullName: fullName.trim(),
          role,
          uid: uidInput.trim() || undefined,
        }),
      });
      setLastResetLink(res.resetLink);
      setEmail('');
      setFullName('');
      setUidInput('');
      toast.success('Staff account provisioned');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invite failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (uid: string, patch: { role?: Role; isDisabled?: boolean }) => {
    try {
      await apiFetch(`/api/admin/staff/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      toast.success('Staff permissions updated');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <AdminLayout title="Staff & Role Management">
      <div className="max-w-4xl space-y-6">
        <form
          onSubmit={handleInvite}
          className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <h2 className="font-bold text-base">Invite / Provision Staff Account</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Staff Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="canteen.staff@fot.cmb.ac.lk"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Kamal Perera"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'STAFF' | 'MANAGER' | 'SUPER_ADMIN')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="STAFF">STAFF (Counter & Kitchen)</option>
                <option value="MANAGER">MANAGER (Menus, Prep, Waste)</option>
                <option value="SUPER_ADMIN">SUPER_ADMIN (Full System)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Firebase UID (Optional)</label>
              <input
                type="text"
                value={uidInput}
                onChange={(e) => setUidInput(e.target.value)}
                placeholder="For existing Console user"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4" />
            {submitting ? 'Provisioning...' : 'Provision Staff Account'}
          </button>

          {lastResetLink && (
            <div className="p-3 rounded-xl bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 text-xs space-y-2">
              <div className="font-semibold text-green-800 dark:text-green-300">
                Password Setup Link Generated (share securely with staff member):
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={lastResetLink}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B1117] border border-green-200 dark:border-green-900 font-mono-tabular text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(lastResetLink);
                    toast.success('Copied link');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#166534] text-white font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Staff Member</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Account Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                    Loading staff accounts...
                  </td>
                </tr>
              ) : (
                staff.map((st) => (
                  <tr key={st.uid}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-sm">{st.fullName}</div>
                      <div className="text-slate-500">{st.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={st.role}
                        onChange={(e) => void handleUpdate(st.uid, { role: e.target.value as Role })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] font-semibold"
                      >
                        <option value="STAFF">STAFF</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleUpdate(st.uid, { isDisabled: !st.isDisabled })}
                        className={`px-3 py-1.5 rounded-lg font-semibold border ${
                          st.isDisabled
                            ? 'border-red-300 text-red-600'
                            : 'border-green-300 text-green-700 dark:text-green-400'
                        }`}
                      >
                        {st.isDisabled ? 'Disabled (Click to Enable)' : 'Active'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
