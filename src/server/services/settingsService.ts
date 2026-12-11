import crypto from 'node:crypto';
import { adminDb } from '../firebaseAdmin.ts';
import type {
  Canteen,
  Department,
  Faculty,
  FoodCategory,
  GlobalSettings,
  MealType,
  Order,
  Schedule,
} from '../../shared/types.ts';
import { DEFAULT_FOT_INDEX_PATTERN } from '../../shared/validation.ts';
import { getColomboToday } from '../../shared/timeAndSlots.ts';

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  approvalMode: 'AUTO',
  acceptanceMode: 'AUTO',
  closingSoonMinutes: 30,
  maxQtyPerItem: 5,
  maxActiveOrdersPerMeal: 1,
  noShowGraceMinutes: 30,
  noShowStrikeLimit: 3,
  noShowWindowDays: 30,
  noShowPauseDays: 7,
  announcementBanner: '',
  announcementEnabled: false,
  displayToken: 'fot-canteen-live',
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

export const DEFAULT_CANTEEN_ID = 'fot_main';
export const DEFAULT_FACULTY_ID = 'fot';

export async function getGlobalSettings(): Promise<GlobalSettings> {
  const snap = await adminDb.collection('settings').doc('global').get();
  if (!snap.exists) {
    return DEFAULT_GLOBAL_SETTINGS;
  }
  return { ...DEFAULT_GLOBAL_SETTINGS, ...(snap.data() as Partial<GlobalSettings>) };
}

export async function saveGlobalSettings(
  updates: Partial<GlobalSettings>,
  updatedBy: string
): Promise<GlobalSettings> {
  const current = await getGlobalSettings();
  const next: GlobalSettings = {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await adminDb.collection('settings').doc('global').set(next);
  await adminDb.collection('settings').doc('public').set({
    closingSoonMinutes: next.closingSoonMinutes,
    maxQtyPerItem: next.maxQtyPerItem,
    maxActiveOrdersPerMeal: next.maxActiveOrdersPerMeal,
    noShowGraceMinutes: next.noShowGraceMinutes,
    noShowStrikeLimit: next.noShowStrikeLimit,
    noShowWindowDays: next.noShowWindowDays,
    noShowPauseDays: next.noShowPauseDays,
    announcementBanner: next.announcementBanner,
    announcementEnabled: next.announcementEnabled,
    updatedAt: next.updatedAt,
  });
  return next;
}

export async function rotateDisplayToken(updatedBy: string): Promise<string> {
  const newToken = crypto.randomBytes(12).toString('hex');
  const current = await getGlobalSettings();
  if (current.displayToken) {
    await adminDb.collection('displayBoards').doc(current.displayToken).delete().catch(() => {});
  }
  await saveGlobalSettings({ displayToken: newToken }, updatedBy);
  await syncDisplayBoard(getColomboToday(), 'LUNCH', newToken);
  return newToken;
}

export async function syncDisplayBoard(
  date: string,
  meal: MealType,
  explicitToken?: string
): Promise<void> {
  const token = explicitToken || (await getGlobalSettings()).displayToken;
  if (!token) return;

  const snap = await adminDb
    .collection('orders')
    .where('date', '==', date)
    .get();

  const preparingCodes: string[] = [];
  const readyCodes: string[] = [];

  for (const docSnap of snap.docs) {
    const order = docSnap.data() as Order;
    if (order.meal !== meal) continue;
    if (order.status === 'PREPARING') {
      preparingCodes.push(order.pickupCode);
    } else if (order.status === 'READY') {
      readyCodes.push(order.pickupCode);
    }
  }

  preparingCodes.sort();
  readyCodes.sort();

  await adminDb.collection('displayBoards').doc(token).set({
    token,
    date,
    meal,
    preparingCodes,
    readyCodes,
    updatedAt: new Date().toISOString(),
  });
}

export async function seedPilotCoreConfig(actorUid: string) {
  const now = new Date().toISOString();

  const faculty: Faculty = {
    id: DEFAULT_FACULTY_ID,
    name: 'Faculty of Technology',
    code: 'FoT',
    indexPattern: DEFAULT_FOT_INDEX_PATTERN,
    isActive: true,
  };
  await adminDb.collection('faculties').doc(faculty.id).set(faculty, { merge: true });

  const departments: Department[] = [
    { id: 'ict', facultyId: DEFAULT_FACULTY_ID, name: 'Information & Communication Technology', code: 'ICT', isActive: true },
    { id: 'egt', facultyId: DEFAULT_FACULTY_ID, name: 'Engineering Technology', code: 'EGT', isActive: true },
    { id: 'bst', facultyId: DEFAULT_FACULTY_ID, name: 'Biosystems Technology', code: 'BST', isActive: true },
    { id: 'iat', facultyId: DEFAULT_FACULTY_ID, name: 'Instrumentation & Automation Technology', code: 'IAT', isActive: true },
    { id: 'at', facultyId: DEFAULT_FACULTY_ID, name: 'Agricultural Technology', code: 'AT', isActive: true },
  ];
  for (const dept of departments) {
    await adminDb.collection('departments').doc(dept.id).set(dept, { merge: true });
  }

  const canteen: Canteen = {
    id: DEFAULT_CANTEEN_ID,
    name: 'FoT Main Canteen',
    facultyIds: [DEFAULT_FACULTY_ID],
    isActive: true,
  };
  await adminDb.collection('canteens').doc(canteen.id).set(canteen, { merge: true });

  const categories: FoodCategory[] = [
    { id: 'cat_breakfast', name: 'Breakfast Classics', sortOrder: 1, isActive: true },
    { id: 'cat_rice', name: 'Rice & Curry', sortOrder: 2, isActive: true },
    { id: 'cat_kottu', name: 'Kottu & Fried Rice', sortOrder: 3, isActive: true },
    { id: 'cat_shorteats', name: 'Short Eats & Snacks', sortOrder: 4, isActive: true },
    { id: 'cat_beverages', name: 'Tea & Beverages', sortOrder: 5, isActive: true },
  ];
  for (const cat of categories) {
    await adminDb.collection('foodCategories').doc(cat.id).set(cat, { merge: true });
  }

  const defaultSchedules: Schedule[] = [
    {
      id: 'default_BREAKFAST',
      canteenId: DEFAULT_CANTEEN_ID,
      meal: 'BREAKFAST',
      type: 'DEFAULT',
      weekdays: [1, 2, 3, 4, 5, 6],
      opensAt: '18:00',
      opensPreviousDay: true,
      closesAt: '08:00',
      closesPreviousDay: false,
      collectionStart: '07:30',
      collectionEnd: '09:30',
      cancelDeadline: '07:15',
      cancelPreviousDay: false,
      slotMinutes: 15,
      slotCapacity: 25,
      isEnabled: true,
      updatedAt: now,
      updatedBy: actorUid,
    },
    {
      id: 'default_LUNCH',
      canteenId: DEFAULT_CANTEEN_ID,
      meal: 'LUNCH',
      type: 'DEFAULT',
      weekdays: [1, 2, 3, 4, 5, 6],
      opensAt: '06:00',
      opensPreviousDay: false,
      closesAt: '11:30',
      closesPreviousDay: false,
      collectionStart: '11:45',
      collectionEnd: '14:15',
      cancelDeadline: '10:30',
      cancelPreviousDay: false,
      slotMinutes: 15,
      slotCapacity: 30,
      isEnabled: true,
      updatedAt: now,
      updatedBy: actorUid,
    },
    {
      id: 'default_DINNER',
      canteenId: DEFAULT_CANTEEN_ID,
      meal: 'DINNER',
      type: 'DEFAULT',
      weekdays: [1, 2, 3, 4, 5, 6],
      opensAt: '14:00',
      opensPreviousDay: false,
      closesAt: '18:30',
      closesPreviousDay: false,
      collectionStart: '18:45',
      collectionEnd: '20:45',
      cancelDeadline: '17:30',
      cancelPreviousDay: false,
      slotMinutes: 15,
      slotCapacity: 20,
      isEnabled: true,
      updatedAt: now,
      updatedBy: actorUid,
    },
  ];
  for (const sched of defaultSchedules) {
    await adminDb.collection('schedules').doc(sched.id).set(sched, { merge: true });
  }

  await saveGlobalSettings({}, actorUid);
}
