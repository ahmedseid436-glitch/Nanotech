import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  DatasetPeriod,
  ProcurementOrder,
  StockSku,
  WorkspaceActivityEntry,
} from './types/dashboard';
import type { KpiStatusOverride } from './components/KpiStatusUpdateModal';
import type { ThresholdAlertConfig } from './utils/alerts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const SHARED_OPERATIONS_WORKSPACE_ID = 'dkt_ethiopia_main';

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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export interface RemoteWorkspacePayload {
  datasetPeriod: DatasetPeriod;
  approvalOverrides: Record<string, 'Verified & Approved' | 'Pending Verification'>;
  kpiStatusOverrides: Record<string, KpiStatusOverride>;
  thresholdConfig: ThresholdAlertConfig;
  completedTaskIds: string[];
}

export interface SharedOperationsFirestorePayload {
  workspaceId: 'dkt_ethiopia_main';
  version: number;
  datasetPeriod: DatasetPeriod;
  approvalOverrides: Record<string, 'Verified & Approved' | 'Pending Verification'>;
  kpiStatusOverrides: Record<string, KpiStatusOverride>;
  thresholdConfig: ThresholdAlertConfig;
  completedTaskIds: string[];
  skus: StockSku[];
  orders: ProcurementOrder[];
  lastUpdatedBy: WorkspaceActivityEntry | Record<string, unknown>;
}

function stripUndefinedDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function syncUserProfileToFirestore(
  user: User,
  requestedRole: 'member' | 'viewer' = 'member'
): Promise<void> {
  if (!user.uid || !user.emailVerified) return;

  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  try {
    const userRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(userRef);
    const displayName = (
      user.displayName ||
      user.email?.split('@')[0] ||
      'Operations User'
    ).slice(0, 120);
    const photoURL = (user.photoURL || '').slice(0, 500);

    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        role: requestedRole,
        department: 'Operations Department',
        ...(photoURL ? { photoURL } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  if (user.email) {
    try {
      const privRef = doc(db, 'users', user.uid, 'private', 'info');
      const privSnap = await getDoc(privRef);
      const safeEmail = user.email.slice(0, 200);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid: user.uid,
          email: safeEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privRef, {
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function loadWorkspaceFromFirestore(
  uid: string
): Promise<Partial<RemoteWorkspacePayload> | null> {
  const path = `workspaces/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<RemoteWorkspacePayload>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveWorkspaceToFirestore(
  uid: string,
  payload: RemoteWorkspacePayload
): Promise<void> {
  const path = `workspaces/${uid}`;
  const ref = doc(db, 'workspaces', uid);

  const boundedTaskIds = payload.completedTaskIds.slice(0, 30).map((id) => id.slice(0, 64));
  const boundedApprovals = stripUndefinedDeep(
    Object.fromEntries(Object.entries(payload.approvalOverrides).slice(0, 25))
  );
  const boundedOverrides = stripUndefinedDeep(
    Object.fromEntries(Object.entries(payload.kpiStatusOverrides).slice(0, 25))
  );
  const boundedThreshold = stripUndefinedDeep(payload.thresholdConfig);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        datasetPeriod: payload.datasetPeriod,
        approvalOverrides: boundedApprovals,
        kpiStatusOverrides: boundedOverrides,
        thresholdConfig: boundedThreshold,
        completedTaskIds: boundedTaskIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        datasetPeriod: payload.datasetPeriod,
        approvalOverrides: boundedApprovals,
        kpiStatusOverrides: boundedOverrides,
        thresholdConfig: boundedThreshold,
        completedTaskIds: boundedTaskIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeSharedOperationsFromFirestore(
  onData: (payload: SharedOperationsFirestorePayload) => void
): () => void {
  const path = `shared_operations/${SHARED_OPERATIONS_WORKSPACE_ID}`;
  const ref = doc(db, 'shared_operations', SHARED_OPERATIONS_WORKSPACE_ID);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      onData(snap.data() as SharedOperationsFirestorePayload);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveSharedOperationsToFirestore(
  payload: Omit<SharedOperationsFirestorePayload, 'workspaceId'>
): Promise<void> {
  const path = `shared_operations/${SHARED_OPERATIONS_WORKSPACE_ID}`;
  const ref = doc(db, 'shared_operations', SHARED_OPERATIONS_WORKSPACE_ID);

  const boundedTaskIds = payload.completedTaskIds.slice(0, 30).map((id) => id.slice(0, 64));
  const boundedApprovals = stripUndefinedDeep(
    Object.fromEntries(Object.entries(payload.approvalOverrides).slice(0, 25))
  );
  const boundedOverrides = stripUndefinedDeep(
    Object.fromEntries(Object.entries(payload.kpiStatusOverrides).slice(0, 25))
  );
  const boundedThreshold = stripUndefinedDeep(payload.thresholdConfig);
  const boundedSkus = stripUndefinedDeep(payload.skus.slice(0, 50));
  const boundedOrders = stripUndefinedDeep(payload.orders.slice(0, 50));
  const boundedActor = stripUndefinedDeep(
    Object.fromEntries(Object.entries(payload.lastUpdatedBy ?? {}).slice(0, 6))
  );
  const safeVersion = Math.max(1, Math.trunc(Number(payload.version) || 1));

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        workspaceId: SHARED_OPERATIONS_WORKSPACE_ID,
        version: safeVersion,
        datasetPeriod: payload.datasetPeriod,
        approvalOverrides: boundedApprovals,
        kpiStatusOverrides: boundedOverrides,
        thresholdConfig: boundedThreshold,
        completedTaskIds: boundedTaskIds,
        skus: boundedSkus,
        orders: boundedOrders,
        lastUpdatedBy: boundedActor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        version: safeVersion,
        datasetPeriod: payload.datasetPeriod,
        approvalOverrides: boundedApprovals,
        kpiStatusOverrides: boundedOverrides,
        thresholdConfig: boundedThreshold,
        completedTaskIds: boundedTaskIds,
        skus: boundedSkus,
        orders: boundedOrders,
        lastUpdatedBy: boundedActor,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
