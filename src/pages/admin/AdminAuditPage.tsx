import React, { useEffect, useState } from 'react';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import type { AuditLog } from '../../shared/types.ts';
import { toast } from 'sonner';

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [targetType, setTargetType] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (typeFilter: string) => {
    setLoading(true);
    try {
      const qs = typeFilter ? `?targetType=${encodeURIComponent(typeFilter)}` : '';
      const res = await apiFetch<{ logs: AuditLog[] }>(`/api/admin/audit${qs}`);
      setLogs(res.logs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(targetType);
  }, [targetType]);

  return (
    <AdminLayout title="System Audit Log">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {['', 'order', 'menu', 'food', 'schedule', 'user', 'settings', 'wasteRecord'].map((t) => (
            <button
              key={t || 'all'}
              type="button"
              onClick={() => setTargetType(t)}
              className={`px-3 py-1.5 rounded-xl border font-semibold ${
                targetType === t
                  ? 'bg-[#166534] text-white border-[#166534]'
                  : 'bg-white dark:bg-[#131B24] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t || 'All Events'}
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Reason / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Loading audit log...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No audit entries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap text-slate-500">
                      {new Date(l.createdAt).toLocaleString('en-LK')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{l.actorEmail}</div>
                      <div className="text-slate-400">{l.actorRole}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular font-semibold">{l.action}</td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {l.targetType}:{l.targetId}
                    </td>
                    <td className="px-4 py-3 max-w-sm">
                      {l.reason && <div className="font-medium mb-1">Reason: {l.reason}</div>}
                      {l.after != null && (
                        <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                          {JSON.stringify(l.after)}
                        </div>
                      )}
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
