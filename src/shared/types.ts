export type Role = 'STUDENT' | 'STAFF' | 'MANAGER' | 'SUPER_ADMIN';

export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER';

export type DiningMethod = 'DINE_IN' | 'TAKEAWAY';

export type OrderStatus =
  | 'PLACED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'COLLECTED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type PaymentMethod = 'PAY_AT_COUNTER' | 'ONLINE';
export type PaymentStatus = 'UNPAID' | 'PAID';
export type PaidMethod = 'CASH' | 'LANKAQR';

export type FoodUnit = 'g' | 'ml' | 'piece' | 'serving';
export type DietaryType = 'VEG' | 'NON_VEG' | 'VEGAN' | 'HALAL';

export interface NoShowStrike {
  orderId: string;
  reference: string;
  at: string; // ISO UTC
  cleared: boolean;
  clearedBy?: string;
  clearedReason?: string;
  clearedAt?: string;
}

export interface UserDoc {
  uid: string;
  fullName: string;
  displayName: string; // First name + last initial for public reviews
  email: string;
  role: Role;
  indexNumber?: string;
  normalizedIndex?: string;
  facultyId?: string;
  departmentId?: string;
  contactNumber?: string;
  photoURL?: string;
  status: AccountStatus;
  statusReason?: string;
  suspendedUntil?: string | null;
  orderingPausedUntil?: string | null;
  noShowStrikes?: NoShowStrike[];
  isDisabled?: boolean;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string | null;
  approvedBy?: string | null;
}

export interface Faculty {
  id: string;
  name: string;
  code: string;
  indexPattern: string;
  isActive: boolean;
}

export interface Department {
  id: string;
  facultyId: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface Canteen {
  id: string;
  name: string;
  facultyIds: string[];
  isActive: boolean;
}

export interface FoodCategory {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface FoodVariant {
  variantId: string;
  name: string;
  unit: FoodUnit;
  amount: number;
  priceMinor: number; // integer cents LKR
  isActive: boolean;
}

export interface Food {
  id: string;
  canteenId: string;
  name: string;
  description: string;
  categoryId: string;
  imageURL: string;
  ingredients: string[];
  allergens: string[];
  dietaryType: DietaryType;
  variants: FoodVariant[];
  averageRating: number;
  reviewCount: number;
  isAvailable: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Menu {
  id: string; // YYYY-MM-DD_MEAL
  canteenId: string;
  date: string; // YYYY-MM-DD in Asia/Colombo
  meal: MealType;
  isPublished: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface MenuItem {
  id: string; // foodId
  foodId: string;
  enabledVariantIds: string[];
  priceOverrides: Record<string, number>; // variantId -> priceMinor
  maxQuantity: number | null;
  reservedQuantity: number;
  isAvailable: boolean;
}

export interface ResolvedMenuItem extends MenuItem {
  food: Food;
  variants: FoodVariant[];
}

export interface Schedule {
  id: string;
  canteenId: string;
  meal: MealType;
  type: 'DEFAULT' | 'OVERRIDE';
  weekdays: number[]; // 0 (Sun) - 6 (Sat)
  date?: string; // YYYY-MM-DD for OVERRIDE
  opensAt: string; // HH:mm
  opensPreviousDay?: boolean;
  closesAt: string; // HH:mm
  closesPreviousDay?: boolean;
  collectionStart: string; // HH:mm
  collectionEnd: string; // HH:mm
  cancelDeadline: string; // HH:mm
  cancelPreviousDay?: boolean;
  slotMinutes: number;
  slotCapacity: number;
  isEnabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface OrderItemSnapshot {
  foodId: string;
  menuItemId: string;
  foodName: string;
  categoryId: string;
  variantId: string;
  variantName: string;
  unit: FoodUnit;
  amount: number;
  quantity: number;
  unitPriceMinor: number;
  subtotalMinor: number;
  measuredTotal: number;
}

export interface Order {
  id: string;
  reference: string; // SC-YYYYMMDD-B-047
  pickupCode: string; // B-047
  canteenId: string;
  studentId: string;
  studentName?: string;
  studentIndex?: string;
  facultyId: string;
  departmentId: string;
  date: string; // YYYY-MM-DD Colombo
  meal: MealType;
  pickupSlotStart: string; // HH:mm
  pickupSlotEnd: string; // HH:mm
  diningMethod: DiningMethod;
  items: OrderItemSnapshot[];
  totalItems: number;
  totalMinor: number;
  currency: 'LKR';
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paidMethod?: PaidMethod | null;
  note?: string;
  cancelReason?: string | null;
  inventoryReleased: boolean;
  collectionToken?: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string | null;
  preparingAt?: string | null;
  readyAt?: string | null;
  collectedAt?: string | null;
  cancelledAt?: string | null;
  noShowAt?: string | null;
}

export interface OrderStatusHistory {
  id: string;
  from: OrderStatus | null;
  to: OrderStatus;
  byUid: string;
  byRole: Role | 'SYSTEM';
  reason?: string;
  at: string;
}

export interface Review {
  id: string;
  foodId: string;
  foodName: string;
  orderId: string;
  orderItemIndex: number;
  studentId: string;
  authorDisplayName: string;
  rating: number;
  comment: string;
  isHidden: boolean;
  hiddenReason?: string | null;
  managerResponse?: string | null;
  respondedBy?: string | null;
  respondedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDoc {
  id: string;
  userId: string;
  title: string;
  body: string;
  type:
    | 'ACCOUNT_STATUS'
    | 'ORDER_STATUS'
    | 'ORDER_CANCELLED'
    | 'NO_SHOW_STRIKE'
    | 'MENU_PUBLISHED'
    | 'ANNOUNCEMENT';
  link?: string;
  isRead: boolean;
  createdAt: string;
  readAt?: string | null;
}

export interface PreparationRow {
  foodId: string;
  foodName: string;
  categoryId: string;
  variantId: string;
  variantName: string;
  unit: FoodUnit;
  amountPerPortion: number;
  provisionalPortions: number;
  committedPortions: number;
  dineInPortions: number;
  takeawayPortions: number;
  committedMeasuredTotal: number;
  provisionalMeasuredTotal: number;
}

export interface PreparationSnapshot {
  id: string; // YYYY-MM-DD_MEAL
  canteenId: string;
  date: string;
  meal: MealType;
  capturedAt: string;
  rows: PreparationRow[];
  totalCommittedOrders: number;
  totalProvisionalOrders: number;
}

export interface WasteRecord {
  id: string;
  canteenId: string;
  date: string;
  meal: MealType;
  foodId: string;
  foodName: string;
  unit: FoodUnit;
  preparedQty: number;
  collectedQty: number;
  leftoverQty: number;
  discardedQty: number;
  leftoverPercent: number | null;
  wastePercent: number | null;
  reason: 'OVERPRODUCTION' | 'NO_SHOWS' | 'QUALITY' | 'OTHER';
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface DailyStat {
  date: string;
  totalOrders: number;
  collectedOrders: number;
  cancelledOrders: number;
  noShowOrders: number;
  orderedValueMinor: number;
  collectedPaidValueMinor: number;
  cashPaidMinor: number;
  lankaQrPaidMinor: number;
  byMeal: Record<MealType, { orders: number; collected: number; orderedMinor: number; paidMinor: number }>;
  updatedAt: string;
}

export interface GlobalSettings {
  approvalMode: 'AUTO' | 'MANUAL';
  acceptanceMode: 'AUTO' | 'MANUAL';
  closingSoonMinutes: number;
  maxQtyPerItem: number;
  maxActiveOrdersPerMeal: number;
  noShowGraceMinutes: number;
  noShowStrikeLimit: number;
  noShowWindowDays: number;
  noShowPauseDays: number;
  announcementBanner: string;
  announcementEnabled: boolean;
  displayToken: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  reason?: string;
  createdAt: string;
}

export interface SlotAvailability {
  slotStart: string;
  slotEnd: string;
  capacity: number;
  booked: number;
  remaining: number;
}

export interface CartItem {
  menuItemId: string;
  foodId: string;
  foodName: string;
  imageURL: string;
  categoryId: string;
  variantId: string;
  variantName: string;
  unit: FoodUnit;
  amount: number;
  unitPriceMinor: number;
  quantity: number;
}

export interface CartState {
  date: string;
  meal: MealType;
  items: CartItem[];
}
