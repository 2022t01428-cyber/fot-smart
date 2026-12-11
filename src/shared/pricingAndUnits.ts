import type {
  DiningMethod,
  FoodUnit,
  Order,
  OrderItemSnapshot,
  PreparationRow,
} from './types.ts';
import {
  COMMITTED_DEMAND_STATUSES,
  PROVISIONAL_DEMAND_STATUSES,
} from './orderTransitions.ts';

export function formatLkr(priceMinor: number): string {
  const safeMinor = Number.isFinite(priceMinor) ? Math.round(priceMinor) : 0;
  const major = safeMinor / 100;
  return `LKR ${major.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateItemTotals(
  unitPriceMinor: number,
  amountPerPortion: number,
  quantity: number
): { subtotalMinor: number; measuredTotal: number } {
  const safePrice = Math.max(0, Math.round(unitPriceMinor));
  const safeAmount = Math.max(0, Number(amountPerPortion));
  const safeQty = Math.max(1, Math.floor(quantity));
  return {
    subtotalMinor: safePrice * safeQty,
    measuredTotal: Number((safeAmount * safeQty).toFixed(3)),
  };
}

export interface UnitTotals {
  weightGrams: number;
  volumeMl: number;
  pieces: number;
  servings: number;
}

export function sumMeasurementsByUnit(
  entries: Array<{ unit: FoodUnit; measuredTotal: number }>
): UnitTotals {
  const totals: UnitTotals = {
    weightGrams: 0,
    volumeMl: 0,
    pieces: 0,
    servings: 0,
  };

  for (const entry of entries) {
    const val = Number.isFinite(entry.measuredTotal) ? entry.measuredTotal : 0;
    if (entry.unit === 'g') {
      totals.weightGrams += val;
    } else if (entry.unit === 'ml') {
      totals.volumeMl += val;
    } else if (entry.unit === 'piece') {
      totals.pieces += val;
    } else if (entry.unit === 'serving') {
      totals.servings += val;
    }
  }

  return totals;
}

export function formatUnitQuantity(unit: FoodUnit, total: number): string {
  const rounded = Number(total.toFixed(2));
  if (unit === 'g') {
    if (rounded >= 1000) {
      return `${rounded.toLocaleString()} g (${(rounded / 1000).toFixed(2)} kg)`;
    }
    return `${rounded.toLocaleString()} g`;
  }
  if (unit === 'ml') {
    if (rounded >= 1000) {
      return `${rounded.toLocaleString()} ml (${(rounded / 1000).toFixed(2)} L)`;
    }
    return `${rounded.toLocaleString()} ml`;
  }
  if (unit === 'piece') {
    return `${rounded.toLocaleString()} ${rounded === 1 ? 'piece' : 'pieces'}`;
  }
  return `${rounded.toLocaleString()} ${rounded === 1 ? 'serving' : 'servings'}`;
}

export function computePreparationRows(
  orders: Order[],
  filters?: {
    categoryId?: string;
    foodId?: string;
    diningMethod?: DiningMethod | 'ALL';
    statusFilter?: string;
  }
): {
  rows: PreparationRow[];
  provisionalOrderCount: number;
  committedOrderCount: number;
  cancelledOrderCount: number;
  takeawayBoxesByFood: Array<{ foodId: string; foodName: string; unit: FoodUnit; takeawayContainers: number }>;
} {
  const map = new Map<string, PreparationRow>();
  const takeawayMap = new Map<string, { foodId: string; foodName: string; unit: FoodUnit; takeawayContainers: number }>();

  let provisionalOrderCount = 0;
  let committedOrderCount = 0;
  let cancelledOrderCount = 0;

  for (const order of orders) {
    if (order.status === 'CANCELLED') {
      cancelledOrderCount += 1;
      continue;
    }
    if (filters?.diningMethod && filters.diningMethod !== 'ALL' && order.diningMethod !== filters.diningMethod) {
      continue;
    }
    if (filters?.statusFilter && filters.statusFilter !== 'ALL' && order.status !== filters.statusFilter) {
      continue;
    }

    const isCommitted = COMMITTED_DEMAND_STATUSES.has(order.status);
    const isProvisional = PROVISIONAL_DEMAND_STATUSES.has(order.status);

    if (!isCommitted && !isProvisional) continue;
    if (isCommitted) committedOrderCount += 1;
    if (isProvisional) provisionalOrderCount += 1;

    for (const item of order.items as OrderItemSnapshot[]) {
      if (filters?.categoryId && filters.categoryId !== 'ALL' && item.categoryId !== filters.categoryId) {
        continue;
      }
      if (filters?.foodId && filters.foodId !== 'ALL' && item.foodId !== filters.foodId) {
        continue;
      }

      const key = `${item.foodId}__${item.variantId}__${item.unit}`;
      let row = map.get(key);
      if (!row) {
        row = {
          foodId: item.foodId,
          foodName: item.foodName,
          categoryId: item.categoryId,
          variantId: item.variantId,
          variantName: item.variantName,
          unit: item.unit,
          amountPerPortion: item.amount,
          provisionalPortions: 0,
          committedPortions: 0,
          dineInPortions: 0,
          takeawayPortions: 0,
          committedMeasuredTotal: 0,
          provisionalMeasuredTotal: 0,
        };
        map.set(key, row);
      }

      const measured = item.measuredTotal ?? item.amount * item.quantity;
      if (isCommitted) {
        row.committedPortions += item.quantity;
        row.committedMeasuredTotal = Number((row.committedMeasuredTotal + measured).toFixed(3));
        if (order.diningMethod === 'DINE_IN') {
          row.dineInPortions += item.quantity;
        } else {
          row.takeawayPortions += item.quantity;
          const tkKey = `${item.foodId}__${item.unit}`;
          const tk = takeawayMap.get(tkKey) ?? {
            foodId: item.foodId,
            foodName: item.foodName,
            unit: item.unit,
            takeawayContainers: 0,
          };
          tk.takeawayContainers += item.quantity;
          takeawayMap.set(tkKey, tk);
        }
      } else if (isProvisional) {
        row.provisionalPortions += item.quantity;
        row.provisionalMeasuredTotal = Number((row.provisionalMeasuredTotal + measured).toFixed(3));
      }
    }
  }

  return {
    rows: Array.from(map.values()).sort((a, b) => a.foodName.localeCompare(b.foodName)),
    provisionalOrderCount,
    committedOrderCount,
    cancelledOrderCount,
    takeawayBoxesByFood: Array.from(takeawayMap.values()).sort((a, b) =>
      a.foodName.localeCompare(b.foodName)
    ),
  };
}

export function computeWastePercentages(
  preparedQty: number,
  leftoverQty: number,
  discardedQty: number
): { leftoverPercent: number | null; wastePercent: number | null } {
  if (!(preparedQty > 0)) {
    return { leftoverPercent: null, wastePercent: null };
  }
  return {
    leftoverPercent: Number(((leftoverQty / preparedQty) * 100).toFixed(1)),
    wastePercent: Number(((discardedQty / preparedQty) * 100).toFixed(1)),
  };
}
