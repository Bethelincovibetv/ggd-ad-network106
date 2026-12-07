import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { initializeFirestore, getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// CRITICAL: Initialize Firestore using the configured database ID
// with auto-detect long polling and ignoreUndefinedProperties for seamless connectivity
const firestoreDbId = (firebaseConfig as any)?.firestoreDatabaseId?.trim() || undefined;

export const db = (() => {
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    }, firestoreDbId);
  } catch {
    return getFirestore(app, firestoreDbId);
  }
})();

export const auth = getAuth(app);
export const storage = getStorage(app);
export { app, firebaseConfig };

export interface FirebaseEnvironmentInfo {
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  authDomain: string;
  isConfigured: boolean;
}

export function getFirebaseEnvironmentInfo(): FirebaseEnvironmentInfo {
  const cfg = firebaseConfig as Record<string, string | undefined>;
  const projectId = String(cfg?.projectId || '').trim();
  const firestoreDatabaseId = String(cfg?.firestoreDatabaseId || '(default)').trim();
  const storageBucket = String(cfg?.storageBucket || '').trim();
  const authDomain = String(cfg?.authDomain || '').trim();
  return {
    projectId,
    firestoreDatabaseId,
    storageBucket,
    authDomain,
    isConfigured: Boolean(projectId && storageBucket),
  };
}

let isAuthInitializing = false;
export async function ensureFirebaseAuth() {
  try {
    if (!auth.currentUser && !isAuthInitializing) {
      isAuthInitializing = true;
      await signInAnonymously(auth);
    }
    return auth.currentUser;
  } catch {
    // Non-fatal: anonymous auth can gracefully retry in the background
    return null;
  } finally {
    isAuthInitializing = false;
  }
}

export async function getFirebaseAuthUid(): Promise<string | null> {
  const user = await ensureFirebaseAuth();
  return user?.uid || auth.currentUser?.uid || null;
}

// Background ensure auth
ensureFirebaseAuth().catch(() => {});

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
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.warn('Firestore Operation Info: ', errInfo.error);
  return errInfo;
}

// Graceful connection check that avoids blocking or throwing unhandled unavailable errors
export async function testFirestoreConnection() {
  try {
    await ensureFirebaseAuth();
    const snap = await getDocFromServer(doc(db, 'test', 'connection'));
    return snap.exists();
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

// Non-blocking connection health ping
if (typeof window !== 'undefined') {
  setTimeout(() => {
    testFirestoreConnection().catch(() => {});
  }, 1000);
}

export default app;
