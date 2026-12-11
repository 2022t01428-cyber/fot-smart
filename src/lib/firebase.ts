import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  connectAuthEmulator,
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import {
  getStorage,
  connectStorageEmulator,
  ref,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCrQDTwpth_sWl4HiJAL6wBzOy1dEE20-0',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'unicanteen-83bc5.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'unicanteen-83bc5',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'unicanteen-83bc5.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '767498845669',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:767498845669:web:39abce023e164c96f4830c',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-9TMF8RL5R0',
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

let emulatorsConnected = false;
if (useEmulators && !emulatorsConnected && typeof window !== 'undefined') {
  emulatorsConnected = true;
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

const appCheckKey = import.meta.env.VITE_APP_CHECK_SITE_KEY;
if (appCheckKey && typeof window !== 'undefined') {
  try {
    initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaV3Provider(appCheckKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Ignore App Check initialization errors in unsupported preview sandboxes
  }
}

export function createUniversityGoogleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    hd: 'stu.cmb.ac.lk',
    prompt: 'select_account',
  });
  return provider;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
    }
  }
}
void testConnection();

export async function compressImageFile(
  file: File,
  maxWidth = 800,
  quality = 0.8
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/webp', quality);
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error('Image compression failed'));
          else resolve({ blob, dataUrl });
        },
        'image/webp',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Invalid image file'));
    };
    img.src = url;
  });
}

export async function uploadImageWithFallback(
  file: File,
  storagePath: string
): Promise<{ url: string; usedFallback: boolean }> {
  const { blob, dataUrl } = await compressImageFile(file, 720, 0.78);
  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, blob, { contentType: 'image/webp' });
    const url = await getDownloadURL(storageRef);
    return { url, usedFallback: false };
  } catch {
    // Graceful fallback if Firebase Storage bucket is not provisioned on free plan
    if (dataUrl.length <= 1800) {
      return { url: dataUrl, usedFallback: true };
    }
    const small = await compressImageFile(file, 96, 0.5);
    return { url: small.dataUrl.slice(0, 2000), usedFallback: true };
  }
}
