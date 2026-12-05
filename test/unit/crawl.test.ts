import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Firestore } from 'firebase-admin/firestore';
import { crawl } from '../../src/crawl.js';

describe('crawl', () => {
  it('stops calling Firestore after the first failed read', async () => {
    const listed: string[] = [];
    const root = (id: string) => ({
      id,
      path: id,
      listDocuments: () => {
        listed.push(id);
        return Promise.reject(new Error('denied'));
      },
    });
    const db = { listCollections: () => Promise.resolve([root('a'), root('b'), root('c')]) } as unknown as Firestore;
    await assert.rejects(crawl(db, { concurrency: 1 }), /Failed to read a: denied/);
    assert.deepEqual(listed, ['a']);
  });
});
