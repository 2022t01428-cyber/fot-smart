import React, { useEffect, useState } from 'react';
import { Archive, Plus, Edit3, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { apiFetch } from '../../lib/api.ts';
import { uploadImageWithFallback } from '../../lib/firebase.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import type { DietaryType, Food, FoodCategory, FoodUnit, FoodVariant } from '../../shared/types.ts';

const PRESET_IMAGES = [
  { label: 'Chicken Rice', url: '/src/assets/images/food_chicken_rice_1796910932145.jpg' },
  { label: 'String Hoppers', url: '/src/assets/images/food_string_hoppers_1796910932266.jpg' },
  { label: 'Kottu Roti', url: '/src/assets/images/food_kottu_roti_1796910933146.jpg' },
  { label: 'Egg Hoppers', url: '/src/assets/images/food_egg_hoppers_1796910934426.jpg' },
  { label: 'Milk Tea', url: '/src/assets/images/food_milk_tea_1796910932062.jpg' },
];

interface VariantFormRow {
  variantId: string;
  name: string;
  unit: FoodUnit;
  amount: string;
  priceLkr: string;
  isActive: boolean;
}

export default function AdminFoodsPage() {
  const [foods, setFoods] = useState<Food[]>([]);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [imageURL, setImageURL] = useState('');
  const [ingredientsText, setIngredientsText] = useState('');
  const [allergensText, setAllergensText] = useState('');
  const [dietaryType, setDietaryType] = useState<DietaryType>('NON_VEG');
  const [isAvailable, setIsAvailable] = useState(true);
  const [variants, setVariants] = useState<VariantFormRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [foodsRes, catsRes] = await Promise.all([
        apiFetch<{ foods: Food[] }>('/api/admin/foods'),
        apiFetch<{ categories: FoodCategory[] }>('/api/admin/categories'),
      ]);
      setFoods(foodsRes.foods);
      setCategories(catsRes.categories);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load foods');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openNewModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setCategoryId(categories[0]?.id || 'cat_rice');
    setImageURL(PRESET_IMAGES[0].url);
    setIngredientsText('');
    setAllergensText('');
    setDietaryType('NON_VEG');
    setIsAvailable(true);
    setVariants([
      {
        variantId: `v_${Date.now()}`,
        name: 'Regular Portion',
        unit: 'g',
        amount: '350',
        priceLkr: '320',
        isActive: true,
      },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (food: Food) => {
    setEditingId(food.id);
    setName(food.name);
    setDescription(food.description);
    setCategoryId(food.categoryId);
    setImageURL(food.imageURL);
    setIngredientsText(food.ingredients.join(', '));
    setAllergensText(food.allergens.join(', '));
    setDietaryType(food.dietaryType);
    setIsAvailable(food.isAvailable);
    setVariants(
      food.variants.map((v) => ({
        variantId: v.variantId,
        name: v.name,
        unit: v.unit,
        amount: String(v.amount),
        priceLkr: String(v.priceMinor / 100),
        isActive: v.isActive,
      }))
    );
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadImageWithFallback(file, `foods/${Date.now()}_${file.name}`);
      setImageURL(res.url);
      toast.success(res.usedFallback ? 'Compressed fallback image applied' : 'Image uploaded to Storage');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveFood = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedVariants: FoodVariant[] = variants
      .filter((v) => v.name.trim())
      .map((v) => ({
        variantId: v.variantId,
        name: v.name.trim(),
        unit: v.unit,
        amount: Math.max(0.1, Number(v.amount) || 1),
        priceMinor: Math.max(0, Math.round((Number(v.priceLkr) || 0) * 100)),
        isActive: v.isActive,
      }));

    if (parsedVariants.length === 0) {
      toast.error('Add at least one valid portion variant.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      categoryId,
      imageURL: imageURL.trim(),
      ingredients: ingredientsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      allergens: allergensText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      dietaryType,
      variants: parsedVariants,
      isAvailable,
    };

    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/admin/foods/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Food updated and audited.');
      } else {
        await apiFetch('/api/admin/foods', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Food item created.');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save food');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (food: Food) => {
    try {
      await apiFetch(`/api/admin/foods/${food.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ isArchived: !food.isArchived }),
      });
      toast.success(food.isArchived ? 'Restored food item' : 'Archived food item');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to archive food');
    }
  };

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const visibleFoods = foods.filter((f) => (showArchived ? true : !f.isArchived));

  return (
    <AdminLayout title="Foods & Portion Variants">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="w-4 h-4 accent-[#166534]"
            />
            Show archived items
          </label>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#166534] hover:bg-green-800 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Food Item
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading foods...</div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleFoods.map((food) => (
              <div
                key={food.id}
                className={`rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col ${
                  food.isArchived ? 'opacity-65' : ''
                }`}
              >
                <FoodImage src={food.imageURL} alt={food.name} className="w-full h-40" />
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base">{food.name}</h3>
                      {food.isArchived && (
                        <span className="text-[11px] font-semibold text-amber-600">Archived</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {categoryMap.get(food.categoryId) || food.categoryId} · {food.dietaryType} ·{' '}
                      {food.averageRating.toFixed(1)}★ ({food.reviewCount})
                    </p>
                    <div className="mt-3 space-y-1">
                      {food.variants.map((v) => (
                        <div key={v.variantId} className="flex items-center justify-between text-xs">
                          <span className={v.isActive ? '' : 'line-through text-slate-400'}>
                            {v.name} ({v.amount} {v.unit})
                          </span>
                          <span className="font-mono-tabular font-semibold">{formatLkr(v.priceMinor)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(food)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(food)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      {food.isArchived ? 'Restore' : 'Archive'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Food Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveFood}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold">{editingId ? 'Edit Food Item' : 'New Food Item'}</h3>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Food Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Dietary Type</label>
                <select
                  value={dietaryType}
                  onChange={(e) => setDietaryType(e.target.value as DietaryType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] text-sm"
                >
                  <option value="NON_VEG">NON_VEG</option>
                  <option value="VEG">VEG</option>
                  <option value="VEGAN">VEGAN</option>
                  <option value="HALAL">HALAL</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                    className="w-4 h-4 accent-[#166534]"
                  />
                  Catalog Item Active
                </label>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Ingredients (comma separated)</label>
                <input
                  type="text"
                  value={ingredientsText}
                  onChange={(e) => setIngredientsText(e.target.value)}
                  placeholder="Basmati rice, Chicken curry, Dhal"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Allergens (comma separated)</label>
                <input
                  type="text"
                  value={allergensText}
                  onChange={(e) => setAllergensText(e.target.value)}
                  placeholder="Egg, Soy, Gluten"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Image URL or Upload</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={imageURL}
                  onChange={(e) => setImageURL(e.target.value)}
                  placeholder="/src/assets/images/..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Uploading...' : 'Upload'}
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {PRESET_IMAGES.map((p) => (
                  <button
                    key={p.url}
                    type="button"
                    onClick={() => setImageURL(p.url)}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Portion Variants & Measured Units
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setVariants((prev) => [
                      ...prev,
                      {
                        variantId: `v_${Date.now()}_${prev.length}`,
                        name: '',
                        unit: 'g',
                        amount: '250',
                        priceLkr: '250',
                        isActive: true,
                      },
                    ])
                  }
                  className="text-xs font-semibold text-[#166534] dark:text-[#4ADE80]"
                >
                  + Add Variant
                </button>
              </div>

              {variants.map((v, idx) => (
                <div key={v.variantId} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Portion name"
                    value={v.name}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                      )
                    }
                    className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    placeholder="Amt"
                    value={v.amount}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row))
                      )
                    }
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs font-mono-tabular"
                  />
                  <select
                    value={v.unit}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unit: e.target.value as FoodUnit } : row
                        )
                      )
                    }
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24] text-xs"
                  >
                    <option value="g">g</option>
                    <option value="ml">ml</option>
                    <option value="piece">piece</option>
                    <option value="serving">serving</option>
                  </select>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    placeholder="LKR"
                    value={v.priceLkr}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, priceLkr: e.target.value } : row))
                      )
                    }
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs font-mono-tabular"
                  />
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <input
                      type="checkbox"
                      checked={v.isActive}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, isActive: e.target.checked } : row))
                        )
                      }
                      title="Variant Active"
                      className="w-4 h-4 accent-[#166534]"
                    />
                    {variants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Food'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  );
}
