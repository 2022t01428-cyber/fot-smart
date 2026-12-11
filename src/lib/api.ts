import { auth } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'FoT-Canteen');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const currentUser = auth.currentUser;
  if (currentUser && !headers.has('X-Firebase-Auth')) {
    try {
      const token = await currentUser.getIdToken();
      if (token) headers.set('X-Firebase-Auth', token);
    } catch {
      // Fallback to httpOnly session cookie if getIdToken fails
    }
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const details =
      typeof data === 'object' && data && 'details' in data
        ? (data as { details: unknown }).details
        : undefined;
    throw new ApiError(msg, res.status, details);
  }

  return data as T;
}
