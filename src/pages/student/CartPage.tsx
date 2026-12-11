import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { StudentLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { apiFetch } from '../../lib/api.ts';
import { useCart } from '../../lib/cartStore.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { UI_STRINGS } from '../../shared/strings.ts';

export default function CartPage() {
  const { cart, totalItems, totalMinor, updateQuantity, removeItem, clearCart } = useCart();
  const [maxQtyPerItem, setMaxQtyPerItem] = useState(5);

  useEffect(() => {
    apiFetch<{ publicSettings?: { maxQtyPerItem?: number } }>('/api/public/bootstrap')
      .then((res) => {
        if (res.publicSettings?.maxQtyPerItem) {
          setMaxQtyPerItem(res.publicSettings.maxQtyPerItem);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <StudentLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Your Cart</h1>
            {cart && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                {cart.date} · {UI_STRINGS.meals[cart.meal]}
              </p>
            )}
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              Clear cart
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-4">
            <p className="text-base font-semibold">Your meal cart is empty</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Browse today&apos;s menu and add dishes for Breakfast, Lunch, or Dinner.
            </p>
            <Link
              to="/menu"
              className="inline-flex items-center min-h-[44px] px-5 rounded-xl bg-[#166534] text-white text-sm font-semibold"
            >
              Explore Menu
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              Items in your cart are not reserved until you complete checkout. Prices and stock are verified on submit.
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {cart.items.map((item) => (
                <div
                  key={`${item.menuItemId}_${item.variantId}`}
                  className="p-4 flex items-center gap-4"
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800">
                    <FoodImage src={item.imageURL} alt={item.foodName} className="w-full h-full" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm truncate">{item.foodName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.variantName} · {item.amount} {item.unit}
                    </div>
                    <div className="font-mono-tabular text-xs font-bold text-[#166534] dark:text-[#4ADE80] mt-1">
                      {formatLkr(item.unitPriceMinor * item.quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() =>
                          updateQuantity(item.menuItemId, item.variantId, item.quantity - 1)
                        }
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-mono-tabular font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() =>
                          updateQuantity(
                            item.menuItemId,
                            item.variantId,
                            Math.min(maxQtyPerItem, item.quantity + 1)
                          )
                        }
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove item"
                      onClick={() => removeItem(item.menuItemId, item.variantId)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Estimated Total ({totalItems} item{totalItems === 1 ? '' : 's'})
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#166534] dark:text-[#4ADE80]">
                  {formatLkr(totalMinor)}
                </div>
              </div>
              <Link
                to="/checkout"
                className="min-h-[48px] px-6 rounded-xl bg-[#166534] text-white font-semibold text-sm flex items-center justify-center hover:bg-green-800 transition-colors"
              >
                Proceed to Checkout
              </Link>
            </div>
          </div>
        )}
      </div>
    </StudentLayout>
  );
}
