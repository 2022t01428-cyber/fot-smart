import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import { getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import type { Food, FoodUnit, MealType, Order, WasteRecord } from '../../shared/types.ts';

export default function AdminWastePage() {
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [foods, setFoods] = useState<Food[]>([]);
  const [records, setRecords] = useState<WasteRecord[]>([]);
  const [foodId, setFoodId] = useState('');
  const [unit, setUnit] = useState<FoodUnit>('serving');
  const [preparedQty, setPreparedQty] = useState('0');
  const [collectedQty, setCollectedQty] = useState('0');
  const [leftoverQty, setLeftoverQty] = useState('0');
  const [discardedQty, setDiscardedQty] = useState('0');
  const [reason, setReason] = useState<WasteRecord['reason']>('OVERPRODUCTION');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const [fRes, wRes, oRes] = await Promise.all([
        apiFetch<{ foods: Food[] }>('/api/admin/foods'),
        apiFetch<{ records: WasteRecord[] }>('/api/admin/waste'),
        apiFetch<{ orders: Order[] }>(`/api/admin/orders?date=${date}&meal=${meal}`),
      ]);
      setFoods(fRes.foods);
      setRecords(wRes.records);
      const selectedFoodId = foodId || fRes.foods[0]?.id || '';
      if (!foodId && selectedFoodId) {
        setFoodId(selectedFoodId);
        const f = fRes.foods.find((x) => x.id === selectedFoodId);
        if (f?.variants[0]) setUnit(f.variants[0].unit);
      }

      if (selectedFoodId) {
        let committed = 0;
        let collected = 0;
        for (const o of oRes.orders) {
          for (const it of o.items) {
            if (it.foodId === selectedFoodId) {
              if (['CONFIRMED', 'PREPARING', 'READY', 'COLLECTED', 'NO_SHOW'].includes(o.status)) {
                committed += it.quantity;
              }
              if (o.status === 'COLLECTED') {
                collected += it.quantity;
              }
            }
          }
        }
        setPreparedQty(String(committed));
        setCollectedQty(String(collected));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load waste data');
    }
  };

  useEffect(() => {
    void load();
  }, [date, meal, foodId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodId) return;
    setSaving(true);
    try {
      await apiFetch('/api/admin/waste', {
        method: 'POST',
        body: JSON.stringify({
          date,
          meal,
          foodId,
          unit,
          preparedQty: Number(preparedQty) || 0,
          collectedQty: Number(collectedQty) || 0,
          leftoverQty: Number(leftoverQty) || 0,
          discardedQty: Number(discardedQty) || 0,
          reason,
          notes,
        }),
      });
      toast.success('Waste log saved');
      setNotes('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save waste record');
    } finally {
      setSaving(false);
    }
  };

  const chartData = records.slice(0, 12).map((r) => ({
    name: `${r.foodName.slice(0, 12)} (${r.date.slice(5)})`,
    wastePercent: r.wastePercent ?? 0,
    leftoverPercent: r.leftoverPercent ?? 0,
  }));

  return (
    <AdminLayout title="End-of-Meal Food Waste Log">
      <div className="space-y-6">
        <div className="grid lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h2 className="font-bold text-base">Record Meal Leftovers & Waste</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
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
                <label className="block text-slate-500 mb-1">Food Item</label>
                <select
                  value={foodId}
                  onChange={(e) => setFoodId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
                >
                  {foods.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Measurement Unit</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as FoodUnit)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
                >
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                  <option value="piece">piece</option>
                  <option value="serving">serving</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Prepared Qty (prefilled)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={preparedQty}
                  onChange={(e) => setPreparedQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Collected Qty (prefilled)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={collectedQty}
                  onChange={(e) => setCollectedQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Leftover Qty</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={leftoverQty}
                  onChange={(e) => setLeftoverQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Discarded / Wasted Qty</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={discardedQty}
                  onChange={(e) => setDiscardedQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-slate-500 mb-1">Primary Cause</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as WasteRecord['reason'])}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
              >
                <option value="OVERPRODUCTION">OVERPRODUCTION</option>
                <option value="NO_SHOWS">NO_SHOWS</option>
                <option value="QUALITY">QUALITY</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>

            <div className="text-xs">
              <label className="block text-slate-500 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional kitchen remarks..."
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Waste Entry'}
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col">
            <h2 className="font-bold text-base mb-4">Recent Waste & Leftover %</h2>
            <div className="flex-1 min-h-[260px]">
              {chartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No waste logs recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={chartData}>
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="leftoverPercent" name="Leftover %" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="wastePercent" name="Waste %" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Date / Meal</th>
                <th className="px-4 py-3 font-semibold">Food</th>
                <th className="px-4 py-3 font-semibold text-right">Prepared</th>
                <th className="px-4 py-3 font-semibold text-right">Collected</th>
                <th className="px-4 py-3 font-semibold text-right">Leftover</th>
                <th className="px-4 py-3 font-semibold text-right">Discarded</th>
                <th className="px-4 py-3 font-semibold text-right">Waste %</th>
                <th className="px-4 py-3 font-semibold">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono-tabular">
                    {r.date} · {r.meal}
                  </td>
                  <td className="px-4 py-3 font-semibold">{r.foodName}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {r.preparedQty} {r.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {r.collectedQty} {r.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {r.leftoverQty} {r.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-red-600 font-semibold">
                    {r.discardedQty} {r.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {r.wastePercent !== null ? `${r.wastePercent}%` : '—'}
                  </td>
                  <td className="px-4 py-3">{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
