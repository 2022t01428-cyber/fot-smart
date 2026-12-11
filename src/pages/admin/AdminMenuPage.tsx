import React, { useEffect, useState } from 'react';
import { Copy, Save, CheckCircle2, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { apiFetch } from '../../lib/api.ts';
import { addDaysToColomboDate, getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import type { Food, FoodCategory, MealType, Menu, MenuItem } from '../../shared/types.ts';

interface DraftMenuEntry {
  selected: boolean;
  enabledVariantIds: string[];
  priceOverrides: Record<string, number>;
  maxQuantity: string;
  isAvailable: boolean;
  reservedQuantity: number;
}

export default function AdminMenuPage() {
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [foods, setFoods] = useState<Food[]>([]);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [menuMeta, setMenuMeta] = useState<Menu | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [draft, setDraft] = useState<Record<string, DraftMenuEntry>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copyMode, setCopyMode] = useState<'SINGLE' | 'WEEK'>('SINGLE');
  const [copyTargetDate, setCopyTargetDate] = useState(addDaysToColomboDate(getColomboToday(), 1));
  const [copying, setCopying] = useState(false);

  const loadData = async (d: string, m: MealType) => {
    setLoading(true);
    try {
      const [foodsRes, catsRes, menuRes] = await Promise.all([
        apiFetch<{ foods: Food[] }>('/api/admin/foods'),
        apiFetch<{ categories: FoodCategory[] }>('/api/admin/categories'),
        apiFetch<{ menu: Menu | null; items: MenuItem[] }>(`/api/admin/menus?date=${d}&meal=${m}`),
      ]);

      const activeFoods = foodsRes.foods.filter((f) => !f.isArchived);
      setFoods(activeFoods);
      setCategories(catsRes.categories);
      setMenuMeta(menuRes.menu);
      setIsPublished(Boolean(menuRes.menu?.isPublished));

      const itemMap = new Map(menuRes.items.map((it) => [it.foodId, it]));
      const nextDraft: Record<string, DraftMenuEntry> = {};

      for (const food of activeFoods) {
        const existing = itemMap.get(food.id);
        const activeVariantIds = food.variants.filter((v) => v.isActive).map((v) => v.variantId);
        nextDraft[food.id] = existing
          ? {
              selected: true,
              enabledVariantIds: existing.enabledVariantIds,
              priceOverrides: existing.priceOverrides || {},
              maxQuantity: existing.maxQuantity !== null ? String(existing.maxQuantity) : '',
              isAvailable: existing.isAvailable,
              reservedQuantity: existing.reservedQuantity || 0,
            }
          : {
              selected: false,
              enabledVariantIds: activeVariantIds.length > 0 ? activeVariantIds : food.variants.map((v) => v.variantId),
              priceOverrides: {},
              maxQuantity: '',
              isAvailable: true,
              reservedQuantity: 0,
            };
      }
      setDraft(nextDraft);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load menu builder');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(date, meal);
  }, [date, meal]);

  const updateEntry = (foodId: string, patch: Partial<DraftMenuEntry>) => {
    setDraft((prev) => ({
      ...prev,
      [foodId]: { ...prev[foodId], ...patch },
    }));
  };

  const toggleVariant = (foodId: string, variantId: string) => {
    const entry = draft[foodId];
    if (!entry) return;
    const exists = entry.enabledVariantIds.includes(variantId);
    const next = exists
      ? entry.enabledVariantIds.filter((v) => v !== variantId)
      : [...entry.enabledVariantIds, variantId];
    if (next.length === 0) {
      toast.error('At least one portion variant must remain checked for an enabled item.');
      return;
    }
    updateEntry(foodId, { enabledVariantIds: next });
  };

  const handleSave = async (publishTarget: boolean) => {
    const selectedItems = Object.entries(draft)
      .filter(([, entry]) => entry.selected)
      .map(([foodId, entry]) => {
        const capNum = entry.maxQuantity.trim() ? Number.parseInt(entry.maxQuantity, 10) : null;
        return {
          foodId,
          enabledVariantIds: entry.enabledVariantIds,
          priceOverrides: entry.priceOverrides,
          maxQuantity: capNum && Number.isFinite(capNum) && capNum > 0 ? capNum : null,
          isAvailable: entry.isAvailable,
        };
      });

    if (publishTarget && selectedItems.length === 0) {
      toast.error('Select at least one food item before publishing a menu.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/admin/menus', {
        method: 'PUT',
        body: JSON.stringify({
          date,
          meal,
          isPublished: publishTarget,
          items: selectedItems,
        }),
      });
      setIsPublished(publishTarget);
      toast.success(publishTarget ? `Published ${date} ${meal} menu` : `Saved ${date} ${meal} draft`);
      await loadData(date, meal);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save menu');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!copyTargetDate) return;
    setCopying(true);
    try {
      const res = await apiFetch<{ copiedCount: number }>('/api/admin/menus/copy', {
        method: 'POST',
        body: JSON.stringify({
          sourceDate: date,
          targetDate: copyTargetDate,
          meal,
          mode: copyMode,
        }),
      });
      toast.success(`Copied ${res.copiedCount} menu(s) as unpublished drafts.`);
      setCopyModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to copy menu');
    } finally {
      setCopying(false);
    }
  };

  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const selectedCount = Object.values(draft).filter((d) => d.selected).length;

  return (
    <AdminLayout title="Daily Menu Builder">
      <div className="space-y-6">
        {/* Controls Toolbar */}
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Menu Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Meal Window
              </label>
              <div className="flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-[#0B1117]">
                {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMeal(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      meal === m
                        ? 'bg-[#166534] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 flex items-center gap-2 text-xs">
              {isPublished ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-green-700 dark:text-green-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Published ({selectedCount} items)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <EyeOff className="w-4 h-4" />
                  Draft / Not Visible ({selectedCount} items)
                </span>
              )}
              {menuMeta?.updatedAt && (
                <span className="text-slate-400 hidden sm:inline">
                  · Updated {new Date(menuMeta.updatedAt).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCopyTargetDate(addDaysToColomboDate(date, 1));
                setCopyModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="w-4 h-4" />
              Copy Day / Week
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#166534] hover:bg-green-800 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isPublished ? 'Update Published Menu' : 'Publish Menu'}
            </button>
          </div>
        </div>

        {/* Food Catalog Checklist */}
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading menu configuration...</div>
        ) : foods.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            No active foods in catalog. Add foods first in Foods & Portions.
          </div>
        ) : (
          <div className="space-y-3">
            {foods.map((food) => {
              const entry = draft[food.id];
              if (!entry) return null;
              return (
                <div
                  key={food.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    entry.selected
                      ? 'bg-white dark:bg-[#131B24] border-[#166534]/50 dark:border-[#22C55E]/40'
                      : 'bg-white/60 dark:bg-[#131B24]/50 border-slate-200 dark:border-slate-800 opacity-80'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={entry.selected}
                        onChange={(e) => updateEntry(food.id, { selected: e.target.checked })}
                        className="mt-1.5 w-5 h-5 accent-[#166534] rounded cursor-pointer shrink-0"
                      />
                      <FoodImage src={food.imageURL} alt={food.name} className="w-16 h-16 rounded-xl shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-sm sm:text-base">{food.name}</h3>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · {categoryNameMap.get(food.categoryId) || food.categoryId} · {food.dietaryType}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {food.description || 'No description'}
                        </p>
                      </div>
                    </div>

                    {entry.selected && (
                      <div className="flex flex-wrap items-center gap-3 lg:justify-end">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Max Daily Cap (blank = unlimited)
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              placeholder="Unlimited"
                              value={entry.maxQuantity}
                              onChange={(e) => updateEntry(food.id, { maxQuantity: e.target.value })}
                              className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs font-mono-tabular"
                            />
                            {entry.reservedQuantity > 0 && (
                              <span className="text-xs text-slate-500 font-mono-tabular">
                                {entry.reservedQuantity} booked
                              </span>
                            )}
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-2 pt-4 text-xs font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={entry.isAvailable}
                            onChange={(e) => updateEntry(food.id, { isAvailable: e.target.checked })}
                            className="w-4 h-4 accent-[#166534]"
                          />
                          Available for order
                        </label>
                      </div>
                    )}
                  </div>

                  {entry.selected && (
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {food.variants.map((v) => {
                        const checked = entry.enabledVariantIds.includes(v.variantId);
                        const overrideVal = entry.priceOverrides[v.variantId];
                        return (
                          <div
                            key={v.variantId}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0B1117]/50"
                          >
                            <label className="flex items-center gap-2 text-xs cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleVariant(food.id, v.variantId)}
                                className="w-4 h-4 accent-[#166534] shrink-0"
                              />
                              <div className="truncate">
                                <div className="font-semibold truncate">{v.name}</div>
                                <div className="text-slate-500 font-mono-tabular">
                                  {v.amount} {v.unit} · Base {formatLkr(v.priceMinor)}
                                </div>
                              </div>
                            </label>

                            {checked && (
                              <div className="shrink-0 text-right">
                                <span className="block text-[10px] text-slate-400">Override (LKR)</span>
                                <input
                                  type="number"
                                  step="1"
                                  min={0}
                                  placeholder={String(Math.round(v.priceMinor / 100))}
                                  value={overrideVal !== undefined ? String(Math.round(overrideVal / 100)) : ''}
                                  onChange={(e) => {
                                    const raw = e.target.value.trim();
                                    const nextOverrides = { ...entry.priceOverrides };
                                    if (!raw) {
                                      delete nextOverrides[v.variantId];
                                    } else {
                                      const lkr = Number(raw);
                                      if (Number.isFinite(lkr) && lkr >= 0) {
                                        nextOverrides[v.variantId] = Math.round(lkr * 100);
                                      }
                                    }
                                    updateEntry(food.id, { priceOverrides: nextOverrides });
                                  }}
                                  className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] text-xs font-mono-tabular text-right"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Copy Menu Modal */}
      {copyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold">Copy Menu</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Copied menus are always saved as unpublished drafts with reserved counts reset to 0.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Copy Scope</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCopyMode('SINGLE')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                      copyMode === 'SINGLE'
                        ? 'border-[#166534] bg-[#166534]/10 text-[#166534] dark:text-[#4ADE80]'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Single Meal ({meal})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyMode('WEEK')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                      copyMode === 'WEEK'
                        ? 'border-[#166534] bg-[#166534]/10 text-[#166534] dark:text-[#4ADE80]'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Full 7-Day Week
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Source Date</label>
                <input
                  type="text"
                  readOnly
                  value={date}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] text-sm font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {copyMode === 'WEEK' ? 'Target Week Start Date' : 'Target Date'}
                </label>
                <input
                  type="date"
                  value={copyTargetDate}
                  onChange={(e) => setCopyTargetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={copying}
                onClick={() => void handleCopy()}
                className="px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
              >
                {copying ? 'Copying...' : 'Copy as Draft'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
