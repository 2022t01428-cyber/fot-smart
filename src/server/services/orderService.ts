import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebaseAdmin.ts';
import { getCollectionTokenSecret } from '../middleware/security.ts';
import { canTransitionOrder } from '../../shared/orderTransitions.ts';
import { calculateItemTotals } from '../../shared/pricingAndUnits.ts';
import {
  evaluateMealWindow,
  generatePickupSlots,
  resolveScheduleForDateMeal,
} from '../../shared/timeAndSlots.ts';
import type {
  DiningMethod,
  Food,
  MealType,
  Menu,
  MenuItem,
  Order,
  OrderItemSnapshot,
  OrderStatus,
  PaidMethod,
  Role,
  Schedule,
  UserDoc,
} from '../../shared/types.ts';
import {
  DEFAULT_CANTEEN_ID,
  getGlobalSettings,
  syncDisplayBoard,
} from './settingsService.ts';
import { createNotification } from './notificationService.ts';
import { writeAuditLog } from './auditService.ts';

function signCollectionToken(rawToken: string): string {
  const sig = crypto
    .createHmac('sha256', getCollectionTokenSecret())
    .update(rawToken)
    .digest('hex')
    .slice(0, 24);
  return `${rawToken}.${sig}`;
}

export function verifyCollectionTokenSignature(signedToken: string): string | null {
  const parts = signedToken.trim().split('.');
  if (parts.length !== 2) return null;
  const [rawToken, sig] = parts;
  if (!rawToken || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getCollectionTokenSecret())
    .update(rawToken)
    .digest('hex')
    .slice(0, 24);
  if (sig.length !== expected.length) return null;
  const match = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  return match ? rawToken : null;
}

export class OrderValidationError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function createOrderTransactional(params: {
  student: UserDoc;
  idempotencyKey: string;
  date: string;
  meal: MealType;
  diningMethod: DiningMethod;
  pickupSlotStart: string;
  note?: string;
  items: Array<{
    menuItemId: string;
    foodId: string;
    variantId: string;
    quantity: number;
    expectedUnitPriceMinor?: number;
  }>;
}): Promise<{ order: Order; replayed: boolean }> {
  const { student, idempotencyKey, date, meal, diningMethod, pickupSlotStart, note, items } = params;
  const settings = await getGlobalSettings();

  // Load schedules outside txn for date_meal resolution, then verify doc inside txn
  const schedulesSnap = await adminDb.collection('schedules').where('meal', '==', meal).get();
  const schedules = schedulesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }));
  const matchedSchedule = resolveScheduleForDateMeal(schedules, date, meal);
  if (!matchedSchedule) {
    throw new OrderValidationError('Ordering schedule is not configured for this meal.', 400);
  }

  const menuId = `${date}_${meal}`;
  const rawToken = crypto.randomBytes(18).toString('hex');
  const signedToken = signCollectionToken(rawToken);
  const mealPrefix = meal === 'BREAKFAST' ? 'B' : meal === 'LUNCH' ? 'L' : 'D';
  const compactDate = date.replace(/-/g, '');
  const idempRef = adminDb.collection('idempotencyKeys').doc(idempotencyKey);

  let createdOrder: Order | null = null;
  let replayed = false;

  await adminDb.runTransaction(async (tx) => {
    // 1. Idempotency check
    const existingIdemp = await tx.get(idempRef);
    if (existingIdemp.exists) {
      const data = existingIdemp.data() as { orderId: string; studentId: string };
      if (data.studentId !== student.uid) {
        throw new OrderValidationError('Idempotency key belongs to another user.', 403);
      }
      const existingOrderSnap = await tx.get(adminDb.collection('orders').doc(data.orderId));
      if (existingOrderSnap.exists) {
        createdOrder = { id: existingOrderSnap.id, ...(existingOrderSnap.data() as Omit<Order, 'id'>) };
        replayed = true;
        return;
      }
    }

    // 2. Active orders per student per meal check (single-field query avoids composite index requirement)
    const studentOrdersQuery = adminDb
      .collection('orders')
      .where('studentId', '==', student.uid);
    const studentOrdersSnap = await tx.get(studentOrdersQuery);
    const activeOrdersCount = studentOrdersSnap.docs.filter((d) => {
      const o = d.data() as Order;
      return o.date === date && o.meal === meal && o.status !== 'CANCELLED' && o.status !== 'NO_SHOW';
    }).length;
    if (activeOrdersCount >= settings.maxActiveOrdersPerMeal) {
      throw new OrderValidationError(
        `Limit reached: at most ${settings.maxActiveOrdersPerMeal} active order(s) per meal per day.`,
        400
      );
    }

    // 3. Re-verify schedule & published menu inside transaction using server UTC time
    const schedSnap = await tx.get(adminDb.collection('schedules').doc(matchedSchedule.id));
    const liveSchedule = schedSnap.exists
      ? ({ id: schedSnap.id, ...(schedSnap.data() as Omit<Schedule, 'id'>) } as Schedule)
      : matchedSchedule;

    const menuRef = adminDb.collection('menus').doc(menuId);
    const menuSnap = await tx.get(menuRef);
    if (!menuSnap.exists) {
      throw new OrderValidationError('Menu is not available for this meal.', 400);
    }
    const menuData = menuSnap.data() as Menu;
    const windowEval = evaluateMealWindow(
      liveSchedule,
      date,
      menuData.isPublished,
      settings.closingSoonMinutes,
      new Date()
    );
    if (windowEval.state !== 'OPEN' && windowEval.state !== 'CLOSING_SOON') {
      throw new OrderValidationError(
        windowEval.state === 'UPCOMING'
          ? 'Ordering has not opened yet for this meal.'
          : 'Ordering cutoff has passed or this meal is closed.',
        400
      );
    }

    // 4. Verify pickup slot & reserve capacity
    const generatedSlots = generatePickupSlots(liveSchedule);
    const matchedSlot = generatedSlots.find((s) => s.slotStart === pickupSlotStart);
    if (!matchedSlot) {
      throw new OrderValidationError('Selected pickup time slot is invalid.', 400);
    }
    const slotId = `${menuId}_${pickupSlotStart.replace(':', '')}`;
    const slotRef = adminDb.collection('slotCounters').doc(slotId);
    const slotSnap = await tx.get(slotRef);
    const currentSlotBooked = slotSnap.exists ? Number(slotSnap.data()?.booked || 0) : 0;
    if (currentSlotBooked >= liveSchedule.slotCapacity) {
      throw new OrderValidationError(
        `Pickup slot ${pickupSlotStart}–${matchedSlot.slotEnd} is full. Please select another slot.`,
        409,
        { code: 'SLOT_FULL', slotStart: pickupSlotStart }
      );
    }

    // 5. Validate all items, stock, and authoritative pricing
    const menuItemSnaps = await Promise.all(
      items.map((it) => tx.get(menuRef.collection('items').doc(it.menuItemId)))
    );
    const foodSnaps = await Promise.all(
      items.map((it) => tx.get(adminDb.collection('foods').doc(it.foodId)))
    );

    const priceChanges: Array<{ foodName: string; oldPriceMinor: number; newPriceMinor: number }> = [];
    const orderItems: OrderItemSnapshot[] = [];
    const qtyByMenuItem = new Map<string, number>();

    for (let i = 0; i < items.length; i++) {
      const reqItem = items[i];
      const mSnap = menuItemSnaps[i];
      const fSnap = foodSnaps[i];

      if (!mSnap.exists || !fSnap.exists) {
        throw new OrderValidationError('One or more items are no longer on this menu.', 409, {
          code: 'MENU_CHANGED',
        });
      }

      const menuItem = { id: mSnap.id, ...(mSnap.data() as Omit<MenuItem, 'id'>) };
      const food = { id: fSnap.id, ...(fSnap.data() as Omit<Food, 'id'>) };

      if (!menuItem.isAvailable || !food.isAvailable || food.isArchived) {
        throw new OrderValidationError(`${food.name} is currently unavailable.`, 409, {
          code: 'ITEM_UNAVAILABLE',
          foodName: food.name,
        });
      }

      if (!menuItem.enabledVariantIds.includes(reqItem.variantId)) {
        throw new OrderValidationError(`Selected portion for ${food.name} is unavailable.`, 409);
      }

      const variant = food.variants.find((v) => v.variantId === reqItem.variantId && v.isActive);
      if (!variant) {
        throw new OrderValidationError(`Portion variant not found for ${food.name}.`, 409);
      }

      const totalQtyForItem = (qtyByMenuItem.get(menuItem.id) || 0) + reqItem.quantity;
      qtyByMenuItem.set(menuItem.id, totalQtyForItem);

      if (totalQtyForItem > settings.maxQtyPerItem) {
        throw new OrderValidationError(
          `Maximum ${settings.maxQtyPerItem} portions allowed per item (${food.name}).`,
          400
        );
      }

      if (menuItem.maxQuantity !== null) {
        const availableStock = menuItem.maxQuantity - (menuItem.reservedQuantity || 0);
        if (totalQtyForItem > availableStock) {
          throw new OrderValidationError(
            availableStock <= 0
              ? `${food.name} is sold out.`
              : `Only ${availableStock} portion(s) of ${food.name} remaining.`,
            409,
            { code: 'OUT_OF_STOCK', foodName: food.name, remaining: Math.max(0, availableStock) }
          );
        }
      }

      const authoritativePriceMinor =
        menuItem.priceOverrides && typeof menuItem.priceOverrides[variant.variantId] === 'number'
          ? menuItem.priceOverrides[variant.variantId]
          : variant.priceMinor;

      if (
        typeof reqItem.expectedUnitPriceMinor === 'number' &&
        reqItem.expectedUnitPriceMinor !== authoritativePriceMinor
      ) {
        priceChanges.push({
          foodName: `${food.name} (${variant.name})`,
          oldPriceMinor: reqItem.expectedUnitPriceMinor,
          newPriceMinor: authoritativePriceMinor,
        });
      }

      const { subtotalMinor, measuredTotal } = calculateItemTotals(
        authoritativePriceMinor,
        variant.amount,
        reqItem.quantity
      );

      orderItems.push({
        foodId: food.id,
        menuItemId: menuItem.id,
        foodName: food.name,
        categoryId: food.categoryId,
        variantId: variant.variantId,
        variantName: variant.name,
        unit: variant.unit,
        amount: variant.amount,
        quantity: reqItem.quantity,
        unitPriceMinor: authoritativePriceMinor,
        subtotalMinor,
        measuredTotal,
      });
    }

    if (priceChanges.length > 0) {
      throw new OrderValidationError(
        'Menu prices were updated since you opened checkout. Please review the updated total.',
        409,
        { code: 'PRICE_CHANGED', priceChanges }
      );
    }

    // 6. Generate sequential pickup code inside transaction
    const counterRef = adminDb.collection('orderCounters').doc(menuId);
    const counterSnap = await tx.get(counterRef);
    const nextSeq = (counterSnap.exists ? Number(counterSnap.data()?.seq || 0) : 0) + 1;
    const seqStr = String(nextSeq).padStart(3, '0');
    const pickupCode = `${mealPrefix}-${seqStr}`;
    const reference = `SC-${compactDate}-${pickupCode}`;

    // 7. Compute totals and initial status
    const totalItems = orderItems.reduce((acc, it) => acc + it.quantity, 0);
    const totalMinor = orderItems.reduce((acc, it) => acc + it.subtotalMinor, 0);
    const initialStatus: OrderStatus = settings.acceptanceMode === 'AUTO' ? 'CONFIRMED' : 'PLACED';
    const nowIso = new Date().toISOString();

    const orderRef = adminDb.collection('orders').doc();
    const orderDoc: Omit<Order, 'id'> = {
      reference,
      pickupCode,
      canteenId: menuData.canteenId || DEFAULT_CANTEEN_ID,
      studentId: student.uid,
      studentName: student.fullName,
      studentIndex: student.normalizedIndex || student.indexNumber || '',
      facultyId: student.facultyId || 'fot',
      departmentId: student.departmentId || '',
      date,
      meal,
      pickupSlotStart,
      pickupSlotEnd: matchedSlot.slotEnd,
      diningMethod,
      items: orderItems,
      totalItems,
      totalMinor,
      currency: 'LKR',
      status: initialStatus,
      paymentMethod: 'PAY_AT_COUNTER',
      paymentStatus: 'UNPAID',
      paidMethod: null,
      note: note?.trim() || '',
      cancelReason: null,
      inventoryReleased: false,
      collectionToken: signedToken,
      createdAt: nowIso,
      updatedAt: nowIso,
      confirmedAt: initialStatus === 'CONFIRMED' ? nowIso : null,
      preparingAt: null,
      readyAt: null,
      collectedAt: null,
      cancelledAt: null,
      noShowAt: null,
    };

    // 8. Perform atomic writes
    tx.set(counterRef, { seq: nextSeq, updatedAt: nowIso }, { merge: true });
    tx.set(
      slotRef,
      {
        date,
        meal,
        slotStart: pickupSlotStart,
        booked: currentSlotBooked + 1,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    for (const [mItemId, addQty] of qtyByMenuItem.entries()) {
      tx.update(menuRef.collection('items').doc(mItemId), {
        reservedQuantity: FieldValue.increment(addQty),
      });
    }

    tx.set(orderRef, orderDoc);
    tx.set(orderRef.collection('statusHistory').doc(), {
      from: null,
      to: initialStatus,
      byUid: student.uid,
      byRole: 'STUDENT',
      reason: 'Order placed at checkout',
      at: nowIso,
    });
    tx.set(idempRef, {
      orderId: orderRef.id,
      studentId: student.uid,
      createdAt: nowIso,
    });
    tx.set(adminDb.collection('collectionTokens').doc(rawToken), {
      orderId: orderRef.id,
      studentId: student.uid,
      used: false,
      createdAt: nowIso,
    });

    const statsRef = adminDb.collection('dailyStats').doc(date);
    tx.set(
      statsRef,
      {
        date,
        totalOrders: FieldValue.increment(1),
        orderedValueMinor: FieldValue.increment(totalMinor),
        [`byMeal.${meal}.orders`]: FieldValue.increment(1),
        [`byMeal.${meal}.orderedMinor`]: FieldValue.increment(totalMinor),
        updatedAt: nowIso,
      },
      { merge: true }
    );

    createdOrder = { id: orderRef.id, ...orderDoc };
  });

  if (!createdOrder) {
    throw new OrderValidationError('Failed to create order.', 500);
  }

  if (!replayed) {
    const o = createdOrder as Order;
    await Promise.allSettled([
      createNotification({
        userId: student.uid,
        title: `Order ${o.pickupCode} ${o.status === 'CONFIRMED' ? 'Confirmed' : 'Placed'}`,
        body: `Your ${meal.toLowerCase()} order (${o.reference}) is scheduled for pickup at ${o.pickupSlotStart}–${o.pickupSlotEnd}.`,
        type: 'ORDER_STATUS',
        link: `/orders/${o.id}`,
      }),
      syncDisplayBoard(date, meal),
    ]);
  }

  return { order: createdOrder, replayed };
}

export async function transitionOrderStatusTransactional(params: {
  orderId: string;
  toStatus: OrderStatus;
  actorUid: string;
  actorEmail: string;
  actorRole: Role | 'SYSTEM';
  reason?: string;
  paidMethod?: PaidMethod;
  isSuperAdminCorrection?: boolean;
}): Promise<Order> {
  const { orderId, toStatus, actorUid, actorEmail, actorRole, reason, paidMethod, isSuperAdminCorrection } =
    params;
  const orderRef = adminDb.collection('orders').doc(orderId);
  const settings = await getGlobalSettings();

  // Pre-fetch schedules in case a student is cancelling and we must check cancelDeadline
  let cancelDeadlinePassed = false;
  if (actorRole === 'STUDENT' && toStatus === 'CANCELLED') {
    const initialSnap = await orderRef.get();
    if (initialSnap.exists) {
      const ord = initialSnap.data() as Order;
      const schedSnap = await adminDb.collection('schedules').where('meal', '==', ord.meal).get();
      const schedules = schedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }));
      const matched = resolveScheduleForDateMeal(schedules, ord.date, ord.meal);
      if (matched) {
        const evalWin = evaluateMealWindow(matched, ord.date, true, settings.closingSoonMinutes, new Date());
        if (evalWin.cancelDeadlineUtc && Date.now() > evalWin.cancelDeadlineUtc.getTime()) {
          cancelDeadlinePassed = true;
        }
      }
    }
  }

  let updatedOrder: Order | null = null;
  let prevStatus: OrderStatus | null = null;

  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      throw new OrderValidationError('Order not found.', 404);
    }
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) };
    prevStatus = current.status;

    if (actorRole === 'STUDENT' && current.studentId !== actorUid) {
      throw new OrderValidationError('You can only cancel your own orders.', 403);
    }

    const check = canTransitionOrder(current.status, toStatus, actorRole, {
      isSuperAdminCorrection,
      beforeCancelDeadline: !cancelDeadlinePassed,
    });
    if (!check.allowed) {
      throw new OrderValidationError(check.reason || 'Transition not permitted.', 400);
    }

    if (toStatus === 'CANCELLED' && actorRole !== 'STUDENT' && !reason?.trim()) {
      throw new OrderValidationError('A cancellation reason is required for staff cancellations.', 400);
    }

    const nowIso = new Date().toISOString();
    const patch: Partial<Order> = {
      status: toStatus,
      updatedAt: nowIso,
    };

    if (toStatus === 'CONFIRMED') patch.confirmedAt = nowIso;
    if (toStatus === 'PREPARING') patch.preparingAt = nowIso;
    if (toStatus === 'READY') patch.readyAt = nowIso;
    if (toStatus === 'COLLECTED') {
      patch.collectedAt = nowIso;
      patch.paymentStatus = 'PAID';
      patch.paidMethod = paidMethod || current.paidMethod || 'CASH';
    }
    if (toStatus === 'CANCELLED') {
      patch.cancelledAt = nowIso;
      patch.cancelReason = reason?.trim() || 'Cancelled by student';

      // Guard inventory release with inventoryReleased flag inside transaction
      // (all reads must occur before any writes in Firestore transactions)
      if (!current.inventoryReleased) {
        patch.inventoryReleased = true;
        const menuRef = adminDb.collection('menus').doc(`${current.date}_${current.meal}`);
        const qtyMap = new Map<string, number>();
        for (const it of current.items) {
          qtyMap.set(it.menuItemId, (qtyMap.get(it.menuItemId) || 0) + it.quantity);
        }
        const itemEntries = Array.from(qtyMap.entries());
        const itemRefs = itemEntries.map(([mItemId]) => menuRef.collection('items').doc(mItemId));
        const slotId = `${current.date}_${current.meal}_${current.pickupSlotStart.replace(':', '')}`;
        const slotRef = adminDb.collection('slotCounters').doc(slotId);

        const [itemSnaps, slotSnap] = await Promise.all([
          Promise.all(itemRefs.map((r) => tx.get(r))),
          tx.get(slotRef),
        ]);

        itemEntries.forEach(([, qty], idx) => {
          const itemSnap = itemSnaps[idx];
          if (itemSnap.exists) {
            const curRes = Number(itemSnap.data()?.reservedQuantity || 0);
            tx.update(itemRefs[idx], { reservedQuantity: Math.max(0, curRes - qty) });
          }
        });

        if (slotSnap.exists) {
          const curBooked = Number(slotSnap.data()?.booked || 0);
          tx.update(slotRef, { booked: Math.max(0, curBooked - 1), updatedAt: nowIso });
        }
      }
    }
    if (toStatus === 'NO_SHOW') {
      patch.noShowAt = nowIso;
    }

    tx.update(orderRef, patch);
    tx.set(orderRef.collection('statusHistory').doc(), {
      from: current.status,
      to: toStatus,
      byUid: actorUid,
      byRole: actorRole,
      reason: reason?.trim() || '',
      at: nowIso,
    });

    const statsRef = adminDb.collection('dailyStats').doc(current.date);
    if (toStatus === 'COLLECTED' && current.status !== 'COLLECTED') {
      const methodKey = (patch.paidMethod === 'LANKAQR' ? 'lankaQrPaidMinor' : 'cashPaidMinor');
      tx.set(
        statsRef,
        {
          date: current.date,
          collectedOrders: FieldValue.increment(1),
          collectedPaidValueMinor: FieldValue.increment(current.totalMinor),
          [methodKey]: FieldValue.increment(current.totalMinor),
          [`byMeal.${current.meal}.collected`]: FieldValue.increment(1),
          [`byMeal.${current.meal}.paidMinor`]: FieldValue.increment(current.totalMinor),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } else if (toStatus === 'CANCELLED' && current.status !== 'CANCELLED') {
      tx.set(
        statsRef,
        {
          date: current.date,
          cancelledOrders: FieldValue.increment(1),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } else if (toStatus === 'NO_SHOW' && current.status !== 'NO_SHOW') {
      tx.set(
        statsRef,
        {
          date: current.date,
          noShowOrders: FieldValue.increment(1),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }

    updatedOrder = { ...current, ...patch };
  });

  if (!updatedOrder) {
    throw new OrderValidationError('Failed to update order.', 500);
  }
  const o = updatedOrder as Order;

  const promises: Promise<unknown>[] = [
    syncDisplayBoard(o.date, o.meal),
    createNotification({
      userId: o.studentId,
      title:
        toStatus === 'READY'
          ? `Order ${o.pickupCode} is Ready for Collection!`
          : toStatus === 'CANCELLED'
          ? `Order ${o.pickupCode} Cancelled`
          : `Order ${o.pickupCode}: ${toStatus}`,
      body:
        toStatus === 'CANCELLED'
          ? `Your order ${o.reference} was cancelled. Reason: ${o.cancelReason || 'Cancelled'}`
          : toStatus === 'READY'
          ? `Please collect your meal at the counter (${o.pickupSlotStart}–${o.pickupSlotEnd}).`
          : `Your order ${o.reference} is now ${toStatus}.`,
      type: toStatus === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_STATUS',
      link: `/orders/${o.id}`,
    }),
  ];

  if (isSuperAdminCorrection && actorRole === 'SUPER_ADMIN') {
    promises.push(
      writeAuditLog({
        actorUid,
        actorEmail,
        actorRole: 'SUPER_ADMIN',
        action: 'ORDER_STATUS_CORRECTION',
        targetType: 'order',
        targetId: o.id,
        before: { status: prevStatus },
        after: { status: toStatus },
        reason,
      })
    );
  }

  await Promise.allSettled(promises);
  return o;
}

export async function collectByQrTokenTransactional(params: {
  signedToken: string;
  paidMethod: PaidMethod;
  actorUid: string;
  actorEmail: string;
  actorRole: Role;
}): Promise<Order> {
  const rawToken = verifyCollectionTokenSignature(params.signedToken);
  if (!rawToken) {
    throw new OrderValidationError('Invalid or tampered collection QR token.', 400);
  }

  const tokenRef = adminDb.collection('collectionTokens').doc(rawToken);
  let targetOrderId = '';

  await adminDb.runTransaction(async (tx) => {
    const tokenSnap = await tx.get(tokenRef);
    if (!tokenSnap.exists) {
      throw new OrderValidationError('Collection token not found.', 404);
    }
    const tokenData = tokenSnap.data() as { orderId: string; used: boolean };
    if (tokenData.used) {
      throw new OrderValidationError('This QR collection token has already been used.', 409);
    }
    targetOrderId = tokenData.orderId;
    tx.update(tokenRef, { used: true, usedAt: new Date().toISOString(), usedBy: params.actorUid });
  });

  // Transition order to COLLECTED (allowed from READY, or PREPARING/CONFIRMED if counter overrides via READY)
  const orderSnap = await adminDb.collection('orders').doc(targetOrderId).get();
  if (!orderSnap.exists) {
    throw new OrderValidationError('Order associated with QR token was not found.', 404);
  }
  const order = { id: orderSnap.id, ...(orderSnap.data() as Omit<Order, 'id'>) };
  if (order.status === 'CONFIRMED' || order.status === 'PREPARING') {
    await transitionOrderStatusTransactional({
      orderId: order.id,
      toStatus: 'READY',
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      reason: 'Auto-advanced on counter QR scan',
    });
  }

  return transitionOrderStatusTransactional({
    orderId: order.id,
    toStatus: 'COLLECTED',
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    paidMethod: params.paidMethod,
    reason: `Collected via QR (${params.paidMethod})`,
  });
}
