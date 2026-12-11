import React, { createContext, useContext, useEffect, useState } from 'react';
import type { CartItem, CartState, MealType } from '../shared/types.ts';

const CART_STORAGE_KEY = 'fot_canteen_cart_v1';

interface PendingConflict {
  item: CartItem;
  date: string;
  meal: MealType;
}

interface CartContextValue {
  cart: CartState | null;
  totalItems: number;
  totalMinor: number;
  pendingConflict: PendingConflict | null;
  addItem: (item: CartItem, date: string, meal: MealType) => 'ADDED' | 'CONFLICT';
  confirmReplaceCart: () => void;
  dismissConflict: () => void;
  updateQuantity: (menuItemId: string, variantId: string, quantity: number) => void;
  removeItem: (menuItemId: string, variantId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartState | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartState) : null;
    } catch {
      return null;
    }
  });
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null);

  useEffect(() => {
    if (cart && cart.items.length > 0) {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } else {
      localStorage.removeItem(CART_STORAGE_KEY);
    }
  }, [cart]);

  const addItem = (item: CartItem, date: string, meal: MealType): 'ADDED' | 'CONFLICT' => {
    if (cart && cart.items.length > 0 && (cart.date !== date || cart.meal !== meal)) {
      setPendingConflict({ item, date, meal });
      return 'CONFLICT';
    }

    setCart((prev) => {
      const base: CartState =
        prev && prev.date === date && prev.meal === meal ? prev : { date, meal, items: [] };
      const idx = base.items.findIndex(
        (i) => i.menuItemId === item.menuItemId && i.variantId === item.variantId
      );
      const nextItems = [...base.items];
      if (idx >= 0) {
        nextItems[idx] = {
          ...nextItems[idx],
          quantity: nextItems[idx].quantity + item.quantity,
          unitPriceMinor: item.unitPriceMinor,
        };
      } else {
        nextItems.push(item);
      }
      return { ...base, items: nextItems };
    });
    return 'ADDED';
  };

  const confirmReplaceCart = () => {
    if (!pendingConflict) return;
    setCart({
      date: pendingConflict.date,
      meal: pendingConflict.meal,
      items: [pendingConflict.item],
    });
    setPendingConflict(null);
  };

  const dismissConflict = () => setPendingConflict(null);

  const updateQuantity = (menuItemId: string, variantId: string, quantity: number) => {
    setCart((prev) => {
      if (!prev) return null;
      if (quantity <= 0) {
        const filtered = prev.items.filter(
          (i) => !(i.menuItemId === menuItemId && i.variantId === variantId)
        );
        return filtered.length > 0 ? { ...prev, items: filtered } : null;
      }
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.menuItemId === menuItemId && i.variantId === variantId ? { ...i, quantity } : i
        ),
      };
    });
  };

  const removeItem = (menuItemId: string, variantId: string) => {
    updateQuantity(menuItemId, variantId, 0);
  };

  const clearCart = () => setCart(null);

  const totalItems = cart ? cart.items.reduce((sum, i) => sum + i.quantity, 0) : 0;
  const totalMinor = cart
    ? cart.items.reduce((sum, i) => sum + i.unitPriceMinor * i.quantity, 0)
    : 0;

  return React.createElement(
    CartContext.Provider,
    {
      value: {
        cart,
        totalItems,
        totalMinor,
        pendingConflict,
        addItem,
        confirmReplaceCart,
        dismissConflict,
        updateQuantity,
        removeItem,
        clearCart,
      },
    },
    children
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
