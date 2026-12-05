import { randomUUID } from 'node:crypto';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Config } from './config.js';

export interface Connection {
  db: Firestore;
  close: () => Promise<void>;
}

export function connect({ projectId, credentialsPath }: Pick<Config, 'projectId' | 'credentialsPath'>): Connection {
  const app = initializeApp(
    { projectId, ...(credentialsPath && { credential: cert(credentialsPath) }) },
    randomUUID(),
  );
  const db = getFirestore(app);
  db.settings({ useBigInt: true });
  return {
    db,
    close: async () => {
      await db.terminate();
      await deleteApp(app);
    },
  };
}
