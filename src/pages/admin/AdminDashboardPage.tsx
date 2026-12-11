import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { AdminGuard } from '../../components/AdminGuard.tsx';
import { AdminLayout } from '../../components/Layout.tsx';
import { MealWindowStatusLabel } from '../../components/StatusLabel.tsx';
import { apiFetch } from '../../lib/api.ts';
import { getColomboToday } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType, OrderStatus, SlotAvailability } from '../../shared/types.ts';
import type { MealWindowState } from '../../shared/timeAndSlots.ts';

interface OverviewResponse {
  date: string;
  mealsSummary: Array<{
    meal: MealType;
    windowState: MealWindowState;
    totalOrders: number;
    byStatus: Record<OrderStatus, number>;
    slots: SlotAvailability[];
  }>;
  pendingApprovalOrders: number;
  stockAlerts: Array<{ meal: MealType; foodName: string; remaining: number; maxQuantity: number }>;
  displayToken: string;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState(getColomboToday());

  useEffect(() => {
    setLoading(true);
    apiFetch<OverviewResponse>(`/api/admin/overview?date=${date}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [date]);

  return (
    <AdminGuard minRole="STAFF">
      <AdminLayout title="Today at a Glance">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
              />
              {data?.displayToken && (
                <Link
                  to={`/display/${data.displayToken}`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131B24] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Open TV Queue Display</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Link
                to="/admin/counter"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold flex items-center"
              >
                Open Counter Mode
              </Link>
              <Link
                to="/admin/kitchen"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-semibold flex items-center"
              >
                Open Kitchen Board
              </Link>
            </div>
          </div>

          {/* Alerts */}
          {data && (data.pendingApprovalOrders > 0 || data.stockAlerts.length > 0) && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4" />
                <span>Operational Alerts</span>
              </div>
              {data.pendingApprovalOrders > 0 && (
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  {data.pendingApprovalOrders} order(s) in <span className="font-mono-tabular font-semibold">PLACED</span> awaiting confirmation.
                </div>
              )}
              {data.stockAlerts.map((a, idx) => (
                <div key={idx} className="text-xs text-amber-900 dark:text-amber-200">
                  {UI_STRINGS.meals[a.meal]} · <span className="font-semibold">{a.foodName}</span>:{' '}
                  <span className="font-mono-tabular font-bold">
                    {a.remaining === 0 ? 'SOLD OUT' : `${a.remaining} / ${a.maxQuantity} left`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid md:grid-cols-3 gap-6">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-56 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid lg:grid-cols-3 gap-6">
              {(data?.mealsSummary || []).map((m) => (
                <div
                  key={m.meal}
                  className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold">{UI_STRINGS.meals[m.meal]}</h2>
                    <MealWindowStatusLabel state={m.windowState} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center border-y border-slate-100 dark:border-slate-800 py-3">
                    <div>
                      <div className="text-[11px] text-slate-500">Total</div>
                      <div className="font-mono-tabular text-lg font-bold">{m.totalOrders}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Ready</div>
                      <div className="font-mono-tabular text-lg font-bold text-[#166534] dark:text-[#4ADE80]">
                        {m.byStatus.READY}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Collected</div>
                      <div className="font-mono-tabular text-lg font-bold">{m.byStatus.COLLECTED}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-500">Pickup Slot Load</div>
                    {m.slots.length === 0 ? (
                      <div className="text-xs text-slate-400">No slots configured</div>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {m.slots.map((s) => {
                          const pct = Math.min(100, Math.round((s.booked / s.capacity) * 100));
                          return (
                            <div key={s.slotStart} className="text-xs space-y-0.5">
                              <div className="flex justify-between font-mono-tabular">
                                <span>
                                  {s.slotStart}–{s.slotEnd}
                                </span>
                                <span>
                                  {s.booked}/{s.capacity}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-[#166534] dark:bg-[#22C55E]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminLayout>
    </AdminGuard>
  );
}
