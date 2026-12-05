import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, beforeEach, describe, it } from 'node:test';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, GeoPoint, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { crawl } from '../../src/crawl.js';
import { connect } from '../../src/firestore.js';

const run = promisify(execFile);
const projectId = 'demo-schema';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const cli = path.resolve(__dirname, '../../src/cli.js');

describe('against the Firestore emulator', () => {
  let app: App;
  let db: Firestore;
  let reader: Awaited<ReturnType<typeof connect>>;
  let dir: string;

  before(async () => {
    assert.ok(host, 'FIRESTORE_EMULATOR_HOST must be set: run npm run test:emulator');
    app = initializeApp({ projectId }, 'seed');
    db = getFirestore(app);
    reader = connect({ projectId });
    dir = await mkdtemp(path.join(tmpdir(), 'schema-test-'));
  });

  beforeEach(async () => {
    const response = await fetch(`http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`, {
      method: 'DELETE',
    });
    assert.ok(response.ok);
  });

  after(async () => {
    await reader.close();
    await deleteApp(app);
    await rm(dir, { recursive: true, force: true });
  });

  const scan = (options: { limit?: number; concurrency?: number } = {}) =>
    crawl(reader.db, { concurrency: 4, ...options });

  async function seedTree() {
    await db.doc('testCollection/a').set({
      stringField: 's', nullField: null, geoPointField: new GeoPoint(1, 2), arrayField: [1], booleanField: true,
      integerField: 1, doubleField: 1.5, refField: db.doc('x/y'), timestampField: Timestamp.now(), mapField: { k: 'v' },
    });
    await db.doc('testCollection/b').set({ stringField: 2 });
    await db.doc('testCollection/a/testSubCollection/c').set({ sub: 'x' });
    await db.doc('testCollection/b/testSubCollection/d').set({ other: true });
    await db.doc('testCollection/a/anotherSubCollection/e/subOfSubCollection/f').set({ deep: 'x' });
  }

  const expectedTree = {
    testCollection: {
      arrayField: 'Array<Integer>', booleanField: 'Boolean', doubleField: 'Double', geoPointField: 'GeoPoint',
      integerField: 'Integer', mapField: { k: 'String' }, nullField: 'Null', refField: 'Reference',
      stringField: 'Integer | String', timestampField: 'Timestamp',
    },
    'testCollection/{document}/anotherSubCollection': {},
    'testCollection/{document}/anotherSubCollection/{document}/subOfSubCollection': { deep: 'String' },
    'testCollection/{document}/testSubCollection': { other: 'Boolean', sub: 'String' },
  };

  it('maps nested collections under {document} keys, including those under missing documents', async () => {
    await seedTree();
    const schema = await scan();
    assert.deepEqual(schema, expectedTree);
    assert.deepEqual(Object.keys(schema), Object.keys(expectedTree));
  });

  it('gives the same result with a concurrency of one', async () => {
    await seedTree();
    assert.deepEqual(await scan({ concurrency: 1 }), expectedTree);
  });

  it('returns an empty schema for an empty database', async () => {
    assert.deepEqual(await scan(), {});
  });

  it('reads past one batch of documents', async () => {
    const batch = db.batch();
    for (let i = 0; i < 450; i++) batch.set(db.doc(`many/d${String(i).padStart(3, '0')}`), { [i === 449 ? 'last' : 'n']: 1 });
    await batch.commit();
    assert.deepEqual(await scan(), { many: { last: 'Integer', n: 'Integer' } });
  });

  it('reads fields from at most `limit` documents and still finds every subcollection', async () => {
    await db.doc('c/a').set({ first: 1 });
    await db.doc('c/b').set({ second: 1 });
    await db.doc('c/z/sub/s').set({ found: 1 });
    assert.deepEqual(await scan({ limit: 1 }), { c: { first: 'Integer' }, 'c/{document}/sub': { found: 'Integer' } });
  });

  it('does not count missing documents against the limit', async () => {
    await db.doc('c/a/sub/s').set({ x: 1 });
    await db.doc('c/b').set({ real: 1 });
    assert.deepEqual((await scan({ limit: 1 })).c, { real: 'Integer' });
  });

  it('names the failing path when a read fails', async () => {
    await seedTree();
    const broken = connect({ projectId });
    await broken.close();
    await assert.rejects(crawl(broken.db, { concurrency: 2 }), /Failed to read/);
  });

  it('CLI writes schema.json and leaves the database unchanged', async () => {
    await seedTree();
    const snapshot = async () => {
      const groups = ['testCollection', 'testSubCollection', 'anotherSubCollection', 'subOfSubCollection'];
      const found = await Promise.all(groups.map((group) => db.collectionGroup(group).get()));
      return found.flatMap((query) => query.docs.map((d) => `${d.ref.path}@${d.updateTime.toMillis()}`));
    };
    const original = await snapshot();
    assert.equal(original.length, 5);
    const out = path.join(dir, 'schema.json');
    const { stdout } = await run(process.execPath, [cli, '--project', projectId, '--out', out], { cwd: dir });
    assert.deepEqual(JSON.parse(await readFile(out, 'utf8')), expectedTree);
    assert.match(stdout, /4 collection paths/);
    assert.deepEqual(await snapshot(), original);
    assert.deepEqual(await readdir(dir), ['schema.json']);
  });

  it('CLI exits non-zero and keeps the previous output when the database is unreachable', async () => {
    const out = path.join(dir, 'kept.json');
    await writeFile(out, 'previous');
    await assert.rejects(
      run(process.execPath, [cli, '--project', projectId, '--out', out], {
        cwd: dir,
        env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' },
        timeout: 90_000,
      }),
      (error: { code: number; stderr: string }) => error.code === 1 && /Failed to read/.test(error.stderr),
    );
    assert.equal(await readFile(out, 'utf8'), 'previous');
  });

  it('CLI exits non-zero and leaves no temp file when the output cannot be written', async () => {
    const target = await mkdtemp(path.join(dir, 'out-'));
    await writeFile(path.join(target, 'keep'), '');
    const before = await readdir(dir);
    await assert.rejects(run(process.execPath, [cli, '--project', projectId, '--out', target], { cwd: dir }));
    assert.deepEqual(await readdir(dir), before);
    await access(path.join(target, 'keep'));
  });

  it('CLI reports a bad flag without a stack trace', async () => {
    await assert.rejects(
      run(process.execPath, [cli, '--limit', 'zero'], { cwd: dir }),
      (error: { stderr: string }) => /--limit must be/.test(error.stderr) && !/\n\s+at /.test(error.stderr),
    );
  });
});
