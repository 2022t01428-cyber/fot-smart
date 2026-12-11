import React, { useEffect, useState } from 'react';
import { Check, Eye, Search, ShieldOff, UserCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import type { AccountStatus, Order, UserDoc } from '../../shared/types.ts';

interface AcademicRequest {
  id: string;
  uid: string;
  studentEmail?: string;
  currentIndex?: string;
  currentDepartmentId?: string;
  requestedDepartmentId: string;
  requestedIndexNumber: string;
  reason?: string;
  status: string;
  createdAt: string;
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState<UserDoc[]>([]);
  const [academicRequests, setAcademicRequests] = useState<AcademicRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [drawerStudent, setDrawerStudent] = useState<UserDoc | null>(null);
  const [historyOrders, setHistoryOrders] = useState<Order[]>([]);
  const [frequentFoods, setFrequentFoods] = useState<Array<{ foodName: string; qty: number }>>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [clearReason, setClearReason] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ students: UserDoc[]; academicRequests: AcademicRequest[] }>(
        '/api/admin/students'
      );
      setStudents(res.students);
      setAcademicRequests(res.academicRequests);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateStatus = async (uid: string, status: AccountStatus, reason = '') => {
    try {
      await apiFetch(`/api/admin/students/${uid}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason }),
      });
      toast.success(`Student marked ${status}`);
      await load();
      if (drawerStudent?.uid === uid) {
        setDrawerStudent((prev) => (prev ? { ...prev, status, statusReason: reason } : null));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const openHistory = async (student: UserDoc) => {
    setDrawerStudent(student);
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{
        orders: Order[];
        frequentFoods: Array<{ foodName: string; qty: number }>;
      }>(`/api/admin/students/${student.uid}/history`);
      setHistoryOrders(res.orders);
      setFrequentFoods(res.frequentFoods);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleClearStrike = async (uid: string, orderId: string) => {
    if (clearReason.trim().length < 3) {
      toast.error('Enter a short reason before clearing a strike');
      return;
    }
    try {
      await apiFetch(`/api/admin/students/${uid}/clear-strike`, {
        method: 'POST',
        body: JSON.stringify({ orderId, reason: clearReason.trim() }),
      });
      toast.success('Strike cleared and ordering pause lifted');
      setClearReason('');
      await load();
      setDrawerStudent((prev) =>
        prev
          ? {
              ...prev,
              orderingPausedUntil: null,
              noShowStrikes: (prev.noShowStrikes || []).map((s) =>
                s.orderId === orderId ? { ...s, cleared: true } : s
              ),
            }
          : null
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear strike');
    }
  };

  const handleResolveRequest = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/api/admin/academic-requests/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      toast.success(`Academic change request ${decision.toLowerCase()}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resolve request');
    }
  };

  const filtered = students.filter((s) => {
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        s.fullName?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.indexNumber?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <AdminLayout title="Students & Verification">
      <div className="space-y-6">
        {/* Pending Academic Change Requests */}
        {academicRequests.length > 0 && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 p-4 space-y-3">
            <h2 className="font-bold text-sm text-amber-900 dark:text-amber-300">
              Pending Academic Detail Change Requests ({academicRequests.length})
            </h2>
            <div className="space-y-2">
              {academicRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl bg-white dark:bg-[#131B24] p-3 flex flex-wrap items-center justify-between gap-3 text-xs border border-amber-200/70 dark:border-slate-800"
                >
                  <div>
                    <div className="font-semibold">
                      {req.studentEmail || req.uid} → Requested Index{' '}
                      <span className="font-mono-tabular">{req.requestedIndexNumber}</span> (Dept:{' '}
                      {req.requestedDepartmentId.toUpperCase()})
                    </div>
                    {req.reason && <div className="text-slate-500 mt-0.5">{req.reason}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResolveRequest(req.id, 'APPROVED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#166534] text-white font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveRequest(req.id, 'REJECTED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 text-red-600 font-semibold"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  statusFilter === st
                    ? 'bg-[#166534] text-white border-[#166534]'
                    : 'bg-white dark:bg-[#131B24] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, index, email..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] text-xs"
            />
          </div>
        </div>

        {/* Students Table */}
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Index / Dept</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Strikes</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Loading students...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No matching students.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const activeStrikes = (s.noShowStrikes || []).filter((st) => !st.cleared).length;
                  return (
                    <tr key={s.uid}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-sm">{s.fullName}</div>
                        <div className="text-slate-500">{s.email}</div>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular">
                        <div>{s.indexNumber || '—'}</div>
                        <div className="text-slate-500 uppercase">{s.departmentId || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold ${
                            s.status === 'APPROVED'
                              ? 'text-[#166534] dark:text-[#4ADE80]'
                              : s.status === 'PENDING'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular">
                        <span className={activeStrikes > 0 ? 'text-red-600 font-semibold' : 'text-slate-400'}>
                          {activeStrikes} active
                        </span>
                        {s.orderingPausedUntil && (
                          <div className="text-[11px] text-amber-600">
                            Paused until {s.orderingPausedUntil.slice(0, 10)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openHistory(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            History
                          </button>
                          {s.status !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => void updateStatus(s.uid, 'APPROVED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#166534] text-white font-semibold"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Approve
                            </button>
                          )}
                          {s.status === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => void updateStatus(s.uid, 'SUSPENDED', 'Suspended by canteen manager')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 text-red-600 font-semibold"
                            >
                              <ShieldOff className="w-3.5 h-3.5" />
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Detail & Strike Drawer */}
      {drawerStudent && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-lg bg-white dark:bg-[#131B24] h-full overflow-y-auto p-6 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold">{drawerStudent.fullName}</h3>
                <p className="text-xs text-slate-500 font-mono-tabular">
                  {drawerStudent.indexNumber} · {drawerStudent.email} · {drawerStudent.contactNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerStudent(null)}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Strikes Section */}
            <div className="space-y-3">
              <h4 className="font-bold text-sm">No-Show Strikes</h4>
              {(drawerStudent.noShowStrikes || []).length === 0 ? (
                <p className="text-xs text-slate-500">No strikes recorded.</p>
              ) : (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={clearReason}
                    onChange={(e) => setClearReason(e.target.value)}
                    placeholder="Reason for clearing a strike (e.g. Verified lab overrun)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                  />
                  {(drawerStudent.noShowStrikes || []).map((st) => (
                    <div
                      key={st.orderId}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-mono-tabular font-semibold">{st.reference}</div>
                        <div className="text-slate-500">{st.at.slice(0, 10)}</div>
                      </div>
                      {st.cleared ? (
                        <span className="text-green-600 font-semibold">Cleared</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleClearStrike(drawerStudent.uid, st.orderId)}
                          className="px-3 py-1 rounded-lg bg-amber-600 text-white font-semibold"
                        >
                          Clear Strike
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Frequent Foods */}
            {frequentFoods.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-bold text-sm">Frequent Items</h4>
                <div className="flex flex-wrap gap-2">
                  {frequentFoods.map((ff) => (
                    <span
                      key={ff.foodName}
                      className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                    >
                      {ff.foodName} ({ff.qty})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Order History */}
            <div className="space-y-2">
              <h4 className="font-bold text-sm">Recent Orders ({historyOrders.length})</h4>
              {loadingHistory ? (
                <div className="text-xs text-slate-500">Loading order history...</div>
              ) : historyOrders.length === 0 ? (
                <div className="text-xs text-slate-500">No orders placed yet.</div>
              ) : (
                <div className="space-y-2">
                  {historyOrders.map((o) => (
                    <div
                      key={o.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                    >
                      <div>
                        <div className="font-mono-tabular font-semibold">
                          {o.pickupCode} · {o.date} {o.meal}
                        </div>
                        <div className="text-slate-500">
                          {o.items.map((i) => `${i.quantity}x ${i.foodName}`).join(', ')}
                        </div>
                      </div>
                      <div className="text-right">
                        <OrderStatusLabel status={o.status} />
                        <div className="font-mono-tabular font-semibold mt-1">{formatLkr(o.totalMinor)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
