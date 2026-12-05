import type { Firestore } from 'firebase-admin/firestore';
export const connect = (_options: { projectId?: string }) => ({ db: undefined as unknown as Firestore, close: async (): Promise<void> => {} });
