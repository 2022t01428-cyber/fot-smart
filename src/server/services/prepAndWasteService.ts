import { adminDb } from '../firebaseAdmin.ts';
import { computePreparationRows, computeWastePercentages } from '../../shared/pricingAndUnits.ts';
import type {
  DiningMethod,
  FoodUnit,
  MealType,
  Order,
  PreparationSnapshot,
  WasteRecord,
} from '../../shared/types.ts';
import { DEFAULT_CANTEEN_ID } from './settingsService.ts';

export async function getPreparationReport(params: {
  date: string;
  meal: MealType;
  categoryId?: string;
  foodId?: string;
  diningMethod?: DiningMethod | 'ALL';
  statusFilter?: string;
}) {
  const snap = await adminDb
    .collection('orders')
    .where('date', '==', params.date)
    .get();

  const orders = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
    .filter((o) => o.meal === params.meal);
  const current = computePreparationRows(orders, {
    categoryId: params.categoryId,
    foodId: params.foodId,
    diningMethod: params.diningMethod,
    statusFilter: params.statusFilter,
  });

  const snapshotId = `${params.date}_${params.meal}`;
  const snapDoc = await adminDb.collection('preparationSnapshots').doc(snapshotId).get();
  const snapshot = snapDoc.exists ? (snapDoc.data() as PreparationSnapshot) : null;

  const diffs = snapshot
    ? current.rows.map((row) => {
        const snapRow = snapshot.rows.find(
          (sr) => sr.foodId === row.foodId && sr.variantId === row.variantId && sr.unit === row.unit
        );
        const baselinePortions = snapRow ? snapRow.committedPortions : 0;
        const baselineMeasured = snapRow ? snapRow.committedMeasuredTotal : 0;
        return {
          ...row,
          snapshotCommittedPortions: baselinePortions,
          deltaPortions: row.committedPortions - baselinePortions,
          deltaMeasuredTotal: Number((row.committedMeasuredTotal - baselineMeasured).toFixed(3)),
        };
      })
    : current.rows.map((row) => ({
        ...row,
        snapshotCommittedPortions: null as number | null,
        deltaPortions: 0,
        deltaMeasuredTotal: 0,
      }));

  return {
    date: params.date,
    meal: params.meal,
    rows: diffs,
    provisionalOrderCount: current.provisionalOrderCount,
    committedOrderCount: current.committedOrderCount,
    cancelledOrderCount: current.cancelledOrderCount,
    takeawayBoxesByFood: current.takeawayBoxesByFood,
    snapshotCapturedAt: snapshot?.capturedAt || null,
  };
}

export async function capturePreparationSnapshot(date: string, meal: MealType): Promise<PreparationSnapshot> {
  const snapId = `${date}_${meal}`;
  const existing = await adminDb.collection('preparationSnapshots').doc(snapId).get();
  if (existing.exists) {
    return existing.data() as PreparationSnapshot;
  }

  const ordersSnap = await adminDb
    .collection('orders')
    .where('date', '==', date)
    .get();
  const orders = ordersSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
    .filter((o) => o.meal === meal);
  const computed = computePreparationRows(orders);

  const snapshot: PreparationSnapshot = {
    id: snapId,
    canteenId: DEFAULT_CANTEEN_ID,
    date,
    meal,
    capturedAt: new Date().toISOString(),
    rows: computed.rows,
    totalCommittedOrders: computed.committedOrderCount,
    totalProvisionalOrders: computed.provisionalOrderCount,
  };

  await adminDb.collection('preparationSnapshots').doc(snapId).set(snapshot);
  return snapshot;
}

export async function saveWasteRecord(params: {
  date: string;
  meal: MealType;
  foodId: string;
  foodName: string;
  unit: FoodUnit;
  preparedQty: number;
  collectedQty: number;
  leftoverQty: number;
  discardedQty: number;
  reason: WasteRecord['reason'];
  notes?: string;
  recordedBy: string;
}): Promise<WasteRecord> {
  const { leftoverPercent, wastePercent } = computeWastePercentages(
    params.preparedQty,
    params.leftoverQty,
    params.discardedQty
  );

  const docId = `${params.date}_${params.meal}_${params.foodId}_${params.unit}`;
  const record: WasteRecord = {
    id: docId,
    canteenId: DEFAULT_CANTEEN_ID,
    date: params.date,
    meal: params.meal,
    foodId: params.foodId,
    foodName: params.foodName,
    unit: params.unit,
    preparedQty: params.preparedQty,
    collectedQty: params.collectedQty,
    leftoverQty: params.leftoverQty,
    discardedQty: params.discardedQty,
    leftoverPercent,
    wastePercent,
    reason: params.reason,
    notes: params.notes || '',
    recordedBy: params.recordedBy,
    createdAt: new Date().toISOString(),
  };

  await adminDb.collection('wasteRecords').doc(docId).set(record);
  return record;
}
