import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Star } from 'lucide-react';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { MealWindowStatusLabel } from '../../components/StatusLabel.tsx';
import { apiFetch } from '../../lib/api.ts';
import { useCart } from '../../lib/cartStore.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { addDaysToColomboDate, getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { FoodCategory, MealType, ResolvedMenuItem } from '../../shared/types.ts';
import type { MealWindowState } from '../../shared/timeAndSlots.ts';

export default function MenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = getColomboToday();
  const tomorrow = addDaysToColomboDate(today, 1);

  const date = searchParams.get('date') || today;
  const mealParam = searchParams.get('meal');
  const meal = ((mealParam || getDefaultMealForColomboNow()).toUpperCase() as MealType);

  const [items, setItems] = useState<ResolvedMenuItem[]>([]);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [windowState, setWindowState] = useState<MealWindowState>('UNAVAILABLE');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [vegOnly, setVegOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'rating'>('popular');

  const { addItem } = useCart();

  useEffect(() => {
    apiFetch<{ categories: FoodCategory[] }>('/api/public/bootstrap')
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    apiFetch<{
      items: ResolvedMenuItem[];
      window: { state: MealWindowState };
    }>(`/api/public/menu?date=${date}&meal=${meal}`)
      .then((res) => {
        setItems(res.items || []);
        setWindowState(res.window?.state || 'UNAVAILABLE');
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [date, meal]);

  const setDateMeal = (nextDate: string, nextMeal: MealType) => {
    setSearchParams({ date: nextDate, meal: nextMeal });
  };

  const filtered = useMemo(() => {
    let list = [...items];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (it) =>
          it.food.name.toLowerCase().includes(q) ||
          it.food.description.toLowerCase().includes(q)
      );
    }
    if (categoryFilter !== 'ALL') {
      list = list.filter((it) => it.food.categoryId === categoryFilter);
    }
    if (vegOnly) {
      list = list.filter(
        (it) => it.food.dietaryType === 'VEG' || it.food.dietaryType === 'VEGAN'
      );
    }
    if (sortBy === 'price_asc') {
      list.sort(
        (a, b) =>
          Math.min(...a.variants.map((v) => v.priceMinor)) -
          Math.min(...b.variants.map((v) => v.priceMinor))
      );
    } else if (sortBy === 'rating') {
      list.sort((a, b) => (b.food.averageRating || 0) - (a.food.averageRating || 0));
    } else {
      list.sort((a, b) => (b.reservedQuantity || 0) - (a.reservedQuantity || 0));
    }
    return list;
  }, [items, search, categoryFilter, vegOnly, sortBy]);

  const handleQuickAdd = (item: ResolvedMenuItem) => {
    const v = item.variants[0];
    if (!v) return;
    const status = addItem(
      {
        menuItemId: item.id,
        foodId: item.foodId,
        foodName: item.food.name,
        imageURL: item.food.imageURL,
        categoryId: item.food.categoryId,
        variantId: v.variantId,
        variantName: v.name,
        unit: v.unit,
        amount: v.amount,
        unitPriceMinor: v.priceMinor,
        quantity: 1,
      },
      date,
      meal
    );
    if (status === 'ADDED') {
      toast.success(`Added ${item.food.name} (${v.name}) to cart`);
    }
  };

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">Canteen Menu</h1>
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <MealWindowStatusLabel state={windowState} />
              <span>·</span>
              <span className="font-mono-tabular">{date}</span>
            </div>
          </div>

          {/* Date + Meal Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#131B24] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDateMeal(today, meal)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  date === today
                    ? 'bg-white dark:bg-[#1B2633] text-[#166534] dark:text-[#4ADE80]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setDateMeal(tomorrow, meal)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  date === tomorrow
                    ? 'bg-white dark:bg-[#1B2633] text-[#166534] dark:text-[#4ADE80]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Tomorrow
              </button>
            </div>

            <input
              type="date"
              value={date}
              min={today}
              onChange={(e) => e.target.value && setDateMeal(e.target.value, meal)}
              aria-label="Select menu date"
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131B24] text-xs font-mono-tabular"
            />

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#131B24] border border-slate-200 dark:border-slate-800">
              {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDateMeal(date, m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    meal === m
                      ? 'bg-white dark:bg-[#1B2633] text-[#166534] dark:text-[#4ADE80]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {UI_STRINGS.meals[m]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rice, hoppers, tea..."
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by food category"
            className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'popular' | 'price_asc' | 'rating')}
            aria-label="Sort menu items"
            className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="popular">Sort: Popularity</option>
            <option value="price_asc">Sort: Price (Low to High)</option>
            <option value="rating">Sort: Highest Rated</option>
          </select>

          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`min-h-[44px] px-4 rounded-xl border text-sm font-medium transition-colors ${
              vegOnly
                ? 'bg-[#166534] text-white border-[#166534]'
                : 'bg-white dark:bg-[#131B24] border-slate-200 dark:border-slate-800'
            }`}
          >
            Vegetarian / Vegan Only
          </button>
        </div>

        {/* Food Grid */}
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((k) => (
              <div key={k} className="h-80 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
            <p className="text-base font-semibold">No menu items match your selection</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Try switching to another meal or date, or clear your search filters.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((item) => {
              const remaining =
                item.maxQuantity !== null
                  ? Math.max(0, item.maxQuantity - (item.reservedQuantity || 0))
                  : null;
              const soldOut =
                !item.isAvailable || !item.food.isAvailable || (remaining !== null && remaining <= 0);
              const lowStock = remaining !== null && remaining > 0 && remaining <= 10;
              const minPrice = Math.min(...item.variants.map((v) => v.priceMinor));
              const canOrderWindow = windowState === 'OPEN' || windowState === 'CLOSING_SOON';

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col justify-between"
                >
                  <Link to={`/menu/${item.id}?date=${date}&meal=${meal}`} className="block">
                    <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800 relative">
                      <FoodImage
                        src={item.food.imageURL}
                        alt={item.food.name}
                        className={`w-full h-full ${soldOut ? 'opacity-50 grayscale' : ''}`}
                      />
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{item.food.dietaryType.replace('_', '-')}</span>
                        {item.food.reviewCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono-tabular">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {item.food.averageRating.toFixed(1)} ({item.food.reviewCount})
                          </span>
                        )}
                      </div>
                      <h2 className="font-semibold text-base leading-snug">{item.food.name}</h2>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.food.description}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-mono-tabular text-sm font-bold text-[#166534] dark:text-[#4ADE80]">
                          {formatLkr(minPrice)}
                        </span>
                        {soldOut ? (
                          <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                            Sold out
                          </span>
                        ) : lowStock ? (
                          <span className="text-xs font-semibold text-[#F97316] font-mono-tabular">
                            Only {remaining} left
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </Link>

                  <div className="px-4 pb-4 flex items-center gap-2">
                    <Link
                      to={`/menu/${item.id}?date=${date}&meal=${meal}`}
                      className="flex-1 min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Portions
                    </Link>
                    <button
                      type="button"
                      disabled={soldOut || !canOrderWindow}
                      onClick={() => handleQuickAdd(item)}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#166534] text-white text-xs font-semibold hover:bg-green-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {soldOut ? 'Sold out' : canOrderWindow ? 'Quick Add' : 'Closed'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </StudentLayout>
  );
}
