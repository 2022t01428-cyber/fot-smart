# FoT Smart Canteen — Faculty of Technology, University of Colombo

Production-ready pre-order meal PWA, kitchen preparation planner, counter QR collection workstation, food waste tracker, and zero-PII counter TV queue display built for the Faculty of Technology (FoT), University of Colombo, Sri Lanka.

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router, Recharts, `html5-qrcode`, `qrcode`, `vite-plugin-pwa`
- **Backend**: Express (`server.ts` / `tsx`) serving `/api/*` server-authoritative transactions, Firebase Admin verification, HTTP-only session cookies, and cron endpoints
- **Database, Auth & Storage**: Firebase Firestore (`unicanteen-83bc5`), Firebase Authentication (Google `@stu.cmb.ac.lk` + Email/Password for Staff), Firebase Storage (with compressed fallback)

---

## 1. Grant Server Permissions on `unicanteen-83bc5` (Required for Preview / Cloud Run)
The backend uses Application Default Credentials (or explicit service account credentials) to run Firestore transactions and manage Firebase Auth users/claims.

Choose **one** of the following:
- **Option A — Grant IAM roles to the preview runtime service account (Recommended for Cloud Run / AI Studio):**
  Grant `ais-sandbox@ais-asia-southeast1-cc91a4c8ae.iam.gserviceaccount.com` the following roles in Google Cloud IAM for project `unicanteen-83bc5`:
  - `Cloud Datastore User` (`roles/datastore.user`)
  - `Firebase Authentication Admin` (`roles/firebaseauth.admin`)
- **Option B — Configure Service Account Env Vars:**
  Set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` (from your Firebase Service Account JSON) in your environment secrets.

---

## 2. Firebase Console & Rules Deployment
1. **Authentication Providers** (Firebase Console -> Authentication -> Sign-in method):
   - Enable **Google** sign-in (support email configured; used exclusively by `@stu.cmb.ac.lk` students).
   - Enable **Email/Password** sign-in (used exclusively by staff, managers, and super admins).
   - Add your app domain(s) to **Authorized domains**.
2. **Deploy Security Rules & Composite Indexes**:
   ```bash
   firebase use unicanteen-83bc5
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
   (Files included: `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `firebase.json`.)
3. **Storage CORS / Bucket**: Ensure Firebase Storage is enabled for `unicanteen-83bc5.firebasestorage.app`. If Storage is not yet provisioned on the free tier, the app automatically compresses and falls back cleanly without breaking image selection.

---

## 3. Environment Variables
Copy `.env.example` to `.env` for local runs:
- `VITE_FIREBASE_*` / `NEXT_PUBLIC_FIREBASE_*`: Web Firebase configuration for `unicanteen-83bc5`
- `FIREBASE_PROJECT_ID=unicanteen-83bc5`
- `SESSION_SECRET`: Long random string used to sign single-use QR collection tokens (`HMAC-SHA256`)
- `CRON_SECRET`: Shared secret required via `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret` header on `/api/cron/*`
- `FIREBASE_CLIENT_EMAIL` & `FIREBASE_PRIVATE_KEY`: Optional explicit service account key (for environments without ADC IAM roles)
- `VITE_USE_EMULATORS`: Set to `true` only when developing against local Firebase Emulators (`auth:9099`, `firestore:8080`, `storage:9199`)

---

## 4. Create the First `SUPER_ADMIN` & Initialize FoT Defaults
1. Create or choose the staff admin account email/password, then run the admin provisioning script:
   ```bash
   npx tsx scripts/set-role.ts admin@fot.cmb.ac.lk SUPER_ADMIN "System Administrator"
   ```
   Or invite staff from **Staff & Roles** once the first `SUPER_ADMIN` is signed in at `/admin/login`.
2. In `/admin/settings`, click **Initialize FoT Defaults** (or run `npx tsx scripts/seed-dev.ts` for sample foods, categories, FoT departments `ICT`, `EGT`, `BST`, `IAT`, `AT`, and Breakfast/Lunch/Dinner schedules).

---

## 5. Automated Cron Jobs
`vercel.json` is configured for Vercel **Hobby** compatibility with a single daily cron (`35 18 * * *` -> 00:05 Asia/Colombo on `/api/cron/nightly`). For 5-minute preparation snapshots and no-show processing, either enable `.github/workflows/canteen-cron.yml` (set GitHub repository variable/secret `APP_URL` and secret `CRON_SECRET`) or configure an external scheduler (e.g., Cloud Scheduler) to invoke these idempotent `GET`/`POST` routes with `Authorization: Bearer $CRON_SECRET`:
- `/api/cron/snapshots` (alias `/api/cron/preparation-snapshots`, every 5 minutes): locks cutoff preparation snapshots when a meal's pre-order window closes.
- `/api/cron/no-shows` (alias `/api/cron/process-no-shows`, every 5–10 minutes): marks expired uncollected `CONFIRMED`/`PREPARING`/`READY` orders as `NO_SHOW`, logs food-waste visibility, and issues strikes (default: 3 strikes in 30 days triggers a 7-day ordering pause).
- `/api/cron/nightly` (alias `/api/cron/daily-maintenance`, nightly at `35 18 * * *` UTC / 00:05 Asia/Colombo): rebuilds `dailyStats` separating ordered value from collected & paid value and cleans up expired idempotency keys.

---

## 6. Commands
- `npm run dev` — Start Express + Vite full-stack server on port `3000`
- `npm run build` — Build production client bundle (`dist/`)
- `npm start` — Run production Express server serving `dist/` and `/api/*`
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Run Vitest domain unit tests (`tests/domain.test.ts`)
