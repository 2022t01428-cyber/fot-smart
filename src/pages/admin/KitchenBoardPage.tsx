import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { toast } from 'sonner';
import { AdminGuard } from '../../components/AdminGuard.tsx';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { db } from '../../lib/firebase.ts';
import { computePreparationRows } from '../../shared/pricingAndUnits.ts';
import { getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType, Order, OrderStatus } from '../../shared/types.ts';

export default function KitchenBoardPage() {
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('ALL');

  const fetchOrders = () => {
    apiFetch<{ orders: Order[] }>(`/api/admin/orders?date=${date}&meal=${meal}`)
      .then((res) => setOrders(res.orders || []))
      .catch(() => {});
  };

  useEffect(() => {
    fetchOrders();
    const q = query(collection(db, 'orders'), where('date', '==', date));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const mealOrders = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
          .filter((o) => o.meal === meal)
          .sort(
            (a, b) =>
              a.pickupSlotStart.localeCompare(b.pickupSlotStart) ||
              a.pickupCode.localeCompare(b.pickupCode)
          );
        setOrders(mealOrders);
      },
      () => {}
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, meal]);

  const prepSummary = useMemo(() => computePreparationRows(orders), [orders]);

  const slots = useMemo(
    () => Array.from(new Set(orders.map((o) => o.pickupSlotStart))).sort(),
    [orders]
  );

  const visibleOrders = useMemo(
    () =>
      orders.filter((o) =>
        selectedSlot === 'ALL' ? true : o.pickupSlotStart === selectedSlot
      ),
    [orders, selectedSlot]
  );

  const advanceOrder = async (orderId: string, toStatus: OrderStatus) => {
    try {
      await apiFetch(`/api/admin/orders/${orderId}/transition`, {
        method: 'POST',
        body: JSON.stringify({ toStatus }),
      });
      toast.success(`Moved order to ${toStatus}`);
      fetchOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Status update failed.');
    }
  };

  const handleMarkSlotReady = async () => {
    if (selectedSlot === 'ALL') {
      toast.error('Select a specific pickup slot first.');
      return;
    }
    const targetIds = visibleOrders
      .filter((o) => o.status === 'CONFIRMED' || o.status === 'PREPARING')
      .map((o) => o.id);
    if (targetIds.length === 0) {
      toast.info('No orders to mark ready in this slot.');
      return;
    }
    try {
      await apiFetch('/api/admin/orders/bulk-transition', {
        method: 'POST',
        body: JSON.stringify({
          orderIds: targetIds,
          toStatus: 'READY',
          reason: `Bulk mark slot ${selectedSlot} ready`,
        }),
      });
      toast.success(`Marked ${targetIds.length} order(s) in ${selectedSlot} as READY.`);
      fetchOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Bulk update failed.');
    }
  };

  const columns: Array<{ status: OrderStatus; title: string; next?: OrderStatus; btnLabel?: string }> = [
    { status: 'CONFIRMED', title: 'To Cook (Confirmed)', next: 'PREPARING', btnLabel: 'Start Cooking' },
    { status: 'PREPARING', title: 'Preparing', next: 'READY', btnLabel: 'Mark Ready' },
    { status: 'READY', title: 'Ready at Counter' },
  ];

  return (
    <AdminGuard minRole="STAFF">
      <AdminLayout title="Kitchen Board">
        <div className="space-y-6">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono-tabular"
              />
              {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMeal(m)}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold ${
                    meal === m
                      ? 'bg-[#166534] text-white'
                      : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {UI_STRINGS.meals[m]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedSlot}
                onChange={(e) => setSelectedSlot(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono-tabular"
              >
                <option value="ALL">All Pickup Slots</option>
                {slots.map((s) => (
                  <option key={s} value={s}>
                    Slot {s}
                  </option>
                ))}
              </select>
              {selectedSlot !== 'ALL' && (
                <button
                  type="button"
                  onClick={handleMarkSlotReady}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F97316] text-white text-xs font-bold"
                >
                  Mark Slot Ready
                </button>
              )}
            </div>
          </div>

          {/* Live Dish Totals */}
          <section className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4">
            <h2 className="text-sm font-bold mb-3">Committed Cooking Totals ({UI_STRINGS.meals[meal]})</h2>
            {prepSummary.rows.length === 0 ? (
              <p className="text-xs text-slate-500">No committed orders for this meal yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {prepSummary.rows.map((r) => (
                  <div
                    key={`${r.foodId}_${r.variantId}`}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="text-xs font-semibold truncate">{r.foodName}</div>
                    <div className="text-[11px] text-slate-500">{r.variantName}</div>
                    <div className="font-mono-tabular text-xl font-bold text-[#166534] dark:text-[#4ADE80] mt-1">
                      {r.committedPortions} portions
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular">
                      Dine-in {r.dineInPortions} · Takeaway {r.takeawayPortions}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3-Column Touch Kitchen Board */}
          <div className="grid lg:grid-cols-3 gap-6">
            {columns.map((col) => {
              const colOrders = visibleOrders.filter((o) => o.status === col.status);
              return (
                <div
                  key={col.status}
                  className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 className="font-bold text-sm">{col.title}</h3>
                    <span className="font-mono-tabular text-xs font-bold text-slate-500">
                      {colOrders.length}
                    </span>
                  </div>

                  <div className="space-y-3 max-h-[560px] overflow-y-auto">
                    {colOrders.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">Empty</p>
                    ) : (
                      colOrders.map((order) => (
                        <div
                          key={order.id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1117] space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono-tabular text-2xl font-bold text-[#166534] dark:text-[#4ADE80]">
                              {order.pickupCode}
                            </span>
                            <span className="text-xs font-mono-tabular text-slate-500">
                              {order.pickupSlotStart} · {UI_STRINGS.diningMethods[order.diningMethod]}
                            </span>
                          </div>
                          <ul className="text-sm space-y-1">
                            {order.items.map((it, idx) => (
                              <li key={idx} className="font-medium">
                                {it.quantity} × {it.foodName} ({it.variantName})
                              </li>
                            ))}
                          </ul>
                          {order.note && (
                            <div className="text-xs text-[#F97316] font-medium">
                              Note: {order.note}
                            </div>
                          )}
                          {col.next && (
                            <button
                              type="button"
                              onClick={() => advanceOrder(order.id, col.next!)}
                              className="w-full min-h-[52px] rounded-xl bg-[#166534] text-white font-bold text-sm hover:bg-green-800 transition-colors"
                            >
                              {col.btnLabel}
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AdminLayout>
    </AdminGuard>
  );
}
