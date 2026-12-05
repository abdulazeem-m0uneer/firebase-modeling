import type { CollectionReference, DocumentReference, DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { createLimiter } from './limiter.js';
import { addDocument, newShape, renderFields, type SchemaFields, type Shape } from './types.js';

const BATCH_SIZE = 300;

export interface CrawlOptions {
  /** Maximum Firestore calls in flight. */
  concurrency: number;
  /** Maximum documents whose fields are read per collection; all of them when omitted. */
  limit?: number;
}

export type Schema = Record<string, SchemaFields>;

/** Walks every collection and subcollection without writing anything. */
export async function crawl(db: Firestore, { concurrency, limit }: CrawlOptions): Promise<Schema> {
  const shapes = new Map<string, Shape>();
  const withSlot = createLimiter(concurrency);
  let failure: Error | undefined;

  // Only single Firestore calls take a slot, never the recursion, so deep trees cannot deadlock.
  const read = <T>(path: string, call: () => Promise<T>): Promise<T> =>
    withSlot(async () => {
      if (failure) throw failure;
      try {
        return await call();
      } catch (cause) {
        failure ??= new Error(`Failed to read ${path}: ${(cause as Error).message}`, { cause });
        throw failure;
      }
    });

  async function readFields(collection: CollectionReference, refs: DocumentReference[], shape: Shape): Promise<void> {
    const add = (snapshots: DocumentSnapshot[]) => {
      for (const snapshot of snapshots) {
        const data = snapshot.data();
        if (data) addDocument(shape, data);
      }
    };
    // A limited query returns existing documents only, so missing ones cost no extra calls.
    if (limit !== undefined) return add((await read(collection.path, () => collection.limit(limit).get())).docs);
    for (let start = 0; start < refs.length; start += BATCH_SIZE) {
      const batch = refs.slice(start, start + BATCH_SIZE);
      add(await read(collection.path, () => db.getAll(...batch)));
    }
  }

  async function visit(collection: CollectionReference, key: string): Promise<void> {
    let shape = shapes.get(key);
    if (!shape) shapes.set(key, (shape = newShape()));
    // listDocuments also returns missing documents, which can still own subcollections.
    const refs = await read(collection.path, () => collection.listDocuments());
    await readFields(collection, refs, shape);
    await Promise.all(
      refs.map(async (ref) => {
        const subcollections = await read(ref.path, () => ref.listCollections());
        await Promise.all(subcollections.map((sub) => visit(sub, `${key}/{document}/${sub.id}`)));
      }),
    );
  }

  const roots = await read('the root collections', () => db.listCollections());
  await Promise.all(roots.map((root) => visit(root, root.id)));

  const sorted = [...shapes].sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(sorted.map(([key, shape]) => [key, renderFields(shape)]));
}
