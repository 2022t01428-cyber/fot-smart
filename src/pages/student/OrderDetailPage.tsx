import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import QRCode from 'qrcode';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { db } from '../../lib/firebase.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { STUDENT_CANCELLABLE_STATUSES } from '../../shared/orderTransitions.ts';
import { formatColomboDateTime } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { Order, OrderStatus, OrderStatusHistory, Review } from '../../shared/types.ts';

const TIMELINE_STEPS: OrderStatus[] = ['CONFIRMED', 'PREPARING', 'READY', 'COLLECTED'];

export default function OrderDetailPage() {
  const { id } = useParams();
  const { authReady, firebaseUser } = useAuth();
  const navigate = useNavigate();

  const [order, setOrder] = useState<Order | null>(null);
  const [history, setHistory] = useState<OrderStatusHistory[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const [reviewingIndex, setReviewingIndex] = useState<number | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [myReviewsByIndex, setMyReviewsByIndex] = useState<Record<number, Review>>({});

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (!id) return;

    const loadOrder = () => {
      Promise.all([
        apiFetch<{ order: Order; statusHistory: OrderStatusHistory[] }>(`/api/orders/${id}`),
        apiFetch<{ reviews: Review[] }>('/api/reviews/mine').catch(() => ({ reviews: [] as Review[] })),
      ])
        .then(([res, revRes]) => {
          setOrder(res.order);
          setHistory(res.statusHistory || []);
          const map: Record<number, Review> = {};
          for (const rv of revRes.reviews || []) {
            if (rv.orderId === res.order.id) {
              map[rv.orderItemIndex] = rv;
            }
          }
          setMyReviewsByIndex(map);
        })
        .catch(() => setOrder(null))
        .finally(() => setLoading(false));
    };

    loadOrder();

    // Real-time Firestore listener for live order status updates
    const unsub = onSnapshot(
      doc(db, 'orders', id),
      (snap) => {
        if (snap.exists()) {
          setOrder({ id: snap.id, ...(snap.data() as Omit<Order, 'id'>) });
        }
      },
      () => {
        // Fallback silently if rules/emulator aren't active; API polling handles it
      }
    );

    return () => unsub();
  }, [authReady, firebaseUser, id, navigate]);

  useEffect(() => {
    if (!order?.collectionToken) return;
    QRCode.toDataURL(order.collectionToken, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [order?.collectionToken]);

  const handleCancelOrder = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      const res = await apiFetch<{ ok: boolean; order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by student before deadline' }),
      });
      setOrder(res.order);
      setCancelOpen(false);
      toast.success('Order cancelled and stock released.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReview = async (itemIndex: number) => {
    if (!order) return;
    const item = order.items[itemIndex];
    if (!item) return;
    setSavingReview(true);
    try {
      const res = await apiFetch<{ ok: boolean; review: Review }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          foodId: item.foodId,
          orderId: order.id,
          orderItemIndex: itemIndex,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      if (res.review) {
        setMyReviewsByIndex((prev) => ({ ...prev, [itemIndex]: res.review }));
      }
      toast.success('Thank you! Your review has been published.');
      setReviewingIndex(null);
      setReviewComment('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not submit review.');
    } finally {
      setSavingReview(false);
    }
  };

  if (loading) {
    return (
      <StudentLayout>
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
      </StudentLayout>
    );
  }

  if (!order) {
    return (
      <StudentLayout>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold">Order not found</h1>
          <Link to="/orders" className="text-sm font-semibold text-[#166534] dark:text-[#4ADE80]">
            Back to orders
          </Link>
        </div>
      </StudentLayout>
    );
  }

  const canStudentCancel = STUDENT_CANCELLABLE_STATUSES.has(order.status);

  return (
    <StudentLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              {order.reference}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Order Tracking</h1>
          </div>
          <OrderStatusLabel status={order.status} />
        </div>

        {/* Big Pickup Code & QR Card */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 grid sm:grid-cols-2 gap-6 items-center">
          <div className="space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Pickup Code</div>
            <div className="font-mono-tabular text-5xl font-bold text-[#166534] dark:text-[#4ADE80]">
              {order.pickupCode}
            </div>
            <div className="text-sm text-slate-600 dark:text-slate-300 space-y-1 pt-2">
              <div>
                Meal: <span className="font-semibold">{UI_STRINGS.meals[order.meal]}</span> ({order.date})
              </div>
              <div>
                Slot:{' '}
                <span className="font-mono-tabular font-semibold">
                  {order.pickupSlotStart} – {order.pickupSlotEnd}
                </span>
              </div>
              <div>
                Method: <span className="font-semibold">{UI_STRINGS.diningMethods[order.diningMethod]}</span>
              </div>
              <div>
                Payment:{' '}
                <span className="font-semibold">
                  {order.paymentStatus === 'PAID'
                    ? `Paid (${order.paidMethod || 'COUNTER'})`
                    : 'Pay at counter'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center">
            {qrDataUrl && order.status !== 'CANCELLED' && order.status !== 'NO_SHOW' ? (
              <div className="p-3 bg-white rounded-2xl border border-slate-200">
                <img src={qrDataUrl} alt="Order collection QR code" className="w-44 h-44" />
              </div>
            ) : (
              <div className="text-xs text-slate-500">QR inactive for {order.status}</div>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
              Single-use collection QR (no personal data)
            </span>
          </div>
        </section>

        {/* Live Stepper */}
        {order.status !== 'CANCELLED' && order.status !== 'NO_SHOW' && (
          <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="grid grid-cols-4 gap-2">
              {TIMELINE_STEPS.map((st) => {
                const idx = TIMELINE_STEPS.indexOf(st);
                const curIdx =
                  order.status === 'PLACED' ? -1 : TIMELINE_STEPS.indexOf(order.status);
                const reached = curIdx >= idx;
                return (
                  <div key={st} className="space-y-1.5">
                    <div
                      className={`h-2 rounded-full ${
                        reached ? 'bg-[#22C55E]' : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                    <div
                      className={`text-[11px] font-semibold ${
                        reached ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-slate-400'
                      }`}
                    >
                      {st}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Items & Optional Review Trigger */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="font-semibold text-sm">Order Items</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {order.items.map((item, idx) => (
              <div key={`${item.menuItemId}_${idx}`} className="py-3 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <div>
                    <span className="font-semibold">
                      {item.quantity} × {item.foodName}
                    </span>{' '}
                    <span className="text-xs text-slate-500">({item.variantName})</span>
                  </div>
                  <div className="font-mono-tabular font-semibold">
                    {formatLkr(item.subtotalMinor)}
                  </div>
                </div>

                {order.status === 'COLLECTED' && (
                  <div>
                    {myReviewsByIndex[idx] ? (
                      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          Reviewed ({myReviewsByIndex[idx].rating}/5)
                        </span>
                        <Link to="/my-reviews" className="font-semibold text-[#166534] dark:text-[#4ADE80] hover:underline">
                          Edit in My Reviews
                        </Link>
                      </div>
                    ) : reviewingIndex === idx ? (
                      <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-3">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setReviewRating(star)}
                              className="p-1"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  star <= reviewRating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <textarea
                          rows={2}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Share optional feedback about taste or portion..."
                          className="w-full p-2.5 rounded-lg bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={savingReview}
                            onClick={() => handleSubmitReview(idx)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#166534] text-white text-xs font-semibold"
                          >
                            {savingReview ? 'Submitting...' : 'Submit Review'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewingIndex(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingIndex(idx);
                          setReviewRating(5);
                        }}
                        className="text-xs font-semibold text-[#166534] dark:text-[#4ADE80] hover:underline"
                      >
                        Rate &amp; Review this item
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800 font-bold">
            <span>Total</span>
            <span className="font-mono-tabular text-lg text-[#166534] dark:text-[#4ADE80]">
              {formatLkr(order.totalMinor)}
            </span>
          </div>

          {order.cancelReason && (
            <div className="text-xs text-red-600 dark:text-red-400 pt-1">
              Cancellation reason: {order.cancelReason}
            </div>
          )}

          {canStudentCancel && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="min-h-[44px] px-4 rounded-xl border border-red-300 text-red-600 dark:border-red-800 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                Cancel Order
              </button>
            </div>
          )}
        </section>

        {/* Status History */}
        {history.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-semibold text-sm">Activity Log</h2>
            <div className="space-y-2 text-xs">
              {history.map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>
                    <span className="font-semibold">{h.to}</span>
                    {h.reason ? ` — ${h.reason}` : ''}
                  </span>
                  <span className="font-mono-tabular text-slate-400">
                    {formatColomboDateTime(h.at)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        message="Your reserved portions and pickup slot will be released immediately. This action cannot be undone."
        confirmLabel={cancelling ? 'Cancelling...' : 'Yes, cancel order'}
        destructive
        onConfirm={handleCancelOrder}
        onCancel={() => setCancelOpen(false)}
      />
    </StudentLayout>
  );
}
