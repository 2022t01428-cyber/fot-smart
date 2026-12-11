import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { useCart } from '../../lib/cartStore.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { DiningMethod, Order, SlotAvailability } from '../../shared/types.ts';

export default function CheckoutPage() {
  const { authReady, firebaseUser, profile } = useAuth();
  const { cart, totalMinor, clearCart } = useCart();
  const navigate = useNavigate();

  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [diningMethod, setDiningMethod] = useState<DiningMethod>('TAKEAWAY');
  const [slots, setSlots] = useState<SlotAvailability[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [note, setNote] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [serverDiffError, setServerDiffError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (!profile || profile.status !== 'APPROVED') {
      navigate(profile ? '/pending' : '/onboarding', { replace: true });
    }
  }, [authReady, firebaseUser, profile, navigate]);

  const loadSlots = () => {
    if (!cart) return;
    setLoadingSlots(true);
    apiFetch<{ slots: SlotAvailability[] }>(
      `/api/public/menu?date=${cart.date}&meal=${cart.meal}`
    )
      .then((res) => {
        setSlots(res.slots || []);
        const firstOpen = (res.slots || []).find((s) => s.remaining > 0);
        if (firstOpen && !selectedSlot) {
          setSelectedSlot(firstOpen.slotStart);
        }
      })
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  };

  useEffect(() => {
    loadSlots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.date, cart?.meal]);

  if (!cart || cart.items.length === 0) {
    return (
      <StudentLayout>
        <div className="max-w-lg mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold">Nothing to check out</h1>
          <Link to="/menu" className="inline-block px-5 py-2.5 rounded-xl bg-[#166534] text-white text-sm font-semibold">
            Browse Menu
          </Link>
        </div>
      </StudentLayout>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) {
      toast.error('Please select a pickup time slot.');
      return;
    }
    setServerDiffError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          date: cart.date,
          meal: cart.meal,
          diningMethod,
          pickupSlotStart: selectedSlot,
          note,
          items: cart.items.map((it) => ({
            menuItemId: it.menuItemId,
            foodId: it.foodId,
            variantId: it.variantId,
            quantity: it.quantity,
            expectedUnitPriceMinor: it.unitPriceMinor,
          })),
        }),
      });
      clearCart();
      toast.success(`Order ${res.order.pickupCode} confirmed!`);
      navigate(`/orders/${res.order.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerDiffError(err.message);
        toast.error(err.message);
        loadSlots();
      } else {
        toast.error('Failed to place order.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StudentLayout>
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Checkout</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
            {cart.date} · {UI_STRINGS.meals[cart.meal]}
          </p>
        </div>

        {serverDiffError && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200"
          >
            {serverDiffError}
          </div>
        )}

        {/* Dining Method */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-semibold text-sm">1. Dining Method</h2>
          <div className="grid grid-cols-2 gap-3">
            {(['TAKEAWAY', 'DINE_IN'] as DiningMethod[]).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setDiningMethod(method)}
                className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors ${
                  diningMethod === method
                    ? 'border-[#166534] bg-[#166534] text-white'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {UI_STRINGS.diningMethods[method]}
              </button>
            ))}
          </div>
        </section>

        {/* Pickup Slot Picker */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-semibold text-sm">2. Pickup Time Slot</h2>
          {loadingSlots ? (
            <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : slots.length === 0 ? (
            <p className="text-xs text-slate-500">No pickup slots available for this meal.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {slots.map((slot) => {
                const full = slot.remaining <= 0;
                const active = selectedSlot === slot.slotStart;
                return (
                  <button
                    key={slot.slotStart}
                    type="button"
                    disabled={full}
                    onClick={() => setSelectedSlot(slot.slotStart)}
                    className={`min-h-[52px] p-2.5 rounded-xl border text-left transition-colors ${
                      full
                        ? 'opacity-40 cursor-not-allowed border-slate-200 dark:border-slate-800'
                        : active
                        ? 'border-[#166534] bg-[#166534]/10 dark:border-[#4ADE80]'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-mono-tabular text-xs font-bold">
                      {slot.slotStart} – {slot.slotEnd}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {full ? 'Slot full' : `${slot.remaining} left`}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Note + Summary */}
        <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <label htmlFor="order-note" className="block text-xs font-semibold mb-1">
              Optional Note to Kitchen
            </label>
            <textarea
              id="order-note"
              rows={2}
              maxLength={250}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Less spicy gravy if possible"
              className="w-full p-3 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-slate-700 text-sm"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {UI_STRINGS.noteDisclaimer}
            </p>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2 text-sm">
            {cart.items.map((it) => (
              <div
                key={`${it.menuItemId}_${it.variantId}`}
                className="flex items-center justify-between"
              >
                <span>
                  {it.quantity} × {it.foodName} ({it.variantName})
                </span>
                <span className="font-mono-tabular">{formatLkr(it.unitPriceMinor * it.quantity)}</span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-bold text-base">
              <span>Total</span>
              <span className="font-mono-tabular text-[#166534] dark:text-[#4ADE80]">
                {formatLkr(totalMinor)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
            <div className="font-semibold">{UI_STRINGS.paymentNote}</div>
            <div>{UI_STRINGS.noShowPolicySummary}</div>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedSlot}
            className="w-full min-h-[48px] rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Confirming order...' : 'Confirm Pre-Order'}
          </button>
        </section>
      </form>
    </StudentLayout>
  );
}
