import { describe, expect, it } from 'vitest';
import {
  buildDisplayName,
  DEFAULT_FOT_INDEX_PATTERN,
  isValidStudentEmail,
  normalizeIndexNumber,
} from '../src/shared/validation.ts';
import {
  calculateItemTotals,
  computePreparationRows,
  computeWastePercentages,
  formatLkr,
  sumMeasurementsByUnit,
} from '../src/shared/pricingAndUnits.ts';
import { canTransitionOrder } from '../src/shared/orderTransitions.ts';
import {
  colomboDateTimeToUtcDate,
  evaluateMealWindow,
  generatePickupSlots,
  getDefaultMealForColomboNow,
  resolveScheduleForDateMeal,
} from '../src/shared/timeAndSlots.ts';
import type { Order, Schedule } from '../src/shared/types.ts';

describe('University identity and validation', () => {
  it('accepts valid @stu.cmb.ac.lk emails and rejects lookalike domains', () => {
    expect(isValidStudentEmail('2022t01428@stu.cmb.ac.lk')).toBe(true);
    expect(isValidStudentEmail('  STUDENT@STU.CMB.AC.LK ')).toBe(true);
    expect(isValidStudentEmail('student@gmail.com')).toBe(false);
    expect(isValidStudentEmail('student@stu.cmb.ac.lk.evil.com')).toBe(false);
    expect(isValidStudentEmail('@stu.cmb.ac.lk')).toBe(false);
    expect(isValidStudentEmail('')).toBe(false);
  });

  it('normalizes FoT index numbers and validates against ^\\d{4}T\\d{5}$', () => {
    const regex = new RegExp(DEFAULT_FOT_INDEX_PATTERN);
    expect(normalizeIndexNumber(' 2022t01428 ')).toBe('2022T01428');
    expect(regex.test(normalizeIndexNumber('2022t01428'))).toBe(true);
    expect(regex.test('2022S01428')).toBe(false);
    expect(regex.test('22T01428')).toBe(false);
  });

  it('builds privacy-preserving public review display names', () => {
    expect(buildDisplayName('Nimal Perera')).toBe('Nimal P.');
    expect(buildDisplayName('Kasun Bandara Jayawardena')).toBe('Kasun J.');
    expect(buildDisplayName('Single')).toBe('Single');
  });
});

describe('Pricing and unit-separated kitchen totals', () => {
  it('calculates integer cents totals accurately', () => {
    const totals = calculateItemTotals(35000, 350, 3);
    expect(totals.subtotalMinor).toBe(105000);
    expect(totals.measuredTotal).toBe(1050);
    expect(formatLkr(105000)).toContain('1,050.00');
  });

  it('never mixes weight (g), volume (ml), pieces, and servings', () => {
    const sums = sumMeasurementsByUnit([
      { unit: 'g', measuredTotal: 700 },
      { unit: 'g', measuredTotal: 450 },
      { unit: 'ml', measuredTotal: 500 },
      { unit: 'piece', measuredTotal: 6 },
      { unit: 'serving', measuredTotal: 4 },
    ]);
    expect(sums.weightGrams).toBe(1150);
    expect(sums.volumeMl).toBe(500);
    expect(sums.pieces).toBe(6);
    expect(sums.servings).toBe(4);
  });

  it('separates provisional, committed, and cancelled demand in prep sheets', () => {
    const baseOrder = (id: string, status: Order['status'], diningMethod: Order['diningMethod']): Order => ({
      id,
      reference: `SC-${id}`,
      pickupCode: `L-${id}`,
      canteenId: 'fot-main-canteen',
      studentId: 'u1',
      facultyId: 'fot',
      departmentId: 'ict',
      date: '2026-12-10',
      meal: 'LUNCH',
      pickupSlotStart: '12:00',
      pickupSlotEnd: '12:15',
      diningMethod,
      items: [
        {
          foodId: 'rice-chicken',
          menuItemId: 'rice-chicken',
          foodName: 'Chicken Rice',
          categoryId: 'rice',
          variantId: 'reg',
          variantName: 'Regular',
          unit: 'g',
          amount: 400,
          quantity: 2,
          unitPriceMinor: 38000,
          subtotalMinor: 76000,
          measuredTotal: 800,
        },
      ],
      totalItems: 2,
      totalMinor: 76000,
      currency: 'LKR',
      status,
      paymentMethod: 'PAY_AT_COUNTER',
      paymentStatus: 'UNPAID',
      inventoryReleased: false,
      createdAt: '2026-12-10T03:00:00.000Z',
      updatedAt: '2026-12-10T03:00:00.000Z',
    });

    const prep = computePreparationRows([
      baseOrder('1', 'CONFIRMED', 'DINE_IN'),
      baseOrder('2', 'READY', 'TAKEAWAY'),
      baseOrder('3', 'PLACED', 'DINE_IN'),
      baseOrder('4', 'CANCELLED', 'TAKEAWAY'),
    ]);

    expect(prep.committedOrderCount).toBe(2);
    expect(prep.provisionalOrderCount).toBe(1);
    expect(prep.cancelledOrderCount).toBe(1);
    expect(prep.rows[0].committedPortions).toBe(4);
    expect(prep.rows[0].provisionalPortions).toBe(2);
    expect(prep.rows[0].dineInPortions).toBe(2);
    expect(prep.rows[0].takeawayPortions).toBe(2);
    expect(prep.rows[0].committedMeasuredTotal).toBe(1600);
    expect(prep.takeawayBoxesByFood[0].takeawayContainers).toBe(2);
  });

  it('calculates waste percentages safely and handles zero prepared quantity', () => {
    expect(computeWastePercentages(100, 15, 5)).toEqual({
      leftoverPercent: 15,
      wastePercent: 5,
    });
    expect(computeWastePercentages(0, 5, 5)).toEqual({
      leftoverPercent: null,
      wastePercent: null,
    });
  });
});

describe('Order state machine and role permissions', () => {
  it('allows valid staff workflow transitions and blocks final-state mutations', () => {
    expect(canTransitionOrder('PLACED', 'CONFIRMED', 'STAFF').allowed).toBe(true);
    expect(canTransitionOrder('CONFIRMED', 'PREPARING', 'STAFF').allowed).toBe(true);
    expect(canTransitionOrder('PREPARING', 'READY', 'STAFF').allowed).toBe(true);
    expect(canTransitionOrder('READY', 'COLLECTED', 'STAFF').allowed).toBe(true);

    expect(canTransitionOrder('COLLECTED', 'CANCELLED', 'MANAGER').allowed).toBe(false);
    expect(canTransitionOrder('CANCELLED', 'CONFIRMED', 'STAFF').allowed).toBe(false);
    expect(
      canTransitionOrder('NO_SHOW', 'COLLECTED', 'SUPER_ADMIN', { isSuperAdminCorrection: true }).allowed
    ).toBe(true);
  });

  it('enforces student cancel restrictions and cutoff deadlines', () => {
    expect(
      canTransitionOrder('CONFIRMED', 'CANCELLED', 'STUDENT', { beforeCancelDeadline: true }).allowed
    ).toBe(true);
    expect(
      canTransitionOrder('CONFIRMED', 'CANCELLED', 'STUDENT', { beforeCancelDeadline: false }).allowed
    ).toBe(false);
    expect(
      canTransitionOrder('PREPARING', 'CANCELLED', 'STUDENT', { beforeCancelDeadline: true }).allowed
    ).toBe(false);
    expect(canTransitionOrder('PLACED', 'CONFIRMED', 'STUDENT').allowed).toBe(false);
  });
});

describe('Asia/Colombo schedules, cutoffs, and pickup slots', () => {
  const sampleSchedule: Schedule = {
    id: 'default_LUNCH',
    canteenId: 'fot-main-canteen',
    meal: 'LUNCH',
    type: 'DEFAULT',
    weekdays: [1, 2, 3, 4, 5],
    opensAt: '08:00',
    opensPreviousDay: false,
    closesAt: '10:30',
    closesPreviousDay: false,
    collectionStart: '11:30',
    collectionEnd: '14:00',
    cancelDeadline: '10:30',
    cancelPreviousDay: false,
    slotMinutes: 15,
    slotCapacity: 40,
    isEnabled: true,
    updatedAt: '',
    updatedBy: '',
  };

  it('generates exact 15-minute slots with remaining capacities', () => {
    const slots = generatePickupSlots(sampleSchedule, { '12:00': 12 });
    expect(slots).toHaveLength(10); // 11:30..14:00 at 15 min = 10 slots
    expect(slots[0]).toEqual({
      slotStart: '11:30',
      slotEnd: '11:45',
      capacity: 40,
      booked: 0,
      remaining: 40,
    });
    const noonSlot = slots.find((s) => s.slotStart === '12:00');
    expect(noonSlot?.remaining).toBe(28);
  });

  it('evaluates meal window OPEN, CLOSING_SOON, CLOSED in Asia/Colombo time', () => {
    // 2026-12-10 is Thursday (weekday 4)
    const openNow = colomboDateTimeToUtcDate('2026-12-10', '09:00');
    expect(evaluateMealWindow(sampleSchedule, '2026-12-10', true, 30, openNow).state).toBe('OPEN');

    const closingNow = colomboDateTimeToUtcDate('2026-12-10', '10:15');
    expect(evaluateMealWindow(sampleSchedule, '2026-12-10', true, 30, closingNow).state).toBe(
      'CLOSING_SOON'
    );

    const closedNow = colomboDateTimeToUtcDate('2026-12-10', '10:31');
    expect(evaluateMealWindow(sampleSchedule, '2026-12-10', true, 30, closedNow).state).toBe('CLOSED');

    expect(evaluateMealWindow(sampleSchedule, '2026-12-10', false, 30, openNow).state).toBe(
      'UNAVAILABLE'
    );
  });

  it('prefers date-specific override schedules over recurring defaults', () => {
    const override: Schedule = {
      ...sampleSchedule,
      id: 'override_2026-12-10_LUNCH',
      type: 'OVERRIDE',
      date: '2026-12-10',
      isEnabled: false,
    };
    const resolved = resolveScheduleForDateMeal([sampleSchedule, override], '2026-12-10', 'LUNCH');
    expect(resolved?.id).toBe(override.id);
    expect(resolved?.isEnabled).toBe(false);
  });

  it('selects default meal tab based on Asia/Colombo time of day', () => {
    expect(getDefaultMealForColomboNow(colomboDateTimeToUtcDate('2026-12-10', '07:30'))).toBe('BREAKFAST');
    expect(getDefaultMealForColomboNow(colomboDateTimeToUtcDate('2026-12-10', '12:15'))).toBe('LUNCH');
    expect(getDefaultMealForColomboNow(colomboDateTimeToUtcDate('2026-12-10', '17:45'))).toBe('DINNER');
  });
});
