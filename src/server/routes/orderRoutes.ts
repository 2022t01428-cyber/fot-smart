import { Router } from 'express';
import { adminDb } from '../firebaseAdmin.ts';
import { rateLimit, requireAuth, requireStudent } from '../middleware/security.ts';
import { checkoutSchema, reviewSchema } from '../../shared/validation.ts';
import {
  OrderValidationError,
  createOrderTransactional,
  transitionOrderStatusTransactional,
} from '../services/orderService.ts';
import type { Food, Order, Review } from '../../shared/types.ts';

export const orderRouter = Router();

orderRouter.post(
  '/orders',
  requireStudent,
  rateLimit('checkout', 15, 60_000),
  async (req, res) => {
    try {
      const parsed = checkoutSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid checkout payload.' });
        return;
      }

      const student = req.authContext!.userDoc!;
      const result = await createOrderTransactional({
        student,
        ...parsed.data,
      });

      res.status(result.replayed ? 200 : 201).json({
        ok: true,
        replayed: result.replayed,
        order: result.order,
      });
    } catch (err) {
      if (err instanceof OrderValidationError) {
        res.status(err.statusCode).json({ error: err.message, details: err.details });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to place order.' });
    }
  }
);

orderRouter.get('/orders/mine', requireAuth, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const snap = await adminDb
      .collection('orders')
      .where('studentId', '==', uid)
      .get();

    const orders = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 100);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load orders.' });
  }
});

orderRouter.get('/orders/:id', requireAuth, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const orderId = String(req.params.id);
    const orderSnap = await adminDb.collection('orders').doc(orderId).get();
    if (!orderSnap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = { id: orderSnap.id, ...(orderSnap.data() as Omit<Order, 'id'>) };
    const isStaff = ctx.role === 'STAFF' || ctx.role === 'MANAGER' || ctx.role === 'SUPER_ADMIN';
    if (!isStaff && order.studentId !== ctx.uid) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const histSnap = await orderSnap.ref.collection('statusHistory').orderBy('at', 'asc').get();
    const statusHistory = histSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ order, statusHistory });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load order.' });
  }
});

orderRouter.post(
  '/orders/:id/cancel',
  requireAuth,
  rateLimit('cancel_order', 15, 60_000),
  async (req, res) => {
    try {
      const ctx = req.authContext!;
      const orderId = String(req.params.id);
      const { reason } = req.body as { reason?: string };

      const updated = await transitionOrderStatusTransactional({
        orderId,
        toStatus: 'CANCELLED',
        actorUid: ctx.uid,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        reason,
      });

      res.json({ ok: true, order: updated });
    } catch (err) {
      if (err instanceof OrderValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to cancel order.' });
    }
  }
);

orderRouter.get('/reviews/mine', requireAuth, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const snap = await adminDb
      .collection('reviews')
      .where('studentId', '==', uid)
      .get();
    const reviews = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 100);
    res.json({ reviews });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reviews.' });
  }
});

orderRouter.post(
  '/reviews',
  requireStudent,
  rateLimit('reviews', 15, 60_000),
  async (req, res) => {
    try {
      const parsed = reviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review.' });
        return;
      }

      const student = req.authContext!.userDoc!;
      const { foodId, orderId, orderItemIndex, rating, comment } = parsed.data;
      const reviewId = `${orderId}_${orderItemIndex}`;
      const nowIso = new Date().toISOString();

      let savedReview: Review | null = null;

      await adminDb.runTransaction(async (tx) => {
        const orderRef = adminDb.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new OrderValidationError('Order not found.', 404);
        }
        const order = orderSnap.data() as Order;
        if (order.studentId !== student.uid) {
          throw new OrderValidationError('You can only review your own collected orders.', 403);
        }
        if (order.status !== 'COLLECTED') {
          throw new OrderValidationError('Only collected orders can be reviewed.', 400);
        }
        const item = order.items[orderItemIndex];
        if (!item || item.foodId !== foodId) {
          throw new OrderValidationError('Order item does not match this food.', 400);
        }

        const reviewRef = adminDb.collection('reviews').doc(reviewId);
        const existingReview = await tx.get(reviewRef);
        if (existingReview.exists) {
          throw new OrderValidationError('You have already reviewed this order item.', 409);
        }

        const foodRef = adminDb.collection('foods').doc(foodId);
        const foodSnap = await tx.get(foodRef);
        if (!foodSnap.exists) {
          throw new OrderValidationError('Food item not found.', 404);
        }
        const food = foodSnap.data() as Food;
        const oldCount = food.reviewCount || 0;
        const oldAvg = food.averageRating || 0;
        const newCount = oldCount + 1;
        const newAvg = Number(((oldAvg * oldCount + rating) / newCount).toFixed(2));

        const reviewDoc: Review = {
          id: reviewId,
          foodId,
          foodName: item.foodName,
          orderId,
          orderItemIndex,
          studentId: student.uid,
          authorDisplayName: student.displayName,
          rating,
          comment: comment.trim(),
          isHidden: false,
          hiddenReason: null,
          managerResponse: null,
          respondedBy: null,
          respondedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        tx.set(reviewRef, reviewDoc);
        tx.update(foodRef, {
          reviewCount: newCount,
          averageRating: newAvg,
          updatedAt: nowIso,
        });
        savedReview = reviewDoc;
      });

      res.status(201).json({ ok: true, review: savedReview });
    } catch (err) {
      if (err instanceof OrderValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save review.' });
    }
  }
);

orderRouter.patch('/reviews/:id', requireStudent, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const reviewId = String(req.params.id);
    const { rating, comment } = req.body as { rating?: number; comment?: string };
    if (typeof rating !== 'number' || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let updated: Review | null = null;

    await adminDb.runTransaction(async (tx) => {
      const reviewRef = adminDb.collection('reviews').doc(reviewId);
      const revSnap = await tx.get(reviewRef);
      if (!revSnap.exists) throw new OrderValidationError('Review not found.', 404);
      const rev = revSnap.data() as Review;
      if (rev.studentId !== uid) throw new OrderValidationError('Cannot edit another student review.', 403);

      const foodRef = adminDb.collection('foods').doc(rev.foodId);
      const foodSnap = await tx.get(foodRef);
      if (foodSnap.exists) {
        const food = foodSnap.data() as Food;
        const count = Math.max(1, food.reviewCount || 1);
        const sum = (food.averageRating || 0) * count - rev.rating + rating;
        tx.update(foodRef, {
          averageRating: Number((sum / count).toFixed(2)),
          updatedAt: nowIso,
        });
      }

      const patch = {
        rating,
        comment: typeof comment === 'string' ? comment.trim() : rev.comment,
        updatedAt: nowIso,
      };
      tx.update(reviewRef, patch);
      updated = { ...rev, ...patch };
    });

    res.json({ ok: true, review: updated });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update review.' });
  }
});

orderRouter.delete('/reviews/:id', requireStudent, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const reviewId = String(req.params.id);
    const nowIso = new Date().toISOString();

    await adminDb.runTransaction(async (tx) => {
      const reviewRef = adminDb.collection('reviews').doc(reviewId);
      const revSnap = await tx.get(reviewRef);
      if (!revSnap.exists) throw new OrderValidationError('Review not found.', 404);
      const rev = revSnap.data() as Review;
      if (rev.studentId !== uid) throw new OrderValidationError('Cannot delete another student review.', 403);

      const foodRef = adminDb.collection('foods').doc(rev.foodId);
      const foodSnap = await tx.get(foodRef);
      if (foodSnap.exists) {
        const food = foodSnap.data() as Food;
        const oldCount = food.reviewCount || 1;
        const newCount = Math.max(0, oldCount - 1);
        const newAvg =
          newCount === 0
            ? 0
            : Number((((food.averageRating || 0) * oldCount - rev.rating) / newCount).toFixed(2));
        tx.update(foodRef, {
          reviewCount: newCount,
          averageRating: newAvg,
          updatedAt: nowIso,
        });
      }
      tx.delete(reviewRef);
    });

    res.json({ ok: true });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete review.' });
  }
});

orderRouter.get('/notifications', requireAuth, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const snap = await adminDb
      .collection('notifications')
      .where('userId', '==', uid)
      .get();
    const notifications = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as { createdAt?: string }) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 50);
    res.json({ notifications });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load notifications.' });
  }
});

orderRouter.post('/notifications/mark-read', requireAuth, async (req, res) => {
  try {
    const uid = req.authContext!.uid;
    const { notificationId } = req.body as { notificationId?: string };
    const nowIso = new Date().toISOString();

    if (notificationId) {
      const ref = adminDb.collection('notifications').doc(notificationId);
      const snap = await ref.get();
      if (snap.exists && snap.data()?.userId === uid) {
        await ref.update({ isRead: true, readAt: nowIso });
      }
    } else {
      const userNotifs = await adminDb
        .collection('notifications')
        .where('userId', '==', uid)
        .get();
      const unreadDocs = userNotifs.docs.filter((d) => d.data()?.isRead === false).slice(0, 400);
      if (unreadDocs.length > 0) {
        const batch = adminDb.batch();
        unreadDocs.forEach((d) => batch.update(d.ref, { isRead: true, readAt: nowIso }));
        await batch.commit();
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to mark read.' });
  }
});
