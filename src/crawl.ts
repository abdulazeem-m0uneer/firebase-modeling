import type { Firestore } from 'firebase-admin/firestore';
export const crawl = async (_db: Firestore, _options: { concurrency: number; limit?: number }): Promise<Record<string, unknown>> => ({});
