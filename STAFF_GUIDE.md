# FoT Smart Canteen — Staff Quick Guide

## 1. Daily Opening Routine (Manager)
1. Sign in at `/admin/login`.
2. Open **Daily Menu Builder** (`/admin/menu`), verify today's Breakfast / Lunch / Dinner items and daily caps, then click **Publish Menu**.
3. Check **Meal Schedules** (`/admin/schedules`) only if today has special exam/holiday hours.

## 2. Before Cooking Begins (Manager / Kitchen)
1. Open **Preparation Plan** (`/admin/preparation`) after the meal's cutoff time.
2. Check **Committed Cook Orders** vs **Provisional** (and confirm any pending orders if in Manual Acceptance mode).
3. Weight (`g`/`kg`), volume (`ml`/`L`), pieces, and servings are always separated—never combined.
4. Click **Print A4 Kitchen Sheet** for the kitchen wall.

## 3. During Service (Kitchen & Counter Staff)
- **Kitchen Board** (`/admin/kitchen`): Tap cards to move orders `CONFIRMED -> PREPARING -> READY`, or use **Mark Slot Ready** for an entire 15-minute pickup batch.
- **TV Queue Display** (`/display/<token>`): Open full-screen on the counter monitor so students see Preparing vs Ready pickup codes (`L-014`) with zero personal data.
- **Counter Mode** (`/admin/counter`):
  1. Scan the student's QR code with the camera (or enter the pickup code / FoT index number).
  2. Collect Cash or verify LankaQR payment, then tap **Confirm Paid & Collected**.

## 4. End-of-Meal Cleanup (Manager)
1. Open **Food Waste Log** (`/admin/waste`) to record leftover and discarded quantities against prefilled prepared/collected counts.
2. Review **Reports** (`/admin/reports`) for Collected & Paid Value (Cash vs LankaQR) separately from Ordered Value.
