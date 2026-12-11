import { Router } from 'express';
import { adminDb, isPermissionOrCredError } from '../firebaseAdmin.ts';
import {
  evaluateMealWindow,
  generatePickupSlots,
  getColomboToday,
  resolveScheduleForDateMeal,
} from '../../shared/timeAndSlots.ts';
import type {
  Food,
  FoodCategory,
  MealType,
  Menu,
  MenuItem,
  ResolvedMenuItem,
  Review,
  Schedule,
} from '../../shared/types.ts';
import { getGlobalSettings, seedPilotCoreConfig } from '../services/settingsService.ts';

export const publicRouter = Router();

publicRouter.get('/health', async (_req, res) => {
  let adminFirestoreReady = false;
  let adminError: string | null = null;
  try {
    await adminDb.collection('settings').doc('public').get();
    adminFirestoreReady = true;
  } catch (err) {
    adminError = isPermissionOrCredError(err)
      ? 'Admin SDK lacks IAM/service-account permissions on unicanteen-83bc5.'
      : err instanceof Error
      ? err.message
      : 'Unknown error';
  }
  res.json({
    ok: true,
    serverTimeUtc: new Date().toISOString(),
    colomboToday: getColomboToday(),
    adminFirestoreReady,
    adminError,
  });
});

publicRouter.get('/bootstrap', async (_req, res) => {
  try {
    let [facSnap, deptSnap, catSnap, schedSnap, settings] = await Promise.all([
      adminDb.collection('faculties').where('isActive', '==', true).get(),
      adminDb.collection('departments').where('isActive', '==', true).get(),
      adminDb.collection('foodCategories').where('isActive', '==', true).get(),
      adminDb.collection('schedules').get(),
      getGlobalSettings(),
    ]);

    if (deptSnap.empty && schedSnap.empty) {
      await seedPilotCoreConfig('system-auto-bootstrap');
      [facSnap, deptSnap, catSnap, schedSnap, settings] = await Promise.all([
        adminDb.collection('faculties').where('isActive', '==', true).get(),
        adminDb.collection('departments').where('isActive', '==', true).get(),
        adminDb.collection('foodCategories').where('isActive', '==', true).get(),
        adminDb.collection('schedules').get(),
        getGlobalSettings(),
      ]);
    }

    const categories = catSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FoodCategory, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    res.json({
      serverTimeUtc: new Date().toISOString(),
      colomboToday: getColomboToday(),
      faculties: facSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      departments: deptSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      categories,
      schedules: schedSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      publicSettings: {
        closingSoonMinutes: settings.closingSoonMinutes,
        maxQtyPerItem: settings.maxQtyPerItem,
        maxActiveOrdersPerMeal: settings.maxActiveOrdersPerMeal,
        noShowGraceMinutes: settings.noShowGraceMinutes,
        noShowStrikeLimit: settings.noShowStrikeLimit,
        noShowWindowDays: settings.noShowWindowDays,
        noShowPauseDays: settings.noShowPauseDays,
        announcementBanner: settings.announcementBanner,
        announcementEnabled: settings.announcementEnabled,
      },
    });
  } catch (err) {
    res.status(isPermissionOrCredError(err) ? 503 : 500).json({
      error: isPermissionOrCredError(err)
        ? 'Firebase Admin permissions are pending configuration.'
        : 'Failed to load public canteen configuration.',
    });
  }
});

publicRouter.get('/menu', async (req, res) => {
  try {
    const date = (req.query.date as string) || getColomboToday();
    const meal = ((req.query.meal as string) || 'LUNCH').toUpperCase() as MealType;
    const menuId = `${date}_${meal}`;

    const [menuSnap, itemsSnap, foodsSnap, schedSnap, slotSnap, settings] = await Promise.all([
      adminDb.collection('menus').doc(menuId).get(),
      adminDb.collection('menus').doc(menuId).collection('items').get(),
      adminDb.collection('foods').where('isArchived', '==', false).get(),
      adminDb.collection('schedules').where('meal', '==', meal).get(),
      adminDb.collection('slotCounters').where('date', '==', date).get(),
      getGlobalSettings(),
    ]);

    const menu: Menu | null = menuSnap.exists
      ? { id: menuSnap.id, ...(menuSnap.data() as Omit<Menu, 'id'>) }
      : null;

    const foodsMap = new Map<string, Food>();
    foodsSnap.docs.forEach((d) => {
      foodsMap.set(d.id, { id: d.id, ...(d.data() as Omit<Food, 'id'>) });
    });

    const resolvedItems: ResolvedMenuItem[] = [];
    if (menu?.isPublished) {
      for (const itemDoc of itemsSnap.docs) {
        const mItem = { id: itemDoc.id, ...(itemDoc.data() as Omit<MenuItem, 'id'>) };
        const food = foodsMap.get(mItem.foodId);
        if (!food) continue;

        const activeVariants = food.variants
          .filter((v) => v.isActive && mItem.enabledVariantIds.includes(v.variantId))
          .map((v) => ({
            ...v,
            priceMinor:
              mItem.priceOverrides && typeof mItem.priceOverrides[v.variantId] === 'number'
                ? mItem.priceOverrides[v.variantId]
                : v.priceMinor,
          }));

        if (activeVariants.length === 0) continue;
        resolvedItems.push({
          ...mItem,
          food,
          variants: activeVariants,
        });
      }
    }

    const schedules = schedSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Schedule, 'id'>),
    }));
    const schedule = resolveScheduleForDateMeal(schedules, date, meal);
    const windowEval = evaluateMealWindow(
      schedule,
      date,
      Boolean(menu?.isPublished),
      settings.closingSoonMinutes,
      new Date()
    );

    const slotCounts: Record<string, number> = {};
    slotSnap.docs.forEach((d) => {
      const data = d.data() as { meal?: MealType; slotStart: string; booked: number };
      if (data.meal === meal && data.slotStart) slotCounts[data.slotStart] = data.booked || 0;
    });

    const slots = schedule ? generatePickupSlots(schedule, slotCounts) : [];

    res.json({
      serverTimeUtc: new Date().toISOString(),
      date,
      meal,
      menu,
      items: resolvedItems,
      schedule,
      window: {
        state: windowEval.state,
        opensAtUtc: windowEval.opensAtUtc?.toISOString() ?? null,
        closesAtUtc: windowEval.closesAtUtc?.toISOString() ?? null,
        cancelDeadlineUtc: windowEval.cancelDeadlineUtc?.toISOString() ?? null,
        collectionStartUtc: windowEval.collectionStartUtc?.toISOString() ?? null,
        collectionEndUtc: windowEval.collectionEndUtc?.toISOString() ?? null,
      },
      slots,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load menu.' });
  }
});

publicRouter.get('/foods/:foodId/reviews', async (req, res) => {
  try {
    const foodId = req.params.foodId;
    const snap = await adminDb
      .collection('reviews')
      .where('foodId', '==', foodId)
      .get();

    const reviews: Review[] = snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Review, 'id'>),
      }))
      .filter((r) => !r.isHidden)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 50);
    res.json({ reviews });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reviews.' });
  }
});

publicRouter.get('/display/:token', async (req, res) => {
  try {
    const token = req.params.token;
    const docSnap = await adminDb.collection('displayBoards').doc(token).get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Display board token is invalid or has been rotated.' });
      return;
    }
    // Strictly returns ONLY sanitized pickup codes — zero student PII
    const data = docSnap.data() as {
      date: string;
      meal: MealType;
      preparingCodes: string[];
      readyCodes: string[];
      updatedAt: string;
    };
    res.json({
      date: data.date,
      meal: data.meal,
      preparingCodes: data.preparingCodes || [],
      readyCodes: data.readyCodes || [],
      updatedAt: data.updatedAt,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load display board.' });
  }
});
