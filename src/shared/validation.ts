import { z } from 'zod';

export const DEFAULT_FOT_INDEX_PATTERN = '^\\d{4}T\\d{5}$';
export const SL_MOBILE_REGEX = /^(\+94|0)7\d{8}$/;
export const STUDENT_EMAIL_DOMAIN = '@stu.cmb.ac.lk';

export function normalizeIndexNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidStudentEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  return trimmed.endsWith(STUDENT_EMAIL_DOMAIN) && trimmed.indexOf('@') === trimmed.lastIndexOf('@') && trimmed.length > STUDENT_EMAIL_DOMAIN.length;
}

export function buildDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Student';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  indexNumber: z.string().trim().min(5, 'Index number is required').max(32),
  departmentId: z.string().trim().min(1, 'Department is required').max(64),
  contactNumber: z
    .string()
    .trim()
    .regex(SL_MOBILE_REGEX, 'Enter a valid Sri Lankan mobile number (e.g. 0771234567 or +94771234567)'),
  photoURL: z.string().max(2048).optional().or(z.literal('')),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  contactNumber: z
    .string()
    .trim()
    .regex(SL_MOBILE_REGEX, 'Enter a valid Sri Lankan mobile number (e.g. 0771234567 or +94771234567)'),
  photoURL: z.string().max(2048).optional().or(z.literal('')),
});

export const foodVariantSchema = z.object({
  variantId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1, 'Portion name required').max(60),
  unit: z.enum(['g', 'ml', 'piece', 'serving']),
  amount: z.number().positive('Amount must be positive').max(100000),
  priceMinor: z.number().int('Price must be integer cents').nonnegative().max(10000000),
  isActive: z.boolean(),
});

export const foodSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(''),
  categoryId: z.string().trim().min(1).max(64),
  imageURL: z.string().max(2048).default(''),
  ingredients: z.array(z.string().trim().max(80)).max(30).default([]),
  allergens: z.array(z.string().trim().max(80)).max(20).default([]),
  dietaryType: z.enum(['VEG', 'NON_VEG', 'VEGAN', 'HALAL']),
  variants: z.array(foodVariantSchema).min(1, 'At least one portion variant is required').max(10),
  isAvailable: z.boolean().default(true),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  sortOrder: z.number().int().min(0).max(1000),
  isActive: z.boolean().default(true),
});

export const menuUpdateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']),
  isPublished: z.boolean(),
  items: z
    .array(
      z.object({
        foodId: z.string().trim().min(1).max(128),
        enabledVariantIds: z.array(z.string().min(1)).min(1),
        priceOverrides: z.record(z.string(), z.number().int().nonnegative()).default({}),
        maxQuantity: z.number().int().positive().nullable().default(null),
        isAvailable: z.boolean().default(true),
      })
    )
    .max(100),
});

export const scheduleSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']),
  type: z.enum(['DEFAULT', 'OVERRIDE']),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  opensAt: z.string().regex(/^\d{2}:\d{2}$/),
  opensPreviousDay: z.boolean().default(false),
  closesAt: z.string().regex(/^\d{2}:\d{2}$/),
  closesPreviousDay: z.boolean().default(false),
  collectionStart: z.string().regex(/^\d{2}:\d{2}$/),
  collectionEnd: z.string().regex(/^\d{2}:\d{2}$/),
  cancelDeadline: z.string().regex(/^\d{2}:\d{2}$/),
  cancelPreviousDay: z.boolean().default(false),
  slotMinutes: z.number().int().min(5).max(120),
  slotCapacity: z.number().int().min(1).max(500),
  isEnabled: z.boolean(),
});

export const checkoutSchema = z.object({
  idempotencyKey: z.string().uuid('Invalid idempotency key'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']),
  diningMethod: z.enum(['DINE_IN', 'TAKEAWAY']),
  pickupSlotStart: z.string().regex(/^\d{2}:\d{2}$/),
  note: z.string().trim().max(250).optional().default(''),
  items: z
    .array(
      z.object({
        menuItemId: z.string().trim().min(1).max(128),
        foodId: z.string().trim().min(1).max(128),
        variantId: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(1).max(50),
        expectedUnitPriceMinor: z.number().int().nonnegative().optional(),
      })
    )
    .min(1)
    .max(30),
});

export const reviewSchema = z.object({
  foodId: z.string().trim().min(1).max(128),
  orderId: z.string().trim().min(1).max(128),
  orderItemIndex: z.number().int().min(0).max(50),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
});

export const wasteRecordSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']),
  foodId: z.string().trim().min(1).max(128),
  unit: z.enum(['g', 'ml', 'piece', 'serving']),
  preparedQty: z.number().nonnegative().max(1000000),
  collectedQty: z.number().nonnegative().max(1000000),
  leftoverQty: z.number().nonnegative().max(1000000),
  discardedQty: z.number().nonnegative().max(1000000),
  reason: z.enum(['OVERPRODUCTION', 'NO_SHOWS', 'QUALITY', 'OTHER']),
  notes: z.string().trim().max(500).optional().default(''),
});

export const globalSettingsSchema = z.object({
  approvalMode: z.enum(['AUTO', 'MANUAL']),
  acceptanceMode: z.enum(['AUTO', 'MANUAL']),
  closingSoonMinutes: z.number().int().min(5).max(180),
  maxQtyPerItem: z.number().int().min(1).max(50),
  maxActiveOrdersPerMeal: z.number().int().min(1).max(10),
  noShowGraceMinutes: z.number().int().min(0).max(180),
  noShowStrikeLimit: z.number().int().min(1).max(20),
  noShowWindowDays: z.number().int().min(1).max(365),
  noShowPauseDays: z.number().int().min(1).max(90),
  announcementBanner: z.string().trim().max(300),
  announcementEnabled: z.boolean(),
});

export const staffInviteSchema = z.object({
  email: z.string().trim().email().max(160),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['STAFF', 'MANAGER', 'SUPER_ADMIN']),
  uid: z.string().trim().min(6).max(128).optional().or(z.literal('')),
});
