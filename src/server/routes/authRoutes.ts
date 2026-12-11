import { Router } from 'express';
import {
  adminAuth,
  adminDb,
  fetchUserDocViaUserToken,
  isPermissionOrCredError,
} from '../firebaseAdmin.ts';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  authenticateRequest,
  clearCookieCompat,
  rateLimit,
  requireAuth,
  setCookieCompat,
} from '../middleware/security.ts';
import {
  buildDisplayName,
  isValidStudentEmail,
  normalizeIndexNumber,
  onboardingSchema,
  profileUpdateSchema,
} from '../../shared/validation.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { Faculty, Role, UserDoc } from '../../shared/types.ts';
import {
  DEFAULT_FACULTY_ID,
  getGlobalSettings,
} from '../services/settingsService.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { createNotification } from '../services/notificationService.ts';
import crypto from 'node:crypto';

export const authRouter = Router();

// Create httpOnly session cookie from Firebase ID token
authRouter.post(
  '/session',
  rateLimit('auth_session', 20, 60_000),
  async (req, res) => {
    try {
      const { idToken, portal } = req.body as { idToken?: string; portal?: 'student' | 'admin' };
      if (!idToken || typeof idToken !== 'string') {
        res.status(400).json({ error: 'Missing Firebase ID token.' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(idToken);
      const uid = decoded.uid;
      const email = (decoded.email || '').toLowerCase();
      const emailVerified = Boolean(decoded.email_verified);
      const providerId = decoded.firebase?.sign_in_provider || 'unknown';
      const claimRole = decoded.role as Role | undefined;

      let userDoc: UserDoc | null = null;
      let adminDbUnavailable = false;
      try {
        const snap = await adminDb.collection('users').doc(uid).get();
        if (snap.exists) userDoc = { uid, ...(snap.data() as Omit<UserDoc, 'uid'>) };
      } catch (err) {
        if (!isPermissionOrCredError(err)) throw err;
        adminDbUnavailable = true;
        userDoc = await fetchUserDocViaUserToken(uid, idToken);
      }

      if (portal === 'admin') {
        const effectiveRole = claimRole || userDoc?.role;
        const isAdminRole =
          effectiveRole === 'STAFF' ||
          effectiveRole === 'MANAGER' ||
          effectiveRole === 'SUPER_ADMIN';

        if (!isAdminRole) {
          if (adminDbUnavailable && !userDoc) {
            res.status(503).json({
              error:
                'Signed in to Firebase Auth, but server Firestore permissions on unicanteen-83bc5 are missing (or this account lacks a staff role claim / users doc). Grant IAM roles or set custom claims via scripts/set-role.ts.',
            });
            return;
          }
          res.status(403).json({
            error: `Access denied. Account ${email || uid} (uid: ${uid}) does not have a canteen staff role assigned in Firestore users/${uid} or custom claims.`,
          });
          return;
        }

        if (userDoc?.isDisabled) {
          res.status(403).json({
            error: 'This staff account has been disabled.',
          });
          return;
        }

        if (!adminDbUnavailable) {
          if (email && userDoc && !userDoc.email) {
            await adminDb
              .collection('users')
              .doc(uid)
              .set({ email, updatedAt: new Date().toISOString() }, { merge: true })
              .catch(() => {});
            userDoc = { ...userDoc, email };
          }
          await writeAuditLog({
            actorUid: uid,
            actorEmail: email,
            actorRole: effectiveRole,
            action: 'ADMIN_SIGN_IN',
            targetType: 'user',
            targetId: uid,
            reason: 'Admin portal login',
          }).catch(() => {});
        }
      } else {
        // Student portal enforces Google sign-in + verified @stu.cmb.ac.lk domain
        if (providerId !== 'google.com' || !emailVerified || !isValidStudentEmail(email)) {
          res.status(403).json({ error: UI_STRINGS.restrictedDomainError });
          return;
        }
      }

      // Create 5-day session cookie when Admin IAM allows, otherwise client uses Bearer ID token seamlessly
      const expiresIn = 5 * 24 * 60 * 60 * 1000;
      try {
        const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });
        setCookieCompat(res, SESSION_COOKIE_NAME, sessionCookie, expiresIn, true);
      } catch {
        // If session cookie creation isn't available without IAM, client Bearer token still works
      }
      setCookieCompat(res, CSRF_COOKIE_NAME, crypto.randomBytes(16).toString('hex'), expiresIn, false);

      res.json({
        ok: true,
        uid,
        email,
        role: claimRole || userDoc?.role || 'STUDENT',
        needsOnboarding: portal !== 'admin' && !userDoc,
        profile: userDoc,
        adminFirestoreReady: !adminDbUnavailable,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      res.status(401).json({ error: msg });
    }
  }
);

authRouter.post('/logout', (_req, res) => {
  clearCookieCompat(res, SESSION_COOKIE_NAME);
  clearCookieCompat(res, CSRF_COOKIE_NAME);
  res.json({ ok: true });
});

authRouter.get('/me', async (req, res) => {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }

    let pendingAcademicRequest = null;
    try {
      const reqSnap = await adminDb
        .collection('academicRequests')
        .where('uid', '==', ctx.uid)
        .get();
      const pendingDoc = reqSnap.docs.find((d) => d.data()?.status === 'PENDING');
      if (pendingDoc) {
        pendingAcademicRequest = { id: pendingDoc.id, ...pendingDoc.data() };
      }
    } catch {
      // ignore if permissions unavailable
    }

    res.json({
      uid: ctx.uid,
      email: ctx.email,
      emailVerified: ctx.emailVerified,
      role: ctx.role,
      needsOnboarding: ctx.role === 'STUDENT' && !ctx.userDoc,
      profile: ctx.userDoc,
      pendingAcademicRequest,
    });
  } catch {
    res.status(401).json({ error: 'Invalid session.' });
  }
});

authRouter.post(
  '/onboarding',
  rateLimit('student_onboarding', 10, 60_000),
  requireAuth,
  async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.providerId !== 'google.com' || !ctx.emailVerified || !isValidStudentEmail(ctx.email)) {
        res.status(403).json({ error: UI_STRINGS.restrictedDomainError });
        return;
      }

      const parsed = onboardingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid onboarding details.' });
        return;
      }

      const { fullName, indexNumber, departmentId, contactNumber, photoURL } = parsed.data;
      const normalizedIndex = normalizeIndexNumber(indexNumber);

      const facultySnap = await adminDb.collection('faculties').doc(DEFAULT_FACULTY_ID).get();
      const faculty = facultySnap.exists
        ? (facultySnap.data() as Faculty)
        : ({ id: DEFAULT_FACULTY_ID, indexPattern: '^\\d{4}T\\d{5}$', isActive: true } as Faculty);

      const indexRegex = new RegExp(faculty.indexPattern || '^\\d{4}T\\d{5}$');
      if (!indexRegex.test(normalizedIndex)) {
        res.status(400).json({
          error: `Index number must match the Faculty of Technology format (e.g. 2022T01428).`,
        });
        return;
      }

      const deptSnap = await adminDb.collection('departments').doc(departmentId).get();
      if (!deptSnap.exists || !deptSnap.data()?.isActive) {
        res.status(400).json({ error: 'Please select an active FoT department.' });
        return;
      }

      const settings = await getGlobalSettings();
      const autoApprove = settings.approvalMode === 'AUTO';
      const nowIso = new Date().toISOString();

      let createdProfile: UserDoc | null = null;

      await adminDb.runTransaction(async (tx) => {
        const userRef = adminDb.collection('users').doc(ctx.uid);
        const existingUserSnap = await tx.get(userRef);
        if (existingUserSnap.exists) {
          const cur = existingUserSnap.data() as UserDoc;
          if (cur.status !== 'REJECTED') {
            throw new Error('ALREADY_ONBOARDED');
          }
          // Release old index reservation if changing index after rejection
          if (cur.normalizedIndex && cur.normalizedIndex !== normalizedIndex) {
            tx.delete(adminDb.collection('indexReservations').doc(cur.normalizedIndex));
          }
        }

        const idxRef = adminDb.collection('indexReservations').doc(normalizedIndex);
        const idxSnap = await tx.get(idxRef);
        if (idxSnap.exists && idxSnap.data()?.uid !== ctx.uid) {
          throw new Error('INDEX_TAKEN');
        }

        const profileData: UserDoc = {
          uid: ctx.uid,
          fullName: fullName.trim(),
          displayName: buildDisplayName(fullName),
          email: ctx.email,
          role: 'STUDENT',
          indexNumber: indexNumber.trim(),
          normalizedIndex,
          facultyId: DEFAULT_FACULTY_ID,
          departmentId,
          contactNumber: contactNumber.trim(),
          photoURL: photoURL?.trim() || '',
          status: autoApprove ? 'APPROVED' : 'PENDING',
          statusReason: '',
          suspendedUntil: null,
          orderingPausedUntil: null,
          noShowStrikes: [],
          createdAt: existingUserSnap.exists
            ? (existingUserSnap.data() as UserDoc).createdAt
            : nowIso,
          updatedAt: nowIso,
          approvedAt: autoApprove ? nowIso : null,
          approvedBy: autoApprove ? 'system-auto' : null,
        };

        tx.set(idxRef, { uid: ctx.uid, createdAt: nowIso });
        tx.set(userRef, profileData, { merge: true });
        createdProfile = profileData;
      });

      if (createdProfile) {
        await createNotification({
          userId: ctx.uid,
          title: autoApprove ? 'Welcome to FoT Smart Canteen' : 'Registration Submitted for Approval',
          body: autoApprove
            ? 'Your @stu.cmb.ac.lk account is verified and approved. You can now pre-order meals.'
            : 'Your registration has been received and is awaiting canteen manager approval.',
          type: 'ACCOUNT_STATUS',
          link: autoApprove ? '/home' : '/pending',
        }).catch(() => {});
      }

      res.status(201).json({ ok: true, profile: createdProfile });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INDEX_TAKEN') {
        res.status(409).json({
          error: 'This index number is already registered to another student account.',
        });
        return;
      }
      if (msg === 'ALREADY_ONBOARDED') {
        res.status(409).json({ error: 'Profile already exists.' });
        return;
      }
      res.status(500).json({ error: msg || 'Failed to complete onboarding.' });
    }
  }
);

authRouter.patch('/profile', requireAuth, async (req, res) => {
  try {
    const ctx = req.authContext!;
    if (!ctx.userDoc) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
      return;
    }

    const { fullName, contactNumber, photoURL } = parsed.data;
    const nowIso = new Date().toISOString();
    const patch = {
      fullName: fullName.trim(),
      displayName: buildDisplayName(fullName),
      contactNumber: contactNumber.trim(),
      photoURL: photoURL?.trim() ?? ctx.userDoc.photoURL ?? '',
      updatedAt: nowIso,
    };

    await adminDb.collection('users').doc(ctx.uid).update(patch);
    res.json({ ok: true, profile: { ...ctx.userDoc, ...patch } });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update profile.' });
  }
});

authRouter.post('/academic-request', requireAuth, async (req, res) => {
  try {
    const ctx = req.authContext!;
    if (!ctx.userDoc) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    const { requestedDepartmentId, requestedIndexNumber, reason } = req.body as {
      requestedDepartmentId?: string;
      requestedIndexNumber?: string;
      reason?: string;
    };
    if (!reason || reason.trim().length < 5) {
      res.status(400).json({ error: 'Please explain why the academic change is needed.' });
      return;
    }
    const ref = adminDb.collection('academicRequests').doc();
    await ref.set({
      id: ref.id,
      uid: ctx.uid,
      studentEmail: ctx.email,
      currentDepartmentId: ctx.userDoc.departmentId || '',
      currentIndexNumber: ctx.userDoc.normalizedIndex || '',
      requestedDepartmentId: requestedDepartmentId || ctx.userDoc.departmentId || '',
      requestedIndexNumber: requestedIndexNumber
        ? normalizeIndexNumber(requestedIndexNumber)
        : ctx.userDoc.normalizedIndex || '',
      reason: reason.trim(),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ ok: true, id: ref.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit request.' });
  }
});
