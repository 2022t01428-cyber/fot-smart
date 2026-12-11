// Centralized English UI copy dictionary (structured for future Sinhala/Tamil locale expansion)
export const UI_STRINGS = {
  brandName: 'FoT Smart Canteen',
  brandShort: 'FoT Canteen',
  facultySubtitle: 'Faculty of Technology, University of Colombo',
  restrictedDomainError:
    'Access restricted. Please sign in with your University of Colombo student email (@stu.cmb.ac.lk).',
  meals: {
    BREAKFAST: 'Breakfast',
    LUNCH: 'Lunch',
    DINNER: 'Dinner',
  },
  diningMethods: {
    DINE_IN: 'Dine-in',
    TAKEAWAY: 'Takeaway',
  },
  orderStatuses: {
    PLACED: 'Placed (Awaiting Confirmation)',
    CONFIRMED: 'Confirmed',
    PREPARING: 'Preparing',
    READY: 'Ready for Collection',
    COLLECTED: 'Collected',
    CANCELLED: 'Cancelled',
    NO_SHOW: 'No-Show',
  },
  mealWindowStates: {
    OPEN: 'Orders open',
    CLOSING_SOON: 'Closing soon',
    UPCOMING: 'Opens later',
    CLOSED: 'Closed',
    UNAVAILABLE: 'Not available',
  },
  paymentNote: 'Pay at counter (Cash or LankaQR when collecting)',
  noteDisclaimer: 'Special notes are shared with kitchen staff and are not guaranteed.',
  noShowPolicySummary:
    'Uncollected orders after the collection window plus grace period receive a no-show strike. 3 strikes in 30 days pause ordering for 7 days.',
  pdpaNotice:
    'We collect only the academic and contact details needed to verify FoT eligibility and fulfill canteen orders, in accordance with Sri Lanka Personal Data Protection Act No. 9 of 2022.',
} as const;
