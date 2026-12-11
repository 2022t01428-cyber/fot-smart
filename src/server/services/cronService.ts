import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebaseAdmin.ts';
import {
  addDaysToColomboDate,
  evaluateMealWindow,
  getColomboToday,
  resolveScheduleForDateMeal,
} from '../../shared/timeAndSlots.ts';
import type { MealType, Order, Schedule, UserDoc } from '../../shared/types.ts';
import { getGlobalSettings } from './settingsService.ts';
import { transitionOrderStatusTransactional } from './orderService.ts';
import { capturePreparationSnapshot } from './prepAndWasteService.ts';
import { createNotification } from './notificationService.ts';

const MEALS: MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER'];

export async function runPreparationSnapshotsJob(): Promise<{ captured: string[] }> {
  const now = new Date();
  const today = getColomboToday(now);
  const tomorrow = addDaysToColomboDate(today, 1);
  const settings = await getGlobalSettings();

  const schedSnap = await adminDb.collection('schedules').get();
  const schedules = schedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }));
  const captured: string[] = [];

  for (const dateStr of [today, tomorrow]) {
    for (const meal of MEALS) {
      const sched = resolveScheduleForDateMeal(schedules, dateStr, meal);
      if (!sched || !sched.isEnabled) continue;
      const win = evaluateMealWindow(sched, dateStr, true, settings.closingSoonMinutes, now);
      if (win.closesAtUtc && now.getTime() >= win.closesAtUtc.getTime()) {
        const snapId = `${dateStr}_${meal}`;
        const existing = await adminDb.collection('preparationSnapshots').doc(snapId).get();
        if (!existing.exists) {
          await capturePreparationSnapshot(dateStr, meal);
          captured.push(snapId);
        }
      }
    }
  }

  return { captured };
}

export async function runNoShowProcessingJob(): Promise<{ markedNoShow: number; pausedStudents: number }> {
  const now = new Date();
  const today = getColomboToday(now);
  const yesterday = addDaysToColomboDate(today, -1);
  const settings = await getGlobalSettings();

  const schedSnap = await adminDb.collection('schedules').get();
  const schedules = schedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }));

  let markedNoShow = 0;
  let pausedStudents = 0;

  for (const dateStr of [yesterday, today]) {
    for (const meal of MEALS) {
      const sched = resolveScheduleForDateMeal(schedules, dateStr, meal);
      if (!sched) continue;
      const win = evaluateMealWindow(sched, dateStr, true, settings.closingSoonMinutes, now);
      if (!win.collectionEndUtc) continue;

      const deadlineMs = win.collectionEndUtc.getTime() + settings.noShowGraceMinutes * 60_000;
      if (now.getTime() < deadlineMs) continue;

      const ordersSnap = await adminDb
        .collection('orders')
        .where('date', '==', dateStr)
        .get();

      for (const docSnap of ordersSnap.docs) {
        const order = { id: docSnap.id, ...(docSnap.data() as Omit<Order, 'id'>) };
        if (order.meal !== meal) continue;
        if (order.status !== 'CONFIRMED' && order.status !== 'PREPARING' && order.status !== 'READY') {
          continue;
        }

        // Transition idempotently to NO_SHOW
        await transitionOrderStatusTransactional({
          orderId: order.id,
          toStatus: 'NO_SHOW',
          actorUid: 'system-cron',
          actorEmail: 'cron@system',
          actorRole: 'SYSTEM',
          reason: `Uncollected after ${settings.noShowGraceMinutes}-minute grace period`,
        });
        markedNoShow += 1;

        // Add strike idempotently (check orderId not already in noShowStrikes)
        const userRef = adminDb.collection('users').doc(order.studentId);
        let didPause = false;
        await adminDb.runTransaction(async (tx) => {
          const uSnap = await tx.get(userRef);
          if (!uSnap.exists) return;
          const userData = uSnap.data() as UserDoc;
          const strikes = Array.isArray(userData.noShowStrikes) ? [...userData.noShowStrikes] : [];
          if (strikes.some((s) => s.orderId === order.id)) {
            return; // Already recorded
          }
          const nowIso = now.toISOString();
          strikes.push({
            orderId: order.id,
            reference: order.reference,
            at: nowIso,
            cleared: false,
          });

          const windowCutoffMs = now.getTime() - settings.noShowWindowDays * 86400_000;
          const activeRecentCount = strikes.filter(
            (s) => !s.cleared && new Date(s.at).getTime() >= windowCutoffMs
          ).length;

          const updatePayload: Record<string, unknown> = {
            noShowStrikes: strikes,
            updatedAt: nowIso,
          };

          if (activeRecentCount >= settings.noShowStrikeLimit) {
            const pauseUntil = new Date(
              now.getTime() + settings.noShowPauseDays * 86400_000
            ).toISOString();
            updatePayload.orderingPausedUntil = pauseUntil;
            didPause = true;
          }

          tx.update(userRef, updatePayload);
        });

        if (didPause) {
          pausedStudents += 1;
        }

        await createNotification({
          userId: order.studentId,
          title: `No-Show Strike Recorded (${order.pickupCode})`,
          body: didPause
            ? `Order ${order.reference} was not collected. You have reached ${settings.noShowStrikeLimit} strikes in ${settings.noShowWindowDays} days; ordering is paused for ${settings.noShowPauseDays} days.`
            : `Order ${order.reference} was marked as No-Show and a strike was added to your profile.`,
          type: 'NO_SHOW_STRIKE',
          link: '/profile',
        });
      }
    }
  }

  return { markedNoShow, pausedStudents };
}

export async function runNightlyMaintenanceJob(): Promise<{ rebuiltDates: number; cleanedKeys: number }> {
  const today = getColomboToday();
  const startDate = addDaysToColomboDate(today, -7);

  const ordersSnap = await adminDb
    .collection('orders')
    .where('date', '>=', startDate)
    .get();

  const byDate = new Map<string, Order[]>();
  for (const d of ordersSnap.docs) {
    const o = { id: d.id, ...(d.data() as Omit<Order, 'id'>) };
    const list = byDate.get(o.date) || [];
    list.push(o);
    byDate.set(o.date, list);
  }

  const nowIso = new Date().toISOString();
  for (const [dateStr, orders] of byDate.entries()) {
    const stat = {
      date: dateStr,
      totalOrders: orders.length,
      collectedOrders: 0,
      cancelledOrders: 0,
      noShowOrders: 0,
      orderedValueMinor: 0,
      collectedPaidValueMinor: 0,
      cashPaidMinor: 0,
      lankaQrPaidMinor: 0,
      byMeal: {
        BREAKFAST: { orders: 0, collected: 0, orderedMinor: 0, paidMinor: 0 },
        LUNCH: { orders: 0, collected: 0, orderedMinor: 0, paidMinor: 0 },
        DINNER: { orders: 0, collected: 0, orderedMinor: 0, paidMinor: 0 },
      },
      updatedAt: nowIso,
    };

    for (const o of orders) {
      if (o.status !== 'CANCELLED') {
        stat.orderedValueMinor += o.totalMinor;
        stat.byMeal[o.meal].orderedMinor += o.totalMinor;
      }
      stat.byMeal[o.meal].orders += 1;

      if (o.status === 'COLLECTED') {
        stat.collectedOrders += 1;
        stat.byMeal[o.meal].collected += 1;
        if (o.paymentStatus === 'PAID') {
          stat.collectedPaidValueMinor += o.totalMinor;
          stat.byMeal[o.meal].paidMinor += o.totalMinor;
          if (o.paidMethod === 'LANKAQR') stat.lankaQrPaidMinor += o.totalMinor;
          else stat.cashPaidMinor += o.totalMinor;
        }
      } else if (o.status === 'CANCELLED') {
        stat.cancelledOrders += 1;
      } else if (o.status === 'NO_SHOW') {
        stat.noShowOrders += 1;
      }
    }

    await adminDb.collection('dailyStats').doc(dateStr).set(stat);
  }

  // Clean expired idempotency keys & used collection tokens older than 14 days
  const cutoffIso = new Date(Date.now() - 14 * 86400_000).toISOString();
  let cleanedKeys = 0;

  for (const colName of ['idempotencyKeys', 'collectionTokens']) {
    const oldSnap = await adminDb
      .collection(colName)
      .where('createdAt', '<', cutoffIso)
      .limit(200)
      .get();
    if (!oldSnap.empty) {
      const batch = adminDb.batch();
      oldSnap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
        cleanedKeys += 1;
      });
      await batch.commit();
    }
  }

  void FieldValue;
  return { rebuiltDates: byDate.size, cleanedKeys };
}
