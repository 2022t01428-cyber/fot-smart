import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, MessageSquareReply, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import type { Food, Review } from '../../shared/types.ts';

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [foods, setFoods] = useState<Food[]>([]);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [hideReasonMap, setHideReasonMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [revRes, foodRes] = await Promise.all([
        apiFetch<{ reviews: Review[] }>('/api/admin/reviews'),
        apiFetch<{ foods: Food[] }>('/api/admin/foods'),
      ]);
      setReviews(revRes.reviews);
      setFoods(foodRes.foods);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load reviews');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRespond = async (id: string) => {
    const response = (replyMap[id] || '').trim();
    if (!response) return;
    try {
      await apiFetch(`/api/admin/reviews/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
      toast.success('Manager reply posted');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to post reply');
    }
  };

  const handleToggleHide = async (r: Review) => {
    const isHidden = !r.isHidden;
    const reason = (hideReasonMap[r.id] || '').trim();
    if (isHidden && reason.length < 3) {
      toast.error('Enter a moderation reason (min 3 chars) to hide a review');
      return;
    }
    try {
      await apiFetch(`/api/admin/reviews/${r.id}/hide`, {
        method: 'POST',
        body: JSON.stringify({ isHidden, reason }),
      });
      toast.success(isHidden ? 'Review hidden' : 'Review restored');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update visibility');
    }
  };

  const lowRatedFoods = foods.filter((f) => f.reviewCount > 0 && f.averageRating < 3.0);

  return (
    <AdminLayout title="Food Reviews Moderation">
      <div className="space-y-6">
        {lowRatedFoods.length > 0 && (
          <div className="rounded-2xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4" />
              Low-Rated Food Quality Alerts (&lt; 3.0★)
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {lowRatedFoods.map((f) => (
                <div key={f.id} className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131B24] border border-red-200 dark:border-red-900">
                  <span className="font-semibold">{f.name}</span> ·{' '}
                  <span className="font-mono-tabular text-red-600">{f.averageRating.toFixed(1)}★</span> ({f.reviewCount} reviews)
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading reviews...</div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            No student reviews submitted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div
                key={r.id}
                className={`rounded-2xl bg-white dark:bg-[#131B24] border p-5 space-y-3 ${
                  r.isHidden ? 'border-red-300 dark:border-red-900 opacity-75' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm">{r.foodName}</div>
                    <div className="text-xs text-slate-500">
                      {r.authorDisplayName} · <span className="font-mono-tabular font-semibold text-amber-600">{r.rating}★</span> ·{' '}
                      {new Date(r.createdAt).toLocaleDateString('en-LK')}
                      {r.isHidden && ` · HIDDEN (${r.hiddenReason})`}
                    </div>
                  </div>
                </div>

                {r.comment && <p className="text-sm text-slate-700 dark:text-slate-200">{r.comment}</p>}

                {r.managerResponse && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] text-xs">
                    <span className="font-semibold text-[#166534] dark:text-[#4ADE80]">Canteen Reply: </span>
                    {r.managerResponse}
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyMap[r.id] ?? r.managerResponse ?? ''}
                      onChange={(e) => setReplyMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder="Write official canteen reply..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRespond(r.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#166534] text-white font-semibold shrink-0"
                    >
                      <MessageSquareReply className="w-3.5 h-3.5" />
                      Reply
                    </button>
                  </div>

                  <div className="flex gap-2">
                    {!r.isHidden && (
                      <input
                        type="text"
                        value={hideReasonMap[r.id] || ''}
                        onChange={(e) => setHideReasonMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Mandatory reason to hide..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleHide(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      {r.isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {r.isHidden ? 'Restore Review' : 'Hide Review'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
