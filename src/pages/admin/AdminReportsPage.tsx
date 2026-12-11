import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import { addDaysToColomboDate, getColomboToday } from '../../shared/timeAndSlots.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import type { DailyStat, Order, WasteRecord } from '../../shared/types.ts';

interface ReportsResponse {
  startDate: string;
  endDate: string;
  dailyStats: DailyStat[];
  orders: Order[];
  wasteRecords: WasteRecord[];
}

export default function AdminReportsPage() {
  const [endDate, setEndDate] = useState(getColomboToday());
  const [startDate, setStartDate] = useState(addDaysToColomboDate(getColomboToday(), -13));
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ReportsResponse>(
        `/api/admin/reports?startDate=${startDate}&endDate=${endDate}`
      );
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [startDate, endDate]);

  // Compute live from orders in range so today's live activity is always reflected accurately alongside dailyStats
  const orders = data?.orders || [];
  const totalOrders = orders.length;
  const collectedOrders = orders.filter((o) => o.status === 'COLLECTED').length;
  const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED').length;
  const noShowOrders = orders.filter((o) => o.status === 'NO_SHOW').length;

  const orderedValueMinor = orders
    .filter((o) => o.status !== 'CANCELLED')
    .reduce((sum, o) => sum + o.totalMinor, 0);
  const collectedPaidValueMinor = orders
    .filter((o) => o.status === 'COLLECTED' && o.paymentStatus === 'PAID')
    .reduce((sum, o) => sum + o.totalMinor, 0);
  const cashPaidMinor = orders
    .filter((o) => o.status === 'COLLECTED' && o.paymentStatus === 'PAID' && o.paidMethod !== 'LANKAQR')
    .reduce((sum, o) => sum + o.totalMinor, 0);
  const lankaQrPaidMinor = orders
    .filter((o) => o.status === 'COLLECTED' && o.paymentStatus === 'PAID' && o.paidMethod === 'LANKAQR')
    .reduce((sum, o) => sum + o.totalMinor, 0);

  // Build daily breakdown from orders
  const dailyMap = new Map<
    string,
    { date: string; orderedLkr: number; collectedPaidLkr: number; orders: number; collected: number }
  >();
  for (const o of orders) {
    const cur = dailyMap.get(o.date) || {
      date: o.date,
      orderedLkr: 0,
      collectedPaidLkr: 0,
      orders: 0,
      collected: 0,
    };
    cur.orders += 1;
    if (o.status !== 'CANCELLED') {
      cur.orderedLkr += o.totalMinor / 100;
    }
    if (o.status === 'COLLECTED') {
      cur.collected += 1;
      if (o.paymentStatus === 'PAID') {
        cur.collectedPaidLkr += o.totalMinor / 100;
      }
    }
    dailyMap.set(o.date, cur);
  }
  const chartData = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  const exportCsv = () => {
    const headers = ['Date', 'TotalOrders', 'CollectedOrders', 'OrderedValueLKR', 'CollectedPaidValueLKR'];
    const lines = chartData.map((r) =>
      [r.date, r.orders, r.collected, r.orderedLkr.toFixed(2), r.collectedPaidLkr.toFixed(2)].join(',')
    );
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canteen_report_${startDate}_to_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminLayout title="Financial & Operational Reports">
      <div className="space-y-6">
        <div className="no-print rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold"
            >
              <Printer className="w-4 h-4" />
              Print Report
            </button>
          </div>
        </div>

        {/* Strict Separation: Ordered Value vs Collected & Paid Value */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="text-xs text-slate-500">Collected & Paid Value</div>
            <div className="text-2xl font-bold font-mono-tabular text-[#166534] dark:text-[#4ADE80] mt-1">
              {formatLkr(collectedPaidValueMinor)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Cash: {formatLkr(cashPaidMinor)} · LankaQR: {formatLkr(lankaQrPaidMinor)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="text-xs text-slate-500">Ordered Value (Non-Cancelled)</div>
            <div className="text-2xl font-bold font-mono-tabular mt-1">
              {formatLkr(orderedValueMinor)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Committed/Pending pre-order value (uncollected orders included)
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="text-xs text-slate-500">Fulfillment Rate</div>
            <div className="text-2xl font-bold font-mono-tabular mt-1">
              {totalOrders > 0 ? `${Math.round((collectedOrders / totalOrders) * 100)}%` : '0%'}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {collectedOrders} collected / {totalOrders} placed
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="text-xs text-slate-500">Cancellations & No-Shows</div>
            <div className="text-2xl font-bold font-mono-tabular mt-1 text-amber-600">
              {cancelledOrders} / {noShowOrders}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Cancelled orders vs uncollected no-shows</div>
          </div>
        </div>

        {/* Chart */}
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="font-bold text-base mb-4">Daily Ordered Value vs Collected Paid Value (LKR)</h3>
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">Loading chart...</div>
          ) : chartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No orders in selected date range.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData}>
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="orderedLkr" name="Ordered Value (LKR)" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collectedPaidLkr" name="Collected & Paid (LKR)" fill="#166534" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
