import React, { useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import type { FoodCategory } from '../../shared/types.ts';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('10');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ categories: FoodCategory[] }>('/api/admin/categories');
      setCategories(res.categories);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          sortOrder: Number.parseInt(sortOrder, 10) || 10,
          isActive: true,
        }),
      });
      setName('');
      toast.success('Category added');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add category');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (cat: FoodCategory) => {
    try {
      await apiFetch(`/api/admin/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: cat.name,
          sortOrder: Number(cat.sortOrder) || 0,
          isActive: cat.isActive,
        }),
      });
      toast.success(`Updated ${cat.name}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <AdminLayout title="Food Categories">
      <div className="max-w-3xl space-y-6">
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold mb-1">New Category Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rice & Curry, Short Eats, Beverages"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs font-semibold mb-1">Sort Order</label>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono-tabular"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        </form>

        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading categories...</div>
          ) : categories.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No categories found.</div>
          ) : (
            categories.map((cat) => (
              <div key={cat.id} className="p-4 flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={cat.name}
                  onChange={(e) =>
                    setCategories((prev) =>
                      prev.map((c) => (c.id === cat.id ? { ...c, name: e.target.value } : c))
                    )
                  }
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-medium"
                />
                <input
                  type="number"
                  value={cat.sortOrder}
                  onChange={(e) =>
                    setCategories((prev) =>
                      prev.map((c) =>
                        c.id === cat.id ? { ...c, sortOrder: Number(e.target.value) || 0 } : c
                      )
                    )
                  }
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono-tabular"
                />
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cat.isActive}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, isActive: e.target.checked } : c))
                      )
                    }
                    className="w-4 h-4 accent-[#166534]"
                  />
                  Active
                </label>
                <button
                  type="button"
                  onClick={() => void handleUpdate(cat)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
