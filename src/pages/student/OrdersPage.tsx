import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StudentLayout } from '../../components/Layout.tsx';
import { OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { Order, OrderStatus } from '../../shared/types.ts';

export default function OrdersPage() {
  const { authReady, firebaseUser } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [dateFilter, setDateFilter] = useState('');

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    setLoading(true);
    apiFetch<{ orders: Order[] }>('/api/orders/mine')
      .then((res) => setOrders(res.orders || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [authReady, firebaseUser, navigate]);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (dateFilter && o.date !== dateFilter) return false;
      return true;
    });
  }, [orders, statusFilter, dateFilter]);

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight">My Orders</h1>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'ALL')}
              aria-label="Filter orders by status"
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-xs"
            >
              <option value="ALL">All Statuses</option>
              {(['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COLLECTED', 'CANCELLED', 'NO_SHOW'] as OrderStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                )
              )}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter orders by date"
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
            <p className="text-base font-semibold">No orders found</p>
            <Link
              to="/menu"
              className="inline-flex items-center min-h-[44px] px-5 rounded-xl bg-[#166534] text-white text-sm font-semibold"
            >
              Order a Meal
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((order) => (
              <Link
                key={order.id}
                to={`/orders/${order.id}`}
                className="block rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 hover:border-[#166534]/50 transition-colors"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular text-lg font-bold text-[#166534] dark:text-[#4ADE80]">
                        {order.pickupCode}
                      </span>
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        {order.date} · {UI_STRINGS.meals[order.meal]} · {order.pickupSlotStart}–
                        {order.pickupSlotEnd}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {order.items.map((it) => `${it.quantity}× ${it.foodName}`).join(', ')}
                    </div>
                  </div>
                  <div className="text-right space-y-1 shrink-0">
                    <OrderStatusLabel status={order.status} />
                    <div className="font-mono-tabular text-sm font-bold">
                      {formatLkr(order.totalMinor)}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </StudentLayout>
  );
}
