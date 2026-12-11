import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import type { Review } from '../../shared/types.ts';

export default function MyReviewsPage() {
  const { authReady, firebaseUser } = useAuth();
  const navigate = useNavigate();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');

  const load = () => {
    setLoading(true);
    apiFetch<{ reviews: Review[] }>('/api/reviews/mine')
      .then((res) => setReviews(res.reviews || []))
      .catch(() => setReviews([]))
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

  const handleSaveEdit = async (id: string) => {
    try {
      await apiFetch(`/api/reviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ rating: editRating, comment: editComment }),
      });
      toast.success('Review updated.');
      setEditingId(null);
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update review.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/reviews/${id}`, { method: 'DELETE' });
      toast.success('Review deleted.');
      setReviews((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete review.');
    }
  };

  return (
    <StudentLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <h1 className="text-2xl font-bold tracking-tight">My Reviews</h1>

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((k) => (
              <div key={k} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
            You haven&apos;t reviewed any dishes yet. Collected orders can be reviewed from their order page.
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm">{rev.foodName}</div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold text-amber-500">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      {rev.rating}/5
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(rev.id)}
                      aria-label="Delete review"
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {editingId === rev.id ? (
                  <div className="space-y-2">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button key={s} type="button" onClick={() => setEditRating(s)}>
                          <Star
                            className={`w-5 h-5 ${
                              s <= editRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(rev.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#166534] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {rev.comment || 'No comment written.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(rev.id);
                        setEditRating(rev.rating);
                        setEditComment(rev.comment || '');
                      }}
                      className="text-xs font-semibold text-[#166534] dark:text-[#4ADE80]"
                    >
                      Edit Review
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentLayout>
  );
}
