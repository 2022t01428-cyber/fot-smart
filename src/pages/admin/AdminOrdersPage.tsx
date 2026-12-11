import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AdminGuard } from '../../components/AdminGuard.tsx';
import { AdminLayout } from '../../components/Layout.tsx';
import { OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { canTransitionOrder } from '../../shared/orderTransitions.ts';
import { getColomboToday } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type {
  Department,
  DiningMethod,
  Food,
  MealType,
  Order,
  OrderStatus,
} from '../../shared/types.ts';

const KANBAN_COLS: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COLLECTED'];

export default function AdminOrdersPage() {
  const { role } = useAuth();
  const [view, setView] = useState<'table' | 'kanban'>('table');
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [diningFilter, setDiningFilter] = useState<DiningMethod | 'ALL'>('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [foodFilter, setFoodFilter] = useState('ALL');
  const [slotFilter, setSlotFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [orders, setOrders] = useState<Order[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [foods, setFoods] = useState<Food[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);

  const [correctModalOrder, setCorrectModalOrder] = useState<Order | null>(null);
  const [correctTargetStatus, setCorrectTargetStatus] = useState<OrderStatus>('COLLECTED');
  const [correctReason, setCorrectReason] = useState('');

  const loadOrders = () => {
    const q = meal === 'ALL' ? `date=${date}` : `date=${date}&meal=${meal}`;
    apiFetch<{ orders: Order[] }>(`/api/admin/orders?${q}`)
      .then((res) => setOrders(res.orders || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, meal]);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>('/api/public/bootstrap')
      .then((r) => setDepartments(r.departments || []))
      .catch(() => {});
    apiFetch<{ foods: Food[] }>('/api/admin/foods')
      .then((r) => setFoods(r.foods || []))
      .catch(() => {});
  }, []);

  const slots = useMemo(
    () => Array.from(new Set(orders.map((o) => o.pickupSlotStart))).sort(),
    [orders]
  );

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (diningFilter !== 'ALL' && o.diningMethod !== diningFilter) return false;
      if (deptFilter !== 'ALL' && o.departmentId !== deptFilter) return false;
      if (slotFilter !== 'ALL' && o.pickupSlotStart !== slotFilter) return false;
      if (foodFilter !== 'ALL' && !o.items.some((i) => i.foodId === foodFilter)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          o.pickupCode.toLowerCase().includes(q) ||
          o.reference.toLowerCase().includes(q) ||
          (o.studentName || '').toLowerCase().includes(q) ||
          (o.studentIndex || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, statusFilter, diningFilter, deptFilter, slotFilter, foodFilter, search]);

  const handleTransition = async (order: Order, toStatus: OrderStatus) => {
    const check = canTransitionOrder(order.status, toStatus, role || 'STAFF');
    if (!check.allowed) {
      toast.error(check.reason || 'Transition not allowed.');
      return;
    }
    let reason: string | undefined;
    if (toStatus === 'CANCELLED') {
      reason = 'Cancelled by canteen staff';
    }
    try {
      await apiFetch(`/api/admin/orders/${order.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ toStatus, reason }),
      });
      toast.success(`${order.pickupCode} -> ${toStatus}`);
      loadOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Transition failed.');
    }
  };

  const handleBulkAction = async (toStatus: OrderStatus) => {
    if (selectedIds.size === 0) return;
    try {
      const res = await apiFetch<{ results: Array<{ ok: boolean }> }>(
        '/api/admin/orders/bulk-transition',
        {
          method: 'POST',
          body: JSON.stringify({
            orderIds: Array.from(selectedIds),
            toStatus,
            reason: toStatus === 'CANCELLED' ? 'Bulk cancelled by staff' : 'Bulk transition',
          }),
        }
      );
      const okCount = res.results.filter((r) => r.ok).length;
      toast.success(`Updated ${okCount} of ${res.results.length} selected orders.`);
      setSelectedIds(new Set());
      loadOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Bulk action failed.');
    }
  };

  const handleSuperAdminCorrect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctModalOrder) return;
    try {
      await apiFetch(`/api/admin/orders/${correctModalOrder.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: correctTargetStatus,
          reason: correctReason,
        }),
      });
      toast.success('Audited correction applied.');
      setCorrectModalOrder(null);
      setCorrectReason('');
      loadOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Correction failed.');
    }
  };

  return (
    <AdminGuard minRole="STAFF">
      <AdminLayout title="Orders & Kanban">
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-mono-tabular"
                />
                <select
                  value={meal}
                  onChange={(e) => setMeal(e.target.value as MealType | 'ALL')}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
                >
                  <option value="ALL">All Meals</option>
                  <option value="BREAKFAST">Breakfast</option>
                  <option value="LUNCH">Lunch</option>
                  <option value="DINNER">Dinner</option>
                </select>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Code, index, student..."
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
                />
              </div>

              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setView('table')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    view === 'table' ? 'bg-white dark:bg-[#131B24]' : ''
                  }`}
                >
                  Table
                </button>
                <button
                  type="button"
                  onClick={() => setView('kanban')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    view === 'kanban' ? 'bg-white dark:bg-[#131B24]' : ''
                  }`}
                >
                  Kanban
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'ALL')}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
              >
                <option value="ALL">Status: All</option>
                {(['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COLLECTED', 'CANCELLED', 'NO_SHOW'] as OrderStatus[]).map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
              <select
                value={slotFilter}
                onChange={(e) => setSlotFilter(e.target.value)}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-mono-tabular"
              >
                <option value="ALL">Slot: All</option>
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={diningFilter}
                onChange={(e) => setDiningFilter(e.target.value as DiningMethod | 'ALL')}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
              >
                <option value="ALL">Dining: All</option>
                <option value="DINE_IN">Dine-in</option>
                <option value="TAKEAWAY">Takeaway</option>
              </select>
              <select
                value={foodFilter}
                onChange={(e) => setFoodFilter(e.target.value)}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
              >
                <option value="ALL">Food: All</option>
                {foods.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
              >
                <option value="ALL">Dept: All</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code}
                  </option>
                ))}
              </select>
            </div>

            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="font-semibold">{selectedIds.size} selected:</span>
                {(['CONFIRMED', 'PREPARING', 'READY', 'CANCELLED'] as OrderStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleBulkAction(st)}
                    className="px-3 py-1.5 rounded-lg bg-[#166534] text-white font-semibold"
                  >
                    Mark {st}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Table View */}
          {view === 'table' ? (
            <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="p-3">
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 && selectedIds.size === filtered.length}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds(new Set(filtered.map((o) => o.id)));
                          else setSelectedIds(new Set());
                        }}
                      />
                    </th>
                    <th className="p-3 font-medium">Code</th>
                    <th className="p-3 font-medium">Student</th>
                    <th className="p-3 font-medium">Meal · Slot</th>
                    <th className="p-3 font-medium">Items</th>
                    <th className="p-3 font-medium text-right">Total</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(o.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(o.id);
                            else next.delete(o.id);
                            setSelectedIds(next);
                          }}
                        />
                      </td>
                      <td className="p-3 font-mono-tabular font-bold text-[#166534] dark:text-[#4ADE80]">
                        {o.pickupCode}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{o.studentName}</div>
                        <div className="font-mono-tabular text-slate-400">{o.studentIndex}</div>
                      </td>
                      <td className="p-3 font-mono-tabular">
                        {UI_STRINGS.meals[o.meal]} · {o.pickupSlotStart}
                      </td>
                      <td className="p-3 max-w-[220px] truncate">
                        {o.items.map((i) => `${i.quantity}× ${i.foodName}`).join(', ')}
                      </td>
                      <td className="p-3 text-right font-mono-tabular font-semibold">
                        {formatLkr(o.totalMinor)}
                      </td>
                      <td className="p-3">
                        <OrderStatusLabel status={o.status} />
                      </td>
                      <td className="p-3 space-x-2 whitespace-nowrap">
                        {o.status === 'PLACED' && (
                          <button
                            type="button"
                            onClick={() => handleTransition(o, 'CONFIRMED')}
                            className="text-[#166534] font-semibold hover:underline"
                          >
                            Confirm
                          </button>
                        )}
                        {o.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => handleTransition(o, 'PREPARING')}
                            className="text-[#F97316] font-semibold hover:underline"
                          >
                            Prepare
                          </button>
                        )}
                        {o.status === 'PREPARING' && (
                          <button
                            type="button"
                            onClick={() => handleTransition(o, 'READY')}
                            className="text-emerald-600 font-semibold hover:underline"
                          >
                            Ready
                          </button>
                        )}
                        {role === 'SUPER_ADMIN' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectModalOrder(o);
                              setCorrectTargetStatus(o.status);
                            }}
                            className="text-slate-500 hover:underline"
                          >
                            Correct
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            /* Kanban Board with Drag-and-Drop */
            <div className="grid md:grid-cols-5 gap-4 overflow-x-auto">
              {KANBAN_COLS.map((colStatus) => {
                const colOrders = filtered.filter((o) => o.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (!dragOrderId) return;
                      const dragged = orders.find((x) => x.id === dragOrderId);
                      setDragOrderId(null);
                      if (dragged && dragged.status !== colStatus) {
                        void handleTransition(dragged, colStatus);
                      }
                    }}
                    className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 min-h-[380px]"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold">
                      <span>{colStatus}</span>
                      <span className="font-mono-tabular text-slate-400">{colOrders.length}</span>
                    </div>
                    {colOrders.map((o) => (
                      <div
                        key={o.id}
                        draggable
                        onDragStart={() => setDragOrderId(o.id)}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] cursor-grab space-y-1 text-xs"
                      >
                        <div className="flex justify-between font-mono-tabular font-bold">
                          <span className="text-[#166534] dark:text-[#4ADE80]">{o.pickupCode}</span>
                          <span>{o.pickupSlotStart}</span>
                        </div>
                        <div className="truncate font-medium">{o.studentIndex}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {o.items.map((i) => `${i.quantity}× ${i.foodName}`).join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* SUPER_ADMIN Audited Correction Modal */}
        {correctModalOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={handleSuperAdminCorrect}
              className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <h3 className="font-bold text-lg">
                SUPER_ADMIN Order Correction ({correctModalOrder.pickupCode})
              </h3>
              <select
                value={correctTargetStatus}
                onChange={(e) => setCorrectTargetStatus(e.target.value as OrderStatus)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm"
              >
                {(['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COLLECTED', 'CANCELLED', 'NO_SHOW'] as OrderStatus[]).map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
              <input
                type="text"
                required
                minLength={5}
                value={correctReason}
                onChange={(e) => setCorrectReason(e.target.value)}
                placeholder="Audit reason for override..."
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectModalOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold"
                >
                  Apply Audited Correction
                </button>
              </div>
            </form>
          </div>
        )}
      </AdminLayout>
    </AdminGuard>
  );
}
