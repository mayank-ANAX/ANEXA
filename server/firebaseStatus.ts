import fs from 'fs';
import path from 'path';

export interface FirebaseStatus {
  configured: boolean;
  firestoreConfigured: boolean;
  storageConfigured: boolean;
  storageBucket: string;
}

export function getFirebaseIntegrationStatus(): FirebaseStatus {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return { configured: false, firestoreConfigured: false, storageConfigured: false, storageBucket: '' };
    }
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      storageBucket?: string;
    };
    const validProject = Boolean(raw.projectId) && raw.projectId !== 'remixed-project-id';
    const firestoreConfigured = validProject && Boolean(raw.firestoreDatabaseId);
    const storageConfigured = validProject && Boolean(raw.storageBucket);
    return {
      configured: validProject,
      firestoreConfigured,
      storageConfigured,
      storageBucket: storageConfigured ? String(raw.storageBucket) : '',
    };
  } catch {
    return { configured: false, firestoreConfigured: false, storageConfigured: false, storageBucket: '' };
  }
}
