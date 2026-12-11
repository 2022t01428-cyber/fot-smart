import React, { useEffect, useState } from 'react';
import { CalendarPlus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import { getColomboToday } from '../../shared/timeAndSlots.ts';
import type { MealType, Schedule } from '../../shared/types.ts';

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

export default function AdminSchedulesPage() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);

  const [overrideDate, setOverrideDate] = useState(getColomboToday());
  const [overrideMeal, setOverrideMeal] = useState<MealType>('LUNCH');
  const [overrideEnabled, setOverrideEnabled] = useState(true);
  const [overrideOpens, setOverrideOpens] = useState('08:00');
  const [overrideCloses, setOverrideCloses] = useState('10:45');
  const [overrideStart, setOverrideStart] = useState('11:30');
  const [overrideEnd, setOverrideEnd] = useState('14:00');
  const [overrideCancel, setOverrideCancel] = useState('10:45');
  const [overrideSlotMin, setOverrideSlotMin] = useState('15');
  const [overrideSlotCap, setOverrideSlotCap] = useState('45');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ schedules: Schedule[] }>('/api/admin/schedules');
      setSchedules(res.schedules);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load schedules');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateLocal = (id: string, patch: Partial<Schedule>) => {
    setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const saveSchedule = async (s: Schedule) => {
    try {
      await apiFetch('/api/admin/schedules', {
        method: 'POST',
        body: JSON.stringify(s),
      });
      toast.success(`Saved ${s.meal} schedule`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save schedule');
    }
  };

  const createOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/schedules', {
        method: 'POST',
        body: JSON.stringify({
          meal: overrideMeal,
          type: 'OVERRIDE',
          date: overrideDate,
          weekdays: [],
          opensAt: overrideOpens,
          opensPreviousDay: false,
          closesAt: overrideCloses,
          closesPreviousDay: false,
          collectionStart: overrideStart,
          collectionEnd: overrideEnd,
          cancelDeadline: overrideCancel,
          cancelPreviousDay: false,
          slotMinutes: Number(overrideSlotMin) || 15,
          slotCapacity: Number(overrideSlotCap) || 45,
          isEnabled: overrideEnabled,
        }),
      });
      toast.success(`Saved date override for ${overrideDate} (${overrideMeal})`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save override');
    }
  };

  const deleteOverride = async (id: string) => {
    try {
      await apiFetch(`/api/admin/schedules/${id}`, { method: 'DELETE' });
      toast.success('Override removed');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete override');
    }
  };

  const defaults = schedules.filter((s) => s.type === 'DEFAULT');
  const overrides = schedules.filter((s) => s.type === 'OVERRIDE');

  return (
    <AdminLayout title="Meal Schedules & Cutoff Overrides">
      <div className="space-y-8">
        <div className="space-y-4">
          <h2 className="text-base font-bold">Recurring Default Schedules (Asia/Colombo)</h2>
          {loading ? (
            <div className="text-sm text-slate-500">Loading schedules...</div>
          ) : (
            <div className="grid lg:grid-cols-3 gap-4">
              {defaults.map((sched) => (
                <div
                  key={sched.id}
                  className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-base">{sched.meal}</h3>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sched.isEnabled}
                        onChange={(e) => updateLocal(sched.id, { isEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#166534]"
                      />
                      Enabled
                    </label>
                  </div>

                  <div>
                    <span className="block text-[11px] font-semibold text-slate-500 mb-1.5">Active Weekdays</span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((w) => {
                        const checked = sched.weekdays.includes(w.day);
                        return (
                          <button
                            key={w.day}
                            type="button"
                            onClick={() => {
                              const next = checked
                                ? sched.weekdays.filter((d) => d !== w.day)
                                : [...sched.weekdays, w.day];
                              updateLocal(sched.id, { weekdays: next });
                            }}
                            className={`px-2 py-1 rounded-lg text-xs font-medium border ${
                              checked
                                ? 'bg-[#166534] text-white border-[#166534]'
                                : 'border-slate-300 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            {w.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">Opens At</label>
                      <input
                        type="time"
                        value={sched.opensAt}
                        onChange={(e) => updateLocal(sched.id, { opensAt: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                      />
                      <label className="inline-flex items-center gap-1 mt-1 text-[11px] text-slate-500">
                        <input
                          type="checkbox"
                          checked={Boolean(sched.opensPreviousDay)}
                          onChange={(e) => updateLocal(sched.id, { opensPreviousDay: e.target.checked })}
                        />
                        Previous day
                      </label>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Pre-Order Closes</label>
                      <input
                        type="time"
                        value={sched.closesAt}
                        onChange={(e) => updateLocal(sched.id, { closesAt: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                      />
                      <label className="inline-flex items-center gap-1 mt-1 text-[11px] text-slate-500">
                        <input
                          type="checkbox"
                          checked={Boolean(sched.closesPreviousDay)}
                          onChange={(e) => updateLocal(sched.id, { closesPreviousDay: e.target.checked })}
                        />
                        Previous day
                      </label>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Collection Start</label>
                      <input
                        type="time"
                        value={sched.collectionStart}
                        onChange={(e) => updateLocal(sched.id, { collectionStart: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Collection End</label>
                      <input
                        type="time"
                        value={sched.collectionEnd}
                        onChange={(e) => updateLocal(sched.id, { collectionEnd: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Cancel Deadline</label>
                      <input
                        type="time"
                        value={sched.cancelDeadline}
                        onChange={(e) => updateLocal(sched.id, { cancelDeadline: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                      />
                      <label className="inline-flex items-center gap-1 mt-1 text-[11px] text-slate-500">
                        <input
                          type="checkbox"
                          checked={Boolean(sched.cancelPreviousDay)}
                          onChange={(e) => updateLocal(sched.id, { cancelPreviousDay: e.target.checked })}
                        />
                        Previous day
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-500 mb-1">Slot (m)</label>
                        <input
                          type="number"
                          min={5}
                          max={120}
                          value={sched.slotMinutes}
                          onChange={(e) =>
                            updateLocal(sched.id, { slotMinutes: Number(e.target.value) || 15 })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-500 mb-1">Cap</label>
                        <input
                          type="number"
                          min={1}
                          value={sched.slotCapacity}
                          onChange={(e) =>
                            updateLocal(sched.id, { slotCapacity: Number(e.target.value) || 40 })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void saveSchedule(sched)}
                    className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-[#166534] text-white text-xs font-semibold hover:bg-green-800"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save {sched.meal}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Date Overrides */}
        <div className="grid lg:grid-cols-2 gap-6">
          <form
            onSubmit={createOverride}
            className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="font-bold text-base">Add Holiday / Exam Day Override</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Target Date</label>
                <input
                  type="date"
                  required
                  value={overrideDate}
                  onChange={(e) => setOverrideDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Meal</label>
                <select
                  value={overrideMeal}
                  onChange={(e) => setOverrideMeal(e.target.value as MealType)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
                >
                  <option value="BREAKFAST">BREAKFAST</option>
                  <option value="LUNCH">LUNCH</option>
                  <option value="DINNER">DINNER</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Opens</label>
                <input
                  type="time"
                  value={overrideOpens}
                  onChange={(e) => setOverrideOpens(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Closes</label>
                <input
                  type="time"
                  value={overrideCloses}
                  onChange={(e) => setOverrideCloses(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Collection Start</label>
                <input
                  type="time"
                  value={overrideStart}
                  onChange={(e) => setOverrideStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Collection End</label>
                <input
                  type="time"
                  value={overrideEnd}
                  onChange={(e) => setOverrideEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Cancel Deadline</label>
                <input
                  type="time"
                  value={overrideCancel}
                  onChange={(e) => setOverrideCancel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Slot (m)</label>
                  <input
                    type="number"
                    value={overrideSlotMin}
                    onChange={(e) => setOverrideSlotMin(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Cap</label>
                  <input
                    type="number"
                    value={overrideSlotCap}
                    onChange={(e) => setOverrideSlotCap(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={overrideEnabled}
                onChange={(e) => setOverrideEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#166534]"
              />
              Service Open (uncheck to close canteen for this date/meal)
            </label>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl bg-[#166534] text-white text-xs font-semibold"
            >
              <CalendarPlus className="w-4 h-4" />
              Save Override
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-bold text-base">Active Date Overrides</h3>
            {overrides.length === 0 ? (
              <p className="text-xs text-slate-500">No date-specific schedule overrides configured.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {overrides.map((ov) => (
                  <div key={ov.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold font-mono-tabular">
                        {ov.date} · {ov.meal}
                      </div>
                      <div className="text-slate-500">
                        {ov.isEnabled
                          ? `Open ${ov.opensAt}–${ov.closesAt} · Pickup ${ov.collectionStart}–${ov.collectionEnd}`
                          : 'CLOSED (Holiday / Special Override)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteOverride(ov.id)}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
