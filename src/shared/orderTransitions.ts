import type { OrderStatus, Role } from './types.ts';

export const FINAL_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'COLLECTED',
  'CANCELLED',
  'NO_SHOW',
]);

export const STUDENT_CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PLACED',
  'CONFIRMED',
]);

export const COMMITTED_DEMAND_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CONFIRMED',
  'PREPARING',
  'READY',
  'COLLECTED',
  'NO_SHOW',
]);

export const PROVISIONAL_DEMAND_STATUSES: ReadonlySet<OrderStatus> = new Set(['PLACED']);

export const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'READY', 'CANCELLED', 'NO_SHOW'],
  PREPARING: ['READY', 'CANCELLED', 'NO_SHOW'],
  READY: ['COLLECTED', 'CANCELLED', 'NO_SHOW'],
  COLLECTED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export function isFinalOrderStatus(status: OrderStatus): boolean {
  return FINAL_ORDER_STATUSES.has(status);
}

export function canTransitionOrder(
  from: OrderStatus,
  to: OrderStatus,
  actorRole: Role | 'SYSTEM',
  options?: { isSuperAdminCorrection?: boolean; beforeCancelDeadline?: boolean }
): { allowed: boolean; reason?: string } {
  if (from === to) {
    return { allowed: false, reason: `Order is already in ${to} state.` };
  }

  if (options?.isSuperAdminCorrection && actorRole === 'SUPER_ADMIN') {
    return { allowed: true };
  }

  if (isFinalOrderStatus(from)) {
    return { allowed: false, reason: `Final order status ${from} cannot be modified.` };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[from] || [];
  if (!allowedTargets.includes(to)) {
    return { allowed: false, reason: `Transition from ${from} to ${to} is not permitted.` };
  }

  if (actorRole === 'STUDENT') {
    if (to !== 'CANCELLED') {
      return { allowed: false, reason: 'Students may only cancel their own orders.' };
    }
    if (!STUDENT_CANCELLABLE_STATUSES.has(from)) {
      return {
        allowed: false,
        reason: `Orders in ${from} status can no longer be cancelled by students.`,
      };
    }
    if (options?.beforeCancelDeadline === false) {
      return {
        allowed: false,
        reason: 'Cancellation deadline has passed. Please contact canteen staff.',
      };
    }
    return { allowed: true };
  }

  if (to === 'NO_SHOW' && actorRole !== 'SYSTEM' && actorRole !== 'MANAGER' && actorRole !== 'SUPER_ADMIN') {
    return { allowed: false, reason: 'Only automated no-show processing or managers can mark NO_SHOW.' };
  }

  return { allowed: true };
}
