import type { MealType, Schedule, SlotAvailability } from './types.ts';

const COLOMBO_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (Sri Lanka has no DST)

export function toColomboDateParts(utcDate: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  weekday: number; // 0=Sun..6=Sat
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
} {
  const shifted = new Date(utcDate.getTime() + COLOMBO_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const weekday = shifted.getUTCDay();

  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    timeStr: `${pad(hours)}:${pad(minutes)}`,
    weekday,
    year,
    month,
    day,
    hours,
    minutes,
  };
}

export function getColomboToday(now: Date = new Date()): string {
  return toColomboDateParts(now).dateStr;
}

export function getDefaultMealForColomboNow(now: Date = new Date()): MealType {
  const { hours } = toColomboDateParts(now);
  if (hours < 10) return 'BREAKFAST';
  if (hours < 16) return 'LUNCH';
  return 'DINNER';
}

export function addDaysToColomboDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const baseUtc = Date.UTC(y, m - 1, d, 0, 0, 0) + days * 86400_000;
  const shifted = new Date(baseUtc);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function getColomboWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0)).getUTCDay();
}

export function colomboDateTimeToUtcDate(dateStr: string, hhmm: string, previousDay = false): Date {
  const targetDate = previousDay ? addDaysToColomboDate(dateStr, -1) : dateStr;
  const [y, m, d] = targetDate.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0) - COLOMBO_OFFSET_MS;
  return new Date(utcMs);
}

export function formatTimeDisplay(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatColomboDateTime(isoUtc: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return isoUtc;
  const parts = toColomboDateParts(d);
  return `${parts.dateStr} ${formatTimeDisplay(parts.timeStr)}`;
}

export function resolveScheduleForDateMeal(
  schedules: Schedule[],
  dateStr: string,
  meal: MealType
): Schedule | null {
  const override = schedules.find(
    (s) => s.meal === meal && s.type === 'OVERRIDE' && s.date === dateStr
  );
  if (override) return override;

  const weekday = getColomboWeekday(dateStr);
  const recurring = schedules.find(
    (s) => s.meal === meal && s.type === 'DEFAULT' && s.weekdays.includes(weekday)
  );
  return recurring ?? null;
}

export type MealWindowState = 'OPEN' | 'CLOSING_SOON' | 'UPCOMING' | 'CLOSED' | 'UNAVAILABLE';

export function evaluateMealWindow(
  schedule: Schedule | null,
  dateStr: string,
  isPublishedMenu: boolean,
  closingSoonMinutes = 30,
  now: Date = new Date()
): {
  state: MealWindowState;
  opensAtUtc: Date | null;
  closesAtUtc: Date | null;
  cancelDeadlineUtc: Date | null;
  collectionStartUtc: Date | null;
  collectionEndUtc: Date | null;
  msUntilClose: number;
  msUntilOpen: number;
} {
  if (!schedule || !schedule.isEnabled || !isPublishedMenu) {
    return {
      state: 'UNAVAILABLE',
      opensAtUtc: null,
      closesAtUtc: null,
      cancelDeadlineUtc: null,
      collectionStartUtc: null,
      collectionEndUtc: null,
      msUntilClose: 0,
      msUntilOpen: 0,
    };
  }

  const opensAtUtc = colomboDateTimeToUtcDate(dateStr, schedule.opensAt, Boolean(schedule.opensPreviousDay));
  const closesAtUtc = colomboDateTimeToUtcDate(dateStr, schedule.closesAt, Boolean(schedule.closesPreviousDay));
  const cancelDeadlineUtc = colomboDateTimeToUtcDate(
    dateStr,
    schedule.cancelDeadline,
    Boolean(schedule.cancelPreviousDay)
  );
  const collectionStartUtc = colomboDateTimeToUtcDate(dateStr, schedule.collectionStart, false);
  const collectionEndUtc = colomboDateTimeToUtcDate(dateStr, schedule.collectionEnd, false);

  const nowMs = now.getTime();
  const openMs = opensAtUtc.getTime();
  const closeMs = closesAtUtc.getTime();

  if (nowMs < openMs) {
    return {
      state: 'UPCOMING',
      opensAtUtc,
      closesAtUtc,
      cancelDeadlineUtc,
      collectionStartUtc,
      collectionEndUtc,
      msUntilClose: closeMs - nowMs,
      msUntilOpen: openMs - nowMs,
    };
  }

  if (nowMs >= closeMs) {
    return {
      state: 'CLOSED',
      opensAtUtc,
      closesAtUtc,
      cancelDeadlineUtc,
      collectionStartUtc,
      collectionEndUtc,
      msUntilClose: 0,
      msUntilOpen: 0,
    };
  }

  const msUntilClose = closeMs - nowMs;
  const state: MealWindowState =
    msUntilClose <= closingSoonMinutes * 60_000 ? 'CLOSING_SOON' : 'OPEN';

  return {
    state,
    opensAtUtc,
    closesAtUtc,
    cancelDeadlineUtc,
    collectionStartUtc,
    collectionEndUtc,
    msUntilClose,
    msUntilOpen: 0,
  };
}

export function generatePickupSlots(
  schedule: Schedule,
  slotCounts: Record<string, number> = {}
): SlotAvailability[] {
  const [startH, startM] = schedule.collectionStart.split(':').map(Number);
  const [endH, endM] = schedule.collectionEnd.split(':').map(Number);
  const startTotal = startH * 60 + startM;
  const endTotal = endH * 60 + endM;
  const step = Math.max(5, schedule.slotMinutes || 15);
  const capacity = Math.max(1, schedule.slotCapacity || 20);

  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

  const slots: SlotAvailability[] = [];
  for (let cur = startTotal; cur + step <= endTotal; cur += step) {
    const slotStart = fmt(cur);
    const slotEnd = fmt(cur + step);
    const booked = slotCounts[slotStart] ?? 0;
    slots.push({
      slotStart,
      slotEnd,
      capacity,
      booked,
      remaining: Math.max(0, capacity - booked),
    });
  }
  return slots;
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
