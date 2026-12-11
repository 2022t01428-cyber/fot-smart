import { Router } from 'express';
import { adminAuth, adminDb } from '../firebaseAdmin.ts';
import { requireRole } from '../middleware/security.ts';
import {
  categorySchema,
  foodSchema,
  globalSettingsSchema,
  menuUpdateSchema,
  scheduleSchema,
  staffInviteSchema,
  wasteRecordSchema,
} from '../../shared/validation.ts';
import {
  addDaysToColomboDate,
  evaluateMealWindow,
  generatePickupSlots,
  getColomboToday,
  resolveScheduleForDateMeal,
} from '../../shared/timeAndSlots.ts';
import type {
  DailyStat,
  Food,
  MealType,
  Menu,
  MenuItem,
  Order,
  OrderStatus,
  PaidMethod,
  Review,
  Role,
  Schedule,
  UserDoc,
  WasteRecord,
} from '../../shared/types.ts';
import {
  DEFAULT_CANTEEN_ID,
  getGlobalSettings,
  rotateDisplayToken,
  saveGlobalSettings,
  seedPilotCoreConfig,
} from '../services/settingsService.ts';
import {
  OrderValidationError,
  collectByQrTokenTransactional,
  transitionOrderStatusTransactional,
} from '../services/orderService.ts';
import {
  capturePreparationSnapshot,
  getPreparationReport,
  saveWasteRecord,
} from '../services/prepAndWasteService.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { createNotification } from '../services/notificationService.ts';

export const adminRouter = Router();

// ==================== STAFF+ ROUTES ====================

adminRouter.get('/overview', requireRole('STAFF'), async (req, res) => {
  try {
    const date = (req.query.date as string) || getColomboToday();
    const [ordersSnap, schedSnap, settings, menusSnap] = await Promise.all([
      adminDb.collection('orders').where('date', '==', date).get(),
      adminDb.collection('schedules').get(),
      getGlobalSettings(),
      adminDb.collection('menus').where('date', '==', date).get(),
    ]);

    const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
    const schedules = schedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }));
    const menusMap = new Map<MealType, Menu>();
    menusSnap.docs.forEach((d) => {
      const m = d.data() as Menu;
      menusMap.set(m.meal, m);
    });

    const mealsSummary = (['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((meal) => {
      const mealOrders = orders.filter((o) => o.meal === meal);
      const sched = resolveScheduleForDateMeal(schedules, date, meal);
      const menu = menusMap.get(meal);
      const win = evaluateMealWindow(sched, date, Boolean(menu?.isPublished), settings.closingSoonMinutes);

      const byStatus: Record<OrderStatus, number> = {
        PLACED: 0,
        CONFIRMED: 0,
        PREPARING: 0,
        READY: 0,
        COLLECTED: 0,
        CANCELLED: 0,
        NO_SHOW: 0,
      };
      const slotCounts: Record<string, number> = {};
      for (const o of mealOrders) {
        byStatus[o.status] = (byStatus[o.status] || 0) + 1;
        if (o.status !== 'CANCELLED') {
          slotCounts[o.pickupSlotStart] = (slotCounts[o.pickupSlotStart] || 0) + 1;
        }
      }

      return {
        meal,
        windowState: win.state,
        closesAtUtc: win.closesAtUtc?.toISOString() ?? null,
        totalOrders: mealOrders.length,
        byStatus,
        slots: sched ? generatePickupSlots(sched, slotCounts) : [],
      };
    });

    // Low stock / sold out alerts across today's published menus
    const stockAlerts: Array<{ meal: MealType; foodName: string; remaining: number; maxQuantity: number }> = [];
    for (const meal of ['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]) {
      const itemsSnap = await adminDb.collection('menus').doc(`${date}_${meal}`).collection('items').get();
      for (const itemDoc of itemsSnap.docs) {
        const it = itemDoc.data() as MenuItem;
        if (it.maxQuantity !== null) {
          const rem = Math.max(0, it.maxQuantity - (it.reservedQuantity || 0));
          if (rem <= 5) {
            const foodSnap = await adminDb.collection('foods').doc(it.foodId).get();
            stockAlerts.push({
              meal,
              foodName: foodSnap.exists ? (foodSnap.data()?.name as string) : it.foodId,
              remaining: rem,
              maxQuantity: it.maxQuantity,
            });
          }
        }
      }
    }

    res.json({
      date,
      mealsSummary,
      pendingApprovalOrders: orders.filter((o) => o.status === 'PLACED').length,
      stockAlerts,
      displayToken: settings.displayToken,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load overview.' });
  }
});

adminRouter.get('/orders', requireRole('STAFF'), async (req, res) => {
  try {
    const date = (req.query.date as string) || getColomboToday();
    const meal = req.query.meal as MealType | undefined;

    const snap = await adminDb.collection('orders').where('date', '==', date).get();
    const orders = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .filter((o) => (meal ? o.meal === meal : true))
      .sort((a, b) => a.pickupSlotStart.localeCompare(b.pickupSlotStart) || a.pickupCode.localeCompare(b.pickupCode));

    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load orders.' });
  }
});

adminRouter.post('/orders/:id/transition', requireRole('STAFF'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const orderId = String(req.params.id);
    const { toStatus, reason, paidMethod } = req.body as {
      toStatus: OrderStatus;
      reason?: string;
      paidMethod?: PaidMethod;
    };

    const updated = await transitionOrderStatusTransactional({
      orderId,
      toStatus,
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      reason,
      paidMethod,
    });
    res.json({ ok: true, order: updated });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transition failed.' });
  }
});

adminRouter.post('/orders/bulk-transition', requireRole('STAFF'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { orderIds, toStatus, reason } = req.body as {
      orderIds: string[];
      toStatus: OrderStatus;
      reason?: string;
    };
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ error: 'Select at least one order.' });
      return;
    }

    const results: Array<{ orderId: string; ok: boolean; error?: string }> = [];
    for (const orderId of orderIds.slice(0, 100)) {
      try {
        await transitionOrderStatusTransactional({
          orderId,
          toStatus,
          actorUid: ctx.uid,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          reason: reason || 'Bulk status update',
        });
        results.push({ orderId, ok: true });
      } catch (err) {
        results.push({
          orderId,
          ok: false,
          error: err instanceof Error ? err.message : 'Rejected',
        });
      }
    }
    res.json({ ok: true, results });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk update failed.' });
  }
});

adminRouter.post('/orders/collect-qr', requireRole('STAFF'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { token, paidMethod } = req.body as { token?: string; paidMethod?: PaidMethod };
    if (!token) {
      res.status(400).json({ error: 'QR token is required.' });
      return;
    }
    const order = await collectByQrTokenTransactional({
      signedToken: token,
      paidMethod: paidMethod || 'CASH',
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
    });
    res.json({ ok: true, order });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'QR collection failed.' });
  }
});

adminRouter.post('/orders/collect-lookup', requireRole('STAFF'), async (req, res) => {
  try {
    const { query, date, meal } = req.body as { query?: string; date?: string; meal?: MealType };
    const clean = (query || '').trim().toUpperCase();
    if (!clean) {
      res.status(400).json({ error: 'Enter a pickup code (e.g. L-014) or student index.' });
      return;
    }
    const targetDate = date || getColomboToday();
    const snap = await adminDb.collection('orders').where('date', '==', targetDate).get();

    const matches = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .filter(
        (o) =>
          (meal ? o.meal === meal : true) &&
          (o.pickupCode.toUpperCase() === clean ||
            o.reference.toUpperCase() === clean ||
            (o.studentIndex && o.studentIndex.toUpperCase() === clean))
      );

    res.json({ orders: matches });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Lookup failed.' });
  }
});

// ==================== SUPER_ADMIN ORDER CORRECTION ====================

adminRouter.post('/orders/:id/correct', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const orderId = String(req.params.id);
    const { toStatus, reason, paidMethod } = req.body as {
      toStatus: OrderStatus;
      reason: string;
      paidMethod?: PaidMethod;
    };
    if (!reason || reason.trim().length < 5) {
      res.status(400).json({ error: 'Mandatory audit reason (min 5 chars) required.' });
      return;
    }
    const updated = await transitionOrderStatusTransactional({
      orderId,
      toStatus,
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      reason,
      paidMethod,
      isSuperAdminCorrection: true,
    });
    res.json({ ok: true, order: updated });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Correction failed.' });
  }
});

// ==================== MANAGER+ ROUTES ====================

adminRouter.get('/categories', requireRole('MANAGER'), async (_req, res) => {
  const snap = await adminDb.collection('foodCategories').orderBy('sortOrder', 'asc').get();
  res.json({ categories: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

adminRouter.post('/categories', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });
      return;
    }
    const ctx = req.authContext!;
    const ref = adminDb.collection('foodCategories').doc();
    const docData = { id: ref.id, ...parsed.data };
    await ref.set(docData);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'CREATE_CATEGORY',
      targetType: 'foodCategory',
      targetId: ref.id,
      after: docData,
    });
    res.status(201).json({ ok: true, category: docData });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create category.' });
  }
});

adminRouter.patch('/categories/:id', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });
      return;
    }
    const ctx = req.authContext!;
    const id = String(req.params.id);
    const ref = adminDb.collection('foodCategories').doc(id);
    const prev = await ref.get();
    await ref.set({ id, ...parsed.data }, { merge: true });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'UPDATE_CATEGORY',
      targetType: 'foodCategory',
      targetId: id,
      before: prev.data() || null,
      after: parsed.data,
    });
    res.json({ ok: true, category: { id, ...parsed.data } });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update category.' });
  }
});

adminRouter.get('/foods', requireRole('MANAGER'), async (_req, res) => {
  const snap = await adminDb.collection('foods').orderBy('name', 'asc').get();
  res.json({ foods: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

adminRouter.post('/foods', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = foodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid food payload.' });
      return;
    }
    const ctx = req.authContext!;
    const now = new Date().toISOString();
    const ref = adminDb.collection('foods').doc();
    const foodDoc: Food = {
      id: ref.id,
      canteenId: DEFAULT_CANTEEN_ID,
      ...parsed.data,
      averageRating: 0,
      reviewCount: 0,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
      createdBy: ctx.uid,
    };
    await ref.set(foodDoc);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'CREATE_FOOD',
      targetType: 'food',
      targetId: ref.id,
      after: foodDoc,
    });
    res.status(201).json({ ok: true, food: foodDoc });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create food.' });
  }
});

adminRouter.patch('/foods/:id', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = foodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid food payload.' });
      return;
    }
    const ctx = req.authContext!;
    const id = String(req.params.id);
    const ref = adminDb.collection('foods').doc(id);
    const prevSnap = await ref.get();
    if (!prevSnap.exists) {
      res.status(404).json({ error: 'Food not found.' });
      return;
    }
    const prev = prevSnap.data() as Food;
    const now = new Date().toISOString();
    const patch = {
      ...parsed.data,
      updatedAt: now,
    };
    await ref.update(patch);

    // Explicitly audit every price or food change
    const priceChanged =
      JSON.stringify(prev.variants.map((v) => ({ id: v.variantId, p: v.priceMinor }))) !==
      JSON.stringify(parsed.data.variants.map((v) => ({ id: v.variantId, p: v.priceMinor })));

    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: priceChanged ? 'UPDATE_FOOD_AND_PRICE' : 'UPDATE_FOOD',
      targetType: 'food',
      targetId: id,
      before: { name: prev.name, variants: prev.variants },
      after: { name: parsed.data.name, variants: parsed.data.variants },
    });

    res.json({ ok: true, food: { ...prev, ...patch } });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update food.' });
  }
});

adminRouter.post('/foods/:id/archive', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = String(req.params.id);
    const { isArchived } = req.body as { isArchived?: boolean };
    const ref = adminDb.collection('foods').doc(id);
    await ref.update({ isArchived: Boolean(isArchived), updatedAt: new Date().toISOString() });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: isArchived ? 'ARCHIVE_FOOD' : 'UNARCHIVE_FOOD',
      targetType: 'food',
      targetId: id,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to archive food.' });
  }
});

adminRouter.get('/menus', requireRole('MANAGER'), async (req, res) => {
  try {
    const date = (req.query.date as string) || getColomboToday();
    const meal = ((req.query.meal as string) || 'LUNCH').toUpperCase() as MealType;
    const menuId = `${date}_${meal}`;
    const [menuSnap, itemsSnap] = await Promise.all([
      adminDb.collection('menus').doc(menuId).get(),
      adminDb.collection('menus').doc(menuId).collection('items').get(),
    ]);
    res.json({
      menu: menuSnap.exists ? { id: menuSnap.id, ...menuSnap.data() } : null,
      items: itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load menu.' });
  }
});

adminRouter.put('/menus', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = menuUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid menu payload.' });
      return;
    }
    const ctx = req.authContext!;
    const { date, meal, isPublished, items } = parsed.data;
    const menuId = `${date}_${meal}`;
    const menuRef = adminDb.collection('menus').doc(menuId);
    const prevMenu = await menuRef.get();
    const now = new Date().toISOString();

    const menuData: Menu = {
      id: menuId,
      canteenId: DEFAULT_CANTEEN_ID,
      date,
      meal,
      isPublished,
      updatedAt: now,
      updatedBy: ctx.uid,
    };

    const existingItemsSnap = await menuRef.collection('items').get();
    const existingReserved = new Map<string, number>();
    existingItemsSnap.docs.forEach((d) => {
      existingReserved.set(d.id, Number(d.data()?.reservedQuantity || 0));
    });

    const batch = adminDb.batch();
    batch.set(menuRef, menuData);

    const incomingIds = new Set(items.map((i) => i.foodId));
    for (const oldDoc of existingItemsSnap.docs) {
      if (!incomingIds.has(oldDoc.id)) {
        batch.delete(oldDoc.ref);
      }
    }

    for (const item of items) {
      const itemRef = menuRef.collection('items').doc(item.foodId);
      const itemDoc: MenuItem = {
        id: item.foodId,
        foodId: item.foodId,
        enabledVariantIds: item.enabledVariantIds,
        priceOverrides: item.priceOverrides || {},
        maxQuantity: item.maxQuantity,
        reservedQuantity: existingReserved.get(item.foodId) || 0,
        isAvailable: item.isAvailable,
      };
      batch.set(itemRef, itemDoc);
    }

    await batch.commit();

    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: isPublished ? 'PUBLISH_MENU' : 'SAVE_MENU_DRAFT',
      targetType: 'menu',
      targetId: menuId,
      before: prevMenu.data() || null,
      after: { isPublished, itemCount: items.length },
    });

    res.json({ ok: true, menu: menuData });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save menu.' });
  }
});

adminRouter.post('/menus/copy', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { sourceDate, targetDate, meal, mode } = req.body as {
      sourceDate: string;
      targetDate: string;
      meal?: MealType;
      mode: 'SINGLE' | 'WEEK';
    };

    const offsets = mode === 'WEEK' ? [0, 1, 2, 3, 4, 5, 6] : [0];
    const mealsToCopy: MealType[] =
      mode === 'WEEK' ? ['BREAKFAST', 'LUNCH', 'DINNER'] : [meal || 'LUNCH'];

    let copiedCount = 0;
    const now = new Date().toISOString();

    for (const offset of offsets) {
      const sDate = addDaysToColomboDate(sourceDate, offset);
      const tDate = addDaysToColomboDate(targetDate, offset);
      for (const m of mealsToCopy) {
        const srcRef = adminDb.collection('menus').doc(`${sDate}_${m}`);
        const srcSnap = await srcRef.get();
        if (!srcSnap.exists) continue;
        const srcItems = await srcRef.collection('items').get();

        const dstId = `${tDate}_${m}`;
        const dstRef = adminDb.collection('menus').doc(dstId);
        const batch = adminDb.batch();
        batch.set(dstRef, {
          id: dstId,
          canteenId: DEFAULT_CANTEEN_ID,
          date: tDate,
          meal: m,
          isPublished: false, // copied as draft for safety
          updatedAt: now,
          updatedBy: ctx.uid,
        });
        for (const itemDoc of srcItems.docs) {
          const item = itemDoc.data() as MenuItem;
          batch.set(dstRef.collection('items').doc(itemDoc.id), {
            ...item,
            reservedQuantity: 0,
          });
        }
        await batch.commit();
        copiedCount += 1;
      }
    }

    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: mode === 'WEEK' ? 'COPY_WEEK_MENU' : 'COPY_DAY_MENU',
      targetType: 'menu',
      targetId: `${sourceDate}->${targetDate}`,
      after: { copiedCount },
    });

    res.json({ ok: true, copiedCount });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Copy menu failed.' });
  }
});

adminRouter.get('/schedules', requireRole('MANAGER'), async (_req, res) => {
  const snap = await adminDb.collection('schedules').get();
  res.json({ schedules: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

adminRouter.post('/schedules', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = scheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule.' });
      return;
    }
    const ctx = req.authContext!;
    const data = parsed.data;
    const id =
      data.id ||
      (data.type === 'DEFAULT' ? `default_${data.meal}` : `override_${data.date}_${data.meal}`);
    const ref = adminDb.collection('schedules').doc(id);
    const prev = await ref.get();
    const docData: Schedule = {
      id,
      canteenId: DEFAULT_CANTEEN_ID,
      ...data,
      updatedAt: new Date().toISOString(),
      updatedBy: ctx.uid,
    };
    await ref.set(docData);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'UPSERT_SCHEDULE',
      targetType: 'schedule',
      targetId: id,
      before: prev.data() || null,
      after: docData,
    });
    res.json({ ok: true, schedule: docData });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save schedule.' });
  }
});

adminRouter.delete('/schedules/:id', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = String(req.params.id);
    if (id.startsWith('default_')) {
      res.status(400).json({ error: 'Default meal schedules cannot be deleted; disable them instead.' });
      return;
    }
    await adminDb.collection('schedules').doc(id).delete();
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'DELETE_SCHEDULE_OVERRIDE',
      targetType: 'schedule',
      targetId: id,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete schedule.' });
  }
});

adminRouter.get('/preparation', requireRole('MANAGER'), async (req, res) => {
  try {
    const date = (req.query.date as string) || getColomboToday();
    const meal = ((req.query.meal as string) || 'LUNCH').toUpperCase() as MealType;
    const report = await getPreparationReport({
      date,
      meal,
      categoryId: req.query.categoryId as string | undefined,
      foodId: req.query.foodId as string | undefined,
      diningMethod: req.query.diningMethod as 'DINE_IN' | 'TAKEAWAY' | 'ALL' | undefined,
      statusFilter: req.query.statusFilter as string | undefined,
    });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute preparation sheet.' });
  }
});

adminRouter.post('/preparation/snapshot', requireRole('MANAGER'), async (req, res) => {
  try {
    const { date, meal } = req.body as { date: string; meal: MealType };
    const snap = await capturePreparationSnapshot(date || getColomboToday(), meal || 'LUNCH');
    res.json({ ok: true, snapshot: snap });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Snapshot capture failed.' });
  }
});

adminRouter.get('/waste', requireRole('MANAGER'), async (req, res) => {
  try {
    const date = req.query.date as string | undefined;
    const snap = date
      ? await adminDb.collection('wasteRecords').where('date', '==', date).get()
      : await adminDb.collection('wasteRecords').orderBy('date', 'desc').limit(200).get();
    res.json({ records: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load waste records.' });
  }
});

adminRouter.post('/waste', requireRole('MANAGER'), async (req, res) => {
  try {
    const parsed = wasteRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid waste record.' });
      return;
    }
    const ctx = req.authContext!;
    const foodSnap = await adminDb.collection('foods').doc(parsed.data.foodId).get();
    const foodName = foodSnap.exists ? (foodSnap.data()?.name as string) : parsed.data.foodId;
    const saved = await saveWasteRecord({
      ...parsed.data,
      foodName,
      recordedBy: ctx.uid,
    });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'RECORD_WASTE',
      targetType: 'wasteRecord',
      targetId: saved.id,
      after: saved,
    });
    res.status(201).json({ ok: true, record: saved });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to record waste.' });
  }
});

adminRouter.get('/students', requireRole('MANAGER'), async (_req, res) => {
  try {
    const [usersSnap, reqSnap] = await Promise.all([
      adminDb.collection('users').where('role', '==', 'STUDENT').limit(500).get(),
      adminDb.collection('academicRequests').where('status', '==', 'PENDING').get(),
    ]);
    res.json({
      students: usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() })),
      academicRequests: reqSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load students.' });
  }
});

adminRouter.patch('/students/:uid/status', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const uid = String(req.params.uid);
    const { status, reason, suspendedUntil } = req.body as {
      status: UserDoc['status'];
      reason?: string;
      suspendedUntil?: string | null;
    };
    const ref = adminDb.collection('users').doc(uid);
    const prevSnap = await ref.get();
    if (!prevSnap.exists) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const prev = prevSnap.data() as UserDoc;
    const now = new Date().toISOString();
    const patch: Partial<UserDoc> = {
      status,
      statusReason: reason || '',
      suspendedUntil: status === 'SUSPENDED' ? suspendedUntil || null : null,
      updatedAt: now,
    };
    if (status === 'APPROVED') {
      patch.approvedAt = now;
      patch.approvedBy = ctx.uid;
    }
    await ref.update(patch);

    await Promise.allSettled([
      writeAuditLog({
        actorUid: ctx.uid,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        action: 'UPDATE_STUDENT_STATUS',
        targetType: 'user',
        targetId: uid,
        before: { status: prev.status },
        after: { status, suspendedUntil },
        reason,
      }),
      createNotification({
        userId: uid,
        title: `Account Status Updated: ${status}`,
        body: reason ? `Reason: ${reason}` : `Your student account status is now ${status}.`,
        type: 'ACCOUNT_STATUS',
        link: status === 'APPROVED' ? '/home' : '/pending',
      }),
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update student.' });
  }
});

adminRouter.post('/students/:uid/clear-strike', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const uid = String(req.params.uid);
    const { orderId, reason } = req.body as { orderId: string; reason: string };
    if (!reason || reason.trim().length < 3) {
      res.status(400).json({ error: 'Reason required to clear strike.' });
      return;
    }
    const ref = adminDb.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const user = snap.data() as UserDoc;
    const now = new Date().toISOString();
    const updatedStrikes = (user.noShowStrikes || []).map((s) =>
      s.orderId === orderId
        ? { ...s, cleared: true, clearedBy: ctx.uid, clearedReason: reason.trim(), clearedAt: now }
        : s
    );

    await ref.update({
      noShowStrikes: updatedStrikes,
      orderingPausedUntil: null,
      updatedAt: now,
    });

    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'CLEAR_NO_SHOW_STRIKE',
      targetType: 'user',
      targetId: uid,
      after: { orderId, reason },
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to clear strike.' });
  }
});

adminRouter.get('/students/:uid/history', requireRole('MANAGER'), async (req, res) => {
  try {
    const uid = String(req.params.uid);
    const snap = await adminDb
      .collection('orders')
      .where('studentId', '==', uid)
      .get();
    const orders = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 100);

    const freqMap = new Map<string, { foodName: string; qty: number }>();
    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      for (const it of o.items) {
        const cur = freqMap.get(it.foodId) || { foodName: it.foodName, qty: 0 };
        cur.qty += it.quantity;
        freqMap.set(it.foodId, cur);
      }
    }
    const frequentFoods = Array.from(freqMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
    res.json({ orders, frequentFoods });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load student history.' });
  }
});

adminRouter.post('/academic-requests/:id/resolve', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const reqId = String(req.params.id);
    const { decision } = req.body as { decision: 'APPROVED' | 'REJECTED' };
    const reqRef = adminDb.collection('academicRequests').doc(reqId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    const r = reqSnap.data() as {
      uid: string;
      requestedDepartmentId: string;
      requestedIndexNumber: string;
    };
    const now = new Date().toISOString();
    if (decision === 'APPROVED') {
      await adminDb.collection('users').doc(r.uid).update({
        departmentId: r.requestedDepartmentId,
        indexNumber: r.requestedIndexNumber,
        normalizedIndex: r.requestedIndexNumber,
        updatedAt: now,
      });
    }
    await reqRef.update({ status: decision, resolvedBy: ctx.uid, resolvedAt: now });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: `ACADEMIC_REQUEST_${decision}`,
      targetType: 'academicRequest',
      targetId: reqId,
      after: r,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to resolve request.' });
  }
});

adminRouter.get('/reviews', requireRole('MANAGER'), async (_req, res) => {
  const snap = await adminDb.collection('reviews').orderBy('createdAt', 'desc').limit(200).get();
  res.json({ reviews: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) })) });
});

adminRouter.post('/reviews/:id/respond', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = String(req.params.id);
    const { response } = req.body as { response: string };
    await adminDb.collection('reviews').doc(id).update({
      managerResponse: response.trim(),
      respondedBy: ctx.uid,
      respondedAt: new Date().toISOString(),
    });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: 'RESPOND_REVIEW',
      targetType: 'review',
      targetId: id,
      after: { response },
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save response.' });
  }
});

adminRouter.post('/reviews/:id/hide', requireRole('MANAGER'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = String(req.params.id);
    const { isHidden, reason } = req.body as { isHidden: boolean; reason?: string };
    if (isHidden && (!reason || reason.trim().length < 3)) {
      res.status(400).json({ error: 'Reason required to hide a review.' });
      return;
    }
    await adminDb.collection('reviews').doc(id).update({
      isHidden: Boolean(isHidden),
      hiddenReason: isHidden ? reason?.trim() : null,
      updatedAt: new Date().toISOString(),
    });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: ctx.role,
      action: isHidden ? 'HIDE_REVIEW' : 'UNHIDE_REVIEW',
      targetType: 'review',
      targetId: id,
      reason,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update review visibility.' });
  }
});

adminRouter.get('/reports', requireRole('MANAGER'), async (req, res) => {
  try {
    const endDate = (req.query.endDate as string) || getColomboToday();
    const startDate = (req.query.startDate as string) || addDaysToColomboDate(endDate, -13);

    const [statsSnap, ordersSnap, wasteSnap] = await Promise.all([
      adminDb
        .collection('dailyStats')
        .where('date', '>=', startDate)
        .where('date', '<=', endDate)
        .get(),
      adminDb
        .collection('orders')
        .where('date', '>=', startDate)
        .where('date', '<=', endDate)
        .get(),
      adminDb
        .collection('wasteRecords')
        .where('date', '>=', startDate)
        .where('date', '<=', endDate)
        .get(),
    ]);

    const dailyStats = statsSnap.docs
      .map((d) => d.data() as DailyStat)
      .sort((a, b) => a.date.localeCompare(b.date));
    const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
    const wasteRecords = wasteSnap.docs.map((d) => d.data() as WasteRecord);

    res.json({ startDate, endDate, dailyStats, orders, wasteRecords });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate reports.' });
  }
});

// ==================== SUPER_ADMIN ROUTES ====================

adminRouter.get('/staff', requireRole('SUPER_ADMIN'), async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('users')
      .where('role', 'in', ['STAFF', 'MANAGER', 'SUPER_ADMIN'])
      .get();
    res.json({ staff: snap.docs.map((d) => ({ uid: d.id, ...d.data() })) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load staff.' });
  }
});

adminRouter.post('/staff/invite', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const parsed = staffInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff invite.' });
      return;
    }
    const ctx = req.authContext!;
    const { email, fullName, role, uid: explicitUid } = parsed.data;

    let targetUid = explicitUid?.trim() || '';
    try {
      let authUser = targetUid ? await adminAuth.getUser(targetUid).catch(() => null) : null;
      if (!authUser) {
        try {
          authUser = await adminAuth.getUserByEmail(email);
        } catch (lookupErr) {
          if (!targetUid) {
            authUser = await adminAuth.createUser({
              email,
              displayName: fullName,
              emailVerified: true,
            });
          } else {
            throw lookupErr;
          }
        }
      }
      if (authUser) {
        targetUid = authUser.uid;
        await adminAuth.setCustomUserClaims(targetUid, { role }).catch(() => {});
      }
    } catch (authErr) {
      if (!targetUid) {
        const msg = authErr instanceof Error ? authErr.message : 'Firebase Auth IAM unavailable';
        res.status(400).json({
          error: `Could not create Auth user automatically (${msg}). Create the Email/Password user in Firebase Console and paste their UID below to grant staff access.`,
        });
        return;
      }
      // If explicit UID was supplied and only Auth Admin IAM failed, proceed with Firestore users/{uid} provisioning
    }

    const now = new Date().toISOString();
    const staffDoc: UserDoc = {
      uid: targetUid,
      fullName,
      displayName: fullName,
      email: email.toLowerCase(),
      role,
      status: 'APPROVED',
      isDisabled: false,
      createdAt: now,
      updatedAt: now,
      approvedAt: now,
      approvedBy: ctx.uid,
    };
    await adminDb.collection('users').doc(targetUid).set(staffDoc, { merge: true });

    let resetLink: string | null = null;
    try {
      resetLink = await adminAuth.generatePasswordResetLink(email);
    } catch {
      // ignore if IAM/emulator or link generation disabled
    }

    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'INVITE_STAFF',
      targetType: 'user',
      targetId: targetUid,
      after: { email, role },
    });

    res.status(201).json({ ok: true, staff: staffDoc, resetLink });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to invite staff.' });
  }
});

adminRouter.patch('/staff/:uid', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const uid = String(req.params.uid);
    const { role, isDisabled } = req.body as { role?: Role; isDisabled?: boolean };
    const ref = adminDb.collection('users').doc(uid);
    const prev = await ref.get();
    if (!prev.exists) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (role) {
      await adminAuth.setCustomUserClaims(uid, { role }).catch(() => {});
      patch.role = role;
    }
    if (typeof isDisabled === 'boolean') {
      await adminAuth.updateUser(uid, { disabled: isDisabled }).catch(() => {});
      patch.isDisabled = isDisabled;
    }
    await ref.update(patch);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'UPDATE_STAFF_ACCOUNT',
      targetType: 'user',
      targetId: uid,
      before: prev.data(),
      after: patch,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update staff account.' });
  }
});

adminRouter.get('/settings', requireRole('SUPER_ADMIN'), async (_req, res) => {
  try {
    const [settings, facSnap, deptSnap] = await Promise.all([
      getGlobalSettings(),
      adminDb.collection('faculties').get(),
      adminDb.collection('departments').get(),
    ]);
    res.json({
      settings,
      faculties: facSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      departments: deptSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load settings.' });
  }
});

adminRouter.patch('/settings', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const parsed = globalSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
      return;
    }
    const ctx = req.authContext!;
    const before = await getGlobalSettings();
    const after = await saveGlobalSettings(parsed.data, ctx.uid);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'UPDATE_GLOBAL_SETTINGS',
      targetType: 'settings',
      targetId: 'global',
      before,
      after,
    });
    res.json({ ok: true, settings: after });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save settings.' });
  }
});

adminRouter.post('/settings/rotate-display-token', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const token = await rotateDisplayToken(ctx.uid);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'ROTATE_DISPLAY_TOKEN',
      targetType: 'settings',
      targetId: 'displayToken',
      after: { token },
    });
    res.json({ ok: true, displayToken: token });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to rotate display token.' });
  }
});

adminRouter.post('/settings/seed-defaults', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    await seedPilotCoreConfig(ctx.uid);
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'SEED_PILOT_DEFAULTS',
      targetType: 'settings',
      targetId: 'core',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to initialize defaults.' });
  }
});

adminRouter.post('/faculties', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { id, name, code, indexPattern, isActive } = req.body as {
      id: string;
      name: string;
      code: string;
      indexPattern: string;
      isActive: boolean;
    };
    await adminDb.collection('faculties').doc(id).set({ id, name, code, indexPattern, isActive }, { merge: true });
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'UPSERT_FACULTY',
      targetType: 'faculty',
      targetId: id,
      after: { name, code, indexPattern, isActive },
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save faculty.' });
  }
});

adminRouter.post('/departments', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { id, facultyId, name, code, isActive } = req.body as {
      id: string;
      facultyId: string;
      name: string;
      code: string;
      isActive: boolean;
    };
    const docId = id || code.toLowerCase().replace(/[^a-z0-9]/g, '');
    await adminDb.collection('departments').doc(docId).set(
      { id: docId, facultyId: facultyId || 'fot', name, code, isActive },
      { merge: true }
    );
    await writeAuditLog({
      actorUid: ctx.uid,
      actorEmail: ctx.email,
      actorRole: 'SUPER_ADMIN',
      action: 'UPSERT_DEPARTMENT',
      targetType: 'department',
      targetId: docId,
      after: { name, code, isActive },
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save department.' });
  }
});

adminRouter.get('/audit', requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const targetType = req.query.targetType as string | undefined;
    const snap = targetType
      ? await adminDb.collection('auditLogs').where('targetType', '==', targetType).get()
      : await adminDb.collection('auditLogs').orderBy('createdAt', 'desc').limit(150).get();
    const logs = snap.docs
      .map((d) => d.data() as { createdAt?: string })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 150);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load audit logs.' });
  }
});
