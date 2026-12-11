import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, Star } from 'lucide-react';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { apiFetch } from '../../lib/api.ts';
import { useCart } from '../../lib/cartStore.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { getColomboToday } from '../../shared/timeAndSlots.ts';
import type { MealType, ResolvedMenuItem, Review } from '../../shared/types.ts';
import type { MealWindowState } from '../../shared/timeAndSlots.ts';

export default function FoodDetailPage() {
  const { menuItemId } = useParams();
  const [searchParams] = useSearchParams();
  const date = searchParams.get('date') || getColomboToday();
  const meal = ((searchParams.get('meal') || 'LUNCH').toUpperCase() as MealType);

  const [item, setItem] = useState<ResolvedMenuItem | null>(null);
  const [windowState, setWindowState] = useState<MealWindowState>('UNAVAILABLE');
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [maxQtyPerItem, setMaxQtyPerItem] = useState(5);
  const [loading, setLoading] = useState(true);

  const { addItem } = useCart();

  useEffect(() => {
    apiFetch<{ publicSettings?: { maxQtyPerItem?: number } }>('/api/public/bootstrap')
      .then((res) => {
        if (res.publicSettings?.maxQtyPerItem) {
          setMaxQtyPerItem(res.publicSettings.maxQtyPerItem);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ items: ResolvedMenuItem[]; window: { state: MealWindowState } }>(
      `/api/public/menu?date=${date}&meal=${meal}`
    )
      .then((res) => {
        const found = res.items.find((i) => i.id === menuItemId) || null;
        setItem(found);
        setWindowState(res.window?.state || 'UNAVAILABLE');
        if (found && found.variants.length > 0) {
          setSelectedVariantId(found.variants[0].variantId);
        }
        if (found) {
          return apiFetch<{ reviews: Review[] }>(`/api/public/foods/${found.foodId}/reviews`).then(
            (r) => setReviews(r.reviews || [])
          );
        }
      })
      .catch(() => setItem(null))
      .finally(() => setLoading(false));
  }, [menuItemId, date, meal]);

  if (loading) {
    return (
      <StudentLayout>
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
      </StudentLayout>
    );
  }

  if (!item) {
    return (
      <StudentLayout>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold">Food item not found on this menu</h1>
          <Link to={`/menu?date=${date}&meal=${meal}`} className="text-sm font-semibold text-[#166534] dark:text-[#4ADE80]">
            Return to menu
          </Link>
        </div>
      </StudentLayout>
    );
  }

  const activeVariant =
    item.variants.find((v) => v.variantId === selectedVariantId) || item.variants[0];
  const remaining =
    item.maxQuantity !== null ? Math.max(0, item.maxQuantity - (item.reservedQuantity || 0)) : null;
  const soldOut = !item.isAvailable || !item.food.isAvailable || (remaining !== null && remaining <= 0);
  const canOrder = (windowState === 'OPEN' || windowState === 'CLOSING_SOON') && !soldOut;

  const handleAddToCart = () => {
    if (!activeVariant) return;
    const res = addItem(
      {
        menuItemId: item.id,
        foodId: item.foodId,
        foodName: item.food.name,
        imageURL: item.food.imageURL,
        categoryId: item.food.categoryId,
        variantId: activeVariant.variantId,
        variantName: activeVariant.name,
        unit: activeVariant.unit,
        amount: activeVariant.amount,
        unitPriceMinor: activeVariant.priceMinor,
        quantity,
      },
      date,
      meal
    );
    if (res === 'ADDED') {
      toast.success(`Added ${quantity} × ${item.food.name} to cart`);
    }
  };

  return (
    <StudentLayout>
      <div className="space-y-8">
        <Link
          to={`/menu?date=${date}&meal=${meal}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#166534]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {meal.toLowerCase()} menu</span>
        </Link>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24]">
            <div className="aspect-[4/3]">
              <FoodImage src={item.food.imageURL} alt={item.food.name} className="w-full h-full" />
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6 bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <div className="space-y-2">
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>{item.food.dietaryType.replace('_', '-')}</span>
                {item.food.reviewCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {item.food.averageRating.toFixed(1)} ({item.food.reviewCount} reviews)
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{item.food.name}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.food.description}
              </p>
            </div>

            {(item.food.ingredients.length > 0 || item.food.allergens.length > 0) && (
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 border-t border-b border-slate-100 dark:border-slate-800 py-3">
                {item.food.ingredients.length > 0 && (
                  <div>
                    <span className="font-semibold">Ingredients:</span> {item.food.ingredients.join(', ')}
                  </div>
                )}
                {item.food.allergens.length > 0 && (
                  <div className="text-amber-700 dark:text-amber-300">
                    <span className="font-semibold">Allergens:</span> {item.food.allergens.join(', ')}
                  </div>
                )}
              </div>
            )}

            {/* Portion Variants */}
            <div className="space-y-2">
              <div className="text-xs font-semibold">Select Portion</div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {item.variants.map((v) => {
                  const selected = v.variantId === activeVariant?.variantId;
                  return (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => setSelectedVariantId(v.variantId)}
                      className={`min-h-[48px] p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'border-[#166534] bg-[#166534]/5 dark:border-[#4ADE80] dark:bg-[#22C55E]/10'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-sm font-semibold">{v.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular flex items-center justify-between mt-0.5">
                        <span>
                          {v.amount} {v.unit}
                        </span>
                        <span className="font-bold text-[#166534] dark:text-[#4ADE80]">
                          {formatLkr(v.priceMinor)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity + Add */}
            <div className="flex items-center gap-4 pt-2">
              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-xl">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center font-mono-tabular font-semibold text-sm">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => {
                    const effectiveMax =
                      remaining !== null ? Math.max(1, Math.min(maxQtyPerItem, remaining)) : maxQtyPerItem;
                    setQuantity((q) => Math.min(effectiveMax, q + 1));
                  }}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!canOrder}
                onClick={handleAddToCart}
                className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {soldOut
                  ? 'Sold out'
                  : canOrder
                  ? `Add · ${formatLkr((activeVariant?.priceMinor || 0) * quantity)}`
                  : 'Ordering closed'}
              </button>
            </div>
          </div>
        </div>

        {/* Reviews Section */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold">Student Reviews ({reviews.length})</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No reviews yet for this dish. Students with collected orders can leave a review.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-[#17212B] dark:text-[#F1F5F9]">
                      {rev.authorDisplayName}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-tabular text-amber-500 font-semibold">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      {rev.rating}/5
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="text-sm text-slate-700 dark:text-slate-300">{rev.comment}</p>
                  )}
                  {rev.managerResponse && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-[#166534] dark:text-[#4ADE80]">
                        Canteen Response:
                      </span>{' '}
                      {rev.managerResponse}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </StudentLayout>
  );
}
