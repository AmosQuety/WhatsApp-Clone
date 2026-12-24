import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

/**
 * Firebase Admin setup.
 *
 * - Production / local dev: reads the service account JSON file named by
 *   FIREBASE_SERVICE_ACCOUNT_PATH (default ./service-account.json).
 * - Emulator (tests, CI): when FIRESTORE_EMULATOR_HOST is set, no credentials
 *   are needed and the project id comes from FIREBASE_PROJECT_ID / GCLOUD_PROJECT.
 */
function init() {
  if (admin.apps.length) return;

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET || (projectId ? `${projectId}.appspot.com` : undefined);

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    admin.initializeApp({ projectId: projectId || 'demo-prism', storageBucket });
    return;
  }

  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './service-account.json';
  const absolutePath = path.resolve(process.cwd(), serviceAccountPath);

  if (!fs.existsSync(absolutePath)) {
    console.warn(
      `Firebase service account not found at ${serviceAccountPath}. ` +
        'Firestore features are disabled until you add it (see backend/README.md).'
    );
    return;
  }

  try {
    const serviceAccount = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: projectId || serviceAccount.project_id,
      storageBucket: storageBucket || `${serviceAccount.project_id}.appspot.com`,
    });
    console.log('Firebase Admin initialized with service account.');
  } catch (error) {
    console.warn('Failed to initialize Firebase Admin with service account:', error);
  }
}

init();

export const isFirebaseReady = () => admin.apps.length > 0;

// Exported services (null when Firebase is not configured; routes answer 503 then).
export const db: admin.firestore.Firestore = admin.apps.length ? admin.firestore() : (null as any);
export const auth: admin.auth.Auth = admin.apps.length ? admin.auth() : (null as any);
export const storage: admin.storage.Storage = admin.apps.length ? admin.storage() : (null as any);
export const FieldValue = admin.firestore.FieldValue;
export const Timestamp = admin.firestore.Timestamp;
