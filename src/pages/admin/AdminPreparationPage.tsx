import React, { useEffect, useState } from 'react';
import { Camera, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import { getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { formatUnitQuantity, sumMeasurementsByUnit } from '../../shared/pricingAndUnits.ts';
import type { DiningMethod, Food, FoodCategory, FoodUnit, MealType, PreparationRow } from '../../shared/types.ts';

interface PrepRowWithDiff extends PreparationRow {
  snapshotCommittedPortions: number | null;
  deltaPortions: number;
  deltaMeasuredTotal: number;
}

interface PrepReportResponse {
  date: string;
  meal: MealType;
  rows: PrepRowWithDiff[];
  provisionalOrderCount: number;
  committedOrderCount: number;
  cancelledOrderCount: number;
  takeawayBoxesByFood: Array<{
    foodId: string;
    foodName: string;
    unit: FoodUnit;
    takeawayContainers: number;
  }>;
  snapshotCapturedAt: string | null;
}

export default function AdminPreparationPage() {
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [categoryId, setCategoryId] = useState('ALL');
  const [foodId, setFoodId] = useState('ALL');
  const [diningMethod, setDiningMethod] = useState<'ALL' | DiningMethod>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [foods, setFoods] = useState<Food[]>([]);
  const [report, setReport] = useState<PrepReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: FoodCategory[] }>('/api/admin/categories'),
      apiFetch<{ foods: Food[] }>('/api/admin/foods'),
    ])
      .then(([c, f]) => {
        setCategories(c.categories);
        setFoods(f.foods);
      })
      .catch(() => {});
  }, []);

  const loadReport = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        date,
        meal,
        categoryId,
        foodId,
        diningMethod,
        statusFilter,
      });
      const res = await apiFetch<PrepReportResponse>(`/api/admin/preparation?${qs.toString()}`);
      setReport(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load preparation sheet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, [date, meal, categoryId, foodId, diningMethod, statusFilter]);

  const handleCaptureSnapshot = async () => {
    setCapturing(true);
    try {
      await apiFetch('/api/admin/preparation/snapshot', {
        method: 'POST',
        body: JSON.stringify({ date, meal }),
      });
      toast.success('Cutoff preparation snapshot locked');
      await loadReport();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Snapshot failed');
    } finally {
      setCapturing(false);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const headers = [
      'Food',
      'Variant',
      'Unit',
      'AmountPerPortion',
      'ProvisionalPortions',
      'CommittedPortions',
      'DineInPortions',
      'TakeawayPortions',
      'CommittedMeasuredTotal',
      'SnapshotCommittedPortions',
      'DeltaPortions',
    ];
    const lines = report.rows.map((r) =>
      [
        `"${r.foodName.replace(/"/g, '""')}"`,
        `"${r.variantName.replace(/"/g, '""')}"`,
        r.unit,
        r.amountPerPortion,
        r.provisionalPortions,
        r.committedPortions,
        r.dineInPortions,
        r.takeawayPortions,
        r.committedMeasuredTotal,
        r.snapshotCommittedPortions ?? '',
        r.deltaPortions,
      ].join(',')
    );
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `preparation_${date}_${meal}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const unitTotals = report
    ? sumMeasurementsByUnit(
        report.rows.map((r) => ({ unit: r.unit, measuredTotal: r.committedMeasuredTotal }))
      )
    : null;

  return (
    <AdminLayout title="Kitchen Preparation Planning">
      <div className="space-y-6">
        {/* Filters & Actions */}
        <div className="no-print rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Meal</label>
              <select
                value={meal}
                onChange={(e) => setMeal(e.target.value as MealType)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="BREAKFAST">BREAKFAST</option>
                <option value="LUNCH">LUNCH</option>
                <option value="DINNER">DINNER</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Food</label>
              <select
                value={foodId}
                onChange={(e) => setFoodId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="ALL">All Foods</option>
                {foods.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Dining Method</label>
              <select
                value={diningMethod}
                onChange={(e) => setDiningMethod(e.target.value as 'ALL' | DiningMethod)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="ALL">Dine-in & Takeaway</option>
                <option value="DINE_IN">Dine-in Only</option>
                <option value="TAKEAWAY">Takeaway Only</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Order Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="ALL">All Active Demand</option>
                <option value="PLACED">Placed (Provisional)</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="PREPARING">Preparing</option>
                <option value="READY">Ready</option>
                <option value="COLLECTED">Collected</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-500">
              {report?.snapshotCapturedAt
                ? `Cutoff snapshot locked at ${new Date(report.snapshotCapturedAt).toLocaleString('en-LK')}`
                : 'No cutoff snapshot locked yet for this meal.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!report?.snapshotCapturedAt && (
                <button
                  type="button"
                  disabled={capturing}
                  onClick={() => void handleCaptureSnapshot()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Camera className="w-4 h-4" />
                  {capturing ? 'Capturing...' : 'Capture Cutoff Snapshot'}
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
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
                Print A4 Kitchen Sheet
              </button>
            </div>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="print-sheet space-y-6">
          <div className="hidden print:block border-b pb-3">
            <h1 className="text-xl font-bold">FoT Smart Canteen — Kitchen Preparation Sheet</h1>
            <p className="text-xs">
              Date: {date} · Meal: {meal} · Generated: {new Date().toLocaleString('en-LK')}
            </p>
          </div>

          {/* Summary KPIs */}
          {report && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Committed Cook Orders</div>
                <div className="text-2xl font-bold font-mono-tabular mt-1 text-[#166534] dark:text-[#4ADE80]">
                  {report.committedOrderCount}
                </div>
                <div className="text-[11px] text-slate-400">Confirmed / Preparing / Ready / Collected</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Provisional Orders</div>
                <div className="text-2xl font-bold font-mono-tabular mt-1 text-amber-600">
                  {report.provisionalOrderCount}
                </div>
                <div className="text-[11px] text-slate-400">Awaiting acceptance (PLACED)</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Cancelled (Excluded)</div>
                <div className="text-2xl font-bold font-mono-tabular mt-1 text-slate-500">
                  {report.cancelledOrderCount}
                </div>
                <div className="text-[11px] text-slate-400">Never counted in prep totals</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Committed Totals by Unit</div>
                <div className="mt-1 space-y-0.5 text-xs font-mono-tabular font-semibold">
                  {unitTotals && unitTotals.weightGrams > 0 && (
                    <div>Weight: {formatUnitQuantity('g', unitTotals.weightGrams)}</div>
                  )}
                  {unitTotals && unitTotals.volumeMl > 0 && (
                    <div>Volume: {formatUnitQuantity('ml', unitTotals.volumeMl)}</div>
                  )}
                  {unitTotals && unitTotals.pieces > 0 && (
                    <div>Pieces: {formatUnitQuantity('piece', unitTotals.pieces)}</div>
                  )}
                  {unitTotals && unitTotals.servings > 0 && (
                    <div>Servings: {formatUnitQuantity('serving', unitTotals.servings)}</div>
                  )}
                  {unitTotals &&
                    unitTotals.weightGrams === 0 &&
                    unitTotals.volumeMl === 0 &&
                    unitTotals.pieces === 0 &&
                    unitTotals.servings === 0 && <div className="text-slate-400">0</div>}
                </div>
              </div>
            </div>
          )}

          {/* Prep Table */}
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Food & Portion</th>
                    <th className="px-4 py-3 font-semibold text-right">Provisional</th>
                    <th className="px-4 py-3 font-semibold text-right">Committed</th>
                    <th className="px-4 py-3 font-semibold text-right">Dine-in</th>
                    <th className="px-4 py-3 font-semibold text-right">Takeaway</th>
                    <th className="px-4 py-3 font-semibold text-right">Cook Quantity</th>
                    <th className="px-4 py-3 font-semibold text-right">Cutoff Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Calculating preparation demand...
                      </td>
                    </tr>
                  ) : !report || report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No demand recorded for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((r) => (
                      <tr key={`${r.foodId}_${r.variantId}_${r.unit}`}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-sm">{r.foodName}</div>
                          <div className="text-slate-500">
                            {r.variantName} ({r.amountPerPortion} {r.unit})
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-amber-600">
                          {r.provisionalPortions}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold text-sm">
                          {r.committedPortions}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular">{r.dineInPortions}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular">{r.takeawayPortions}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#166534] dark:text-[#4ADE80]">
                          {formatUnitQuantity(r.unit, r.committedMeasuredTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular">
                          {r.snapshotCommittedPortions === null ? (
                            <span className="text-slate-400">—</span>
                          ) : r.deltaPortions === 0 ? (
                            <span className="text-slate-400">0</span>
                          ) : (
                            <span className={r.deltaPortions > 0 ? 'text-green-600' : 'text-red-600'}>
                              {r.deltaPortions > 0 ? `+${r.deltaPortions}` : r.deltaPortions}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Takeaway Container Estimates */}
          {report && report.takeawayBoxesByFood.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-bold text-sm">Takeaway Packaging Estimates (Committed Orders)</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {report.takeawayBoxesByFood.map((tk) => (
                  <div
                    key={`${tk.foodId}_${tk.unit}`}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800"
                  >
                    <span className="font-medium truncate pr-2">{tk.foodName}</span>
                    <span className="font-mono-tabular font-bold shrink-0">
                      {tk.takeawayContainers} containers
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
