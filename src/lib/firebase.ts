import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const hasValidConfig =
  Boolean(firebaseConfig?.projectId) &&
  firebaseConfig.projectId !== 'remixed-project-id' &&
  Boolean(firebaseConfig?.firestoreDatabaseId);

export const firebaseApp = hasValidConfig
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const db = firebaseApp
  ? getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId)
  : null;

export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const storage = firebaseApp ? getStorage(firebaseApp) : null;

export const isFirebaseConfigured = hasValidConfig;
export const firebaseStorageBucket = firebaseConfig?.storageBucket || '';
export const firebaseProjectId = firebaseConfig?.projectId || '';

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
  const current = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: current?.uid,
      email: current?.email,
      emailVerified: current?.emailVerified,
      isAnonymous: current?.isAnonymous,
      tenantId: current?.tenantId,
      providerInfo:
        current?.providerData?.map((provider) => ({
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

export async function testConnection(): Promise<void> {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export type ArtifactCategory =
  | 'submission_deck'
  | 'verification_pdf'
  | 'banner'
  | 'avatar'
  | 'backup'
  | 'other';

export interface FirebaseArtifactRecord {
  id: string;
  ownerId: string;
  organizationId: string;
  hackathonId?: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  category: ArtifactCategory;
  status: 'active' | 'archived' | 'deleted';
}

const MAX_ARTIFACT_BYTES = 26214400; // 25 MB, synced with firebase-blueprint.json & firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'artifact';
}

function assertValidId(value: string, label: string): void {
  if (!value || value.length > 128 || !ID_PATTERN.test(value)) {
    throw new Error(`Invalid ${label} format.`);
  }
}

export async function signInWithFirebaseGoogle() {
  if (!auth) throw new Error('Firebase is not configured.');
  const provider = new GoogleAuthProvider();
  return signInWithPopup(auth, provider);
}

export async function signOutFirebase() {
  if (!auth) return;
  await signOut(auth);
}

export async function ensureFirebaseUserProfile(): Promise<void> {
  if (!db || !auth?.currentUser) return;
  const user = auth.currentUser;
  assertValidId(user.uid, 'user ID');
  const path = `users/${user.uid}`;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        userId: user.uid,
        displayName: (user.displayName || 'ANEXA Member').slice(0, 120),
        email: (user.email || '').slice(0, 180),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (error) {
    // Existing profile updates should not fail onboarding; surface permission errors clearly.
    if (error instanceof Error && error.message.toLowerCase().includes('already exists')) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function uploadArtifactToFirebase(params: {
  file: File;
  organizationId: string;
  hackathonId?: string;
  category?: ArtifactCategory;
}): Promise<FirebaseArtifactRecord> {
  if (!db || !storage || !auth?.currentUser) {
    throw new Error('Sign in with Google to upload files to Firebase Storage.');
  }
  const user = auth.currentUser;
  assertValidId(user.uid, 'user ID');
  assertValidId(params.organizationId, 'organization ID');
  if (params.hackathonId) assertValidId(params.hackathonId, 'hackathon ID');

  if (params.file.size < 1 || params.file.size > MAX_ARTIFACT_BYTES) {
    throw new Error('File must be between 1 byte and 25 MB.');
  }

  const safeName = sanitizeFileName(params.file.name);
  const artifactId = `art_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `artifacts/${user.uid}/${artifactId}-${safeName}`.slice(0, 320);
  const fileRef = ref(storage, storagePath);

  await uploadBytes(fileRef, params.file, {
    contentType: (params.file.type || 'application/octet-stream').slice(0, 120),
  });
  const downloadUrl = await getDownloadURL(fileRef);

  const payload: Record<string, unknown> = {
    ownerId: user.uid,
    organizationId: params.organizationId,
    fileName: safeName.slice(0, 200),
    contentType: (params.file.type || 'application/octet-stream').slice(0, 120),
    sizeBytes: params.file.size,
    storagePath,
    downloadUrl: downloadUrl.slice(0, 1000),
    category: params.category || 'other',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.hackathonId) {
    payload.hackathonId = params.hackathonId;
  }

  const metaPath = `users/${user.uid}/artifacts/${artifactId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'artifacts', artifactId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, metaPath);
  }

  return {
    id: artifactId,
    ownerId: user.uid,
    organizationId: params.organizationId,
    hackathonId: params.hackathonId,
    fileName: String(payload.fileName),
    contentType: String(payload.contentType),
    sizeBytes: params.file.size,
    storagePath,
    downloadUrl: String(payload.downloadUrl),
    category: (params.category || 'other'),
    status: 'active',
  };
}

export async function listUserArtifactsFromFirebase(maxResults = 25): Promise<FirebaseArtifactRecord[]> {
  if (!db || !auth?.currentUser) return [];
  const uid = auth.currentUser.uid;
  const colPath = `users/${uid}/artifacts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'artifacts'),
      where('ownerId', '==', uid),
      limit(Math.min(Math.max(1, maxResults), 50))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<FirebaseArtifactRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

void testConnection();
