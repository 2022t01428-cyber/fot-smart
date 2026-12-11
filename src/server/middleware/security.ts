import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { adminAuth, adminDb, fetchUserDocViaUserToken, isPermissionOrCredError } from '../firebaseAdmin.ts';
import type { Role, UserDoc } from '../../shared/types.ts';

export const SESSION_COOKIE_NAME = 'fot_canteen_session';
export const CSRF_COOKIE_NAME = 'fot_canteen_csrf';

// Ephemeral fallback secret if env var is not configured
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getCollectionTokenSecret(): string {
  return process.env.COLLECTION_TOKEN_SECRET?.trim() || process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

const ROLE_WEIGHT: Record<Role, number> = {
  STUDENT: 1,
  STAFF: 2,
  MANAGER: 3,
  SUPER_ADMIN: 4,
};

export interface AuthContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  providerId: string;
  role: Role;
  userDoc: UserDoc | null;
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthContext;
    }
  }
}

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function rateLimit(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const uidPart = req.authContext?.uid || 'anon';
    const key = `${bucketName}:${ip}:${uidPart}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
      return;
    }

    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

export function setCookieCompat(
  res: Response,
  name: string,
  value: string,
  maxAgeMs: number,
  httpOnly: boolean
) {
  const isHttps = Boolean(process.env.APP_URL?.startsWith('https://')) || process.env.NODE_ENV === 'production';
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=/`,
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (httpOnly) parts.push('HttpOnly');
  if (isHttps) {
    parts.push('Secure');
    parts.push('SameSite=None');
    parts.push('Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  const existing = res.getHeader('Set-Cookie');
  const cookieStr = parts.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function clearCookieCompat(res: Response, name: string) {
  const isHttps = Boolean(process.env.APP_URL?.startsWith('https://')) || process.env.NODE_ENV === 'production';
  const parts = [`${name}=`, `Path=/`, `Max-Age=0`, 'HttpOnly'];
  if (isHttps) {
    parts.push('Secure');
    parts.push('SameSite=None');
    parts.push('Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  const existing = res.getHeader('Set-Cookie');
  const cookieStr = parts.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

function collectExpectedHosts(req: Request): Set<string> {
  const expected = new Set<string>();
  const addHostHeader = (val: string | string[] | undefined) => {
    if (!val) return;
    const raw = Array.isArray(val) ? val.join(',') : val;
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (trimmed) expected.add(trimmed);
    }
  };
  addHostHeader(req.headers['x-forwarded-host']);
  addHostHeader(req.headers.host);

  if (process.env.APP_URL) {
    try {
      const appHost = new URL(process.env.APP_URL).host;
      expected.add(appHost);
      // Support both ais-dev-* and ais-pre-* preview/shared hostnames for the same app
      if (appHost.startsWith('ais-dev-')) {
        expected.add(appHost.replace(/^ais-dev-/, 'ais-pre-'));
      } else if (appHost.startsWith('ais-pre-')) {
        expected.add(appHost.replace(/^ais-pre-/, 'ais-dev-'));
      }
    } catch {
      // ignore invalid APP_URL
    }
  }
  return expected;
}

export function csrfGuard(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  // Cron routes authenticate with CRON_SECRET
  if (req.path.startsWith('/api/cron/')) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const expectedHosts = collectExpectedHosts(req);
  if (origin && expectedHosts.size > 0) {
    try {
      const originHost = new URL(origin).host;
      if (!expectedHosts.has(originHost)) {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Malformed origin header.' });
      return;
    }
  }

  // Require either Firebase Auth header, Bearer Authorization, or explicit X-Requested-With / CSRF header
  const hasFirebaseAuth = Boolean(req.headers['x-firebase-auth']);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasRequestedWith = req.headers['x-requested-with'] === 'FoT-Canteen';
  if (!hasFirebaseAuth && !hasBearer && !hasRequestedWith) {
    res.status(403).json({ error: 'Missing required CSRF protection header.' });
    return;
  }

  next();
}

export async function authenticateRequest(req: Request): Promise<AuthContext | null> {
  const firebaseAuthHeader = req.headers['x-firebase-auth'];
  const authHeader = req.headers.authorization;
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME];

  let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>> | null = null;
  let rawBearerToken: string | null = null;

  const customToken =
    typeof firebaseAuthHeader === 'string'
      ? firebaseAuthHeader.trim()
      : Array.isArray(firebaseAuthHeader)
      ? firebaseAuthHeader[0]?.trim()
      : undefined;

  if (customToken) {
    rawBearerToken = customToken;
    decoded = await adminAuth.verifyIdToken(customToken);
  } else if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      rawBearerToken = token;
      decoded = await adminAuth.verifyIdToken(token);
    }
  } else if (sessionCookie) {
    decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
  }

  if (!decoded) return null;

  const uid = decoded.uid;
  const email = (decoded.email || '').toLowerCase();
  const emailVerified = Boolean(decoded.email_verified);
  const providerId = decoded.firebase?.sign_in_provider || 'unknown';
  const claimRole = decoded.role as Role | undefined;

  let userDoc: UserDoc | null = null;
  try {
    const snap = await adminDb.collection('users').doc(uid).get();
    if (snap.exists) {
      userDoc = { uid, ...(snap.data() as Omit<UserDoc, 'uid'>) };
    }
  } catch (err) {
    if (!isPermissionOrCredError(err)) throw err;
    if (rawBearerToken) {
      userDoc = await fetchUserDocViaUserToken(uid, rawBearerToken);
    }
  }

  // Role comes from trusted custom claim first, or verified server userDoc role
  const role: Role = claimRole || userDoc?.role || 'STUDENT';

  const ctx: AuthContext = {
    uid,
    email,
    emailVerified,
    providerId,
    role,
    userDoc,
  };
  req.authContext = ctx;
  return ctx;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}

export async function requireStudent(req: Request, res: Response, next: NextFunction) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    if (!ctx.emailVerified || !ctx.email.endsWith('@stu.cmb.ac.lk')) {
      res.status(403).json({
        error: 'Access restricted. Please sign in with your University of Colombo student email (@stu.cmb.ac.lk).',
      });
      return;
    }
    if (!ctx.userDoc) {
      res.status(403).json({ error: 'Complete onboarding before placing orders.' });
      return;
    }
    if (ctx.userDoc.status !== 'APPROVED') {
      res.status(403).json({ error: `Account is currently ${ctx.userDoc.status.toLowerCase()}.` });
      return;
    }
    if (ctx.userDoc.suspendedUntil && new Date(ctx.userDoc.suspendedUntil).getTime() > Date.now()) {
      res.status(403).json({
        error: `Account suspended until ${ctx.userDoc.suspendedUntil}.`,
      });
      return;
    }
    if (ctx.userDoc.orderingPausedUntil && new Date(ctx.userDoc.orderingPausedUntil).getTime() > Date.now()) {
      res.status(403).json({
        error: `Ordering is temporarily paused due to no-show strikes until ${ctx.userDoc.orderingPausedUntil}.`,
      });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: 'Session verification failed.' });
  }
}

export function requireRole(minRole: 'STAFF' | 'MANAGER' | 'SUPER_ADMIN') {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = await authenticateRequest(req);
      if (!ctx) {
        res.status(401).json({ error: 'Admin authentication required.' });
        return;
      }
      if (ctx.userDoc?.isDisabled) {
        res.status(403).json({ error: 'This staff account has been disabled.' });
        return;
      }
      const userWeight = ROLE_WEIGHT[ctx.role] || 0;
      const neededWeight = ROLE_WEIGHT[minRole];
      if (userWeight < neededWeight) {
        res.status(403).json({ error: 'Access denied. Insufficient role permissions.' });
        return;
      }
      next();
    } catch {
      res.status(401).json({ error: 'Admin session verification failed.' });
    }
  };
}

export function verifyCronSecret(req: Request, res: Response, next: NextFunction) {
  const configured = process.env.CRON_SECRET?.trim();
  const customHeader = typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'].trim() : '';
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const bearerToken = /^Bearer\s+(.+)$/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
  const provided = customHeader || bearerToken;
  if (!configured) {
    res.status(503).json({ error: 'CRON_SECRET is not configured on this server.' });
    return;
  }
  if (!provided || provided !== configured) {
    res.status(401).json({ error: 'Invalid cron authorization.' });
    return;
  }
  next();
}
