import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatColomboDateTime } from '../../shared/timeAndSlots.ts';
import type { NotificationDoc } from '../../shared/types.ts';

export default function NotificationsPage() {
  const { authReady, firebaseUser } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiFetch<{ notifications: NotificationDoc[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications || []))
      .catch(() => setNotifications([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    load();
  }, [authReady, firebaseUser, navigate]);

  const markAllRead = async () => {
    await apiFetch('/api/notifications/mark-read', { method: 'POST', body: JSON.stringify({}) });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <StudentLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] dark:text-[#4ADE80] hover:underline"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-20 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 space-y-1 ${
                  n.isRead
                    ? 'bg-white dark:bg-[#131B24] border-slate-200 dark:border-slate-800'
                    : 'bg-[#166534]/5 dark:bg-[#22C55E]/10 border-[#166534]/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{n.title}</span>
                  <span className="text-[11px] text-slate-400 font-mono-tabular">
                    {formatColomboDateTime(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                {n.link && (
                  <Link
                    to={n.link}
                    className="inline-block text-xs font-semibold text-[#166534] dark:text-[#4ADE80] pt-1"
                  >
                    View details
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentLayout>
  );
}
