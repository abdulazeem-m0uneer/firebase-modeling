import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseConfig } from '../../src/config.js';

const emulator = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', GCLOUD_PROJECT: 'demo-schema' };

describe('config', () => {
  it('has defaults', () => {
    assert.deepEqual(parseConfig([], emulator), {
      out: path.join(homedir(), 'schema.json'),
      concurrency: 10,
      limit: undefined,
      projectId: 'demo-schema',
      credentialsPath: undefined,
    });
  });

  it('reads every flag', () => {
    const config = parseConfig(['--out', 'x.json', '--limit', '5', '--concurrency=2', '--project', 'p'], emulator);
    assert.deepEqual(config, {
      out: path.resolve('x.json'), limit: 5, concurrency: 2, projectId: 'p', credentialsPath: undefined,
    });
  });

  it('takes credentials from either variable, the standard one first', () => {
    assert.equal(parseConfig([], { adminsdkJSONFullPath: '/old.json' }).credentialsPath, '/old.json');
    assert.equal(
      parseConfig([], { adminsdkJSONFullPath: '/old.json', GOOGLE_APPLICATION_CREDENTIALS: '/new.json' }).credentialsPath,
      '/new.json',
    );
  });

  it('ignores credentials when the emulator is set', () => {
    assert.equal(parseConfig([], { ...emulator, GOOGLE_APPLICATION_CREDENTIALS: '/k.json' }).credentialsPath, undefined);
  });

  it('needs a project for the emulator', () => {
    assert.throws(() => parseConfig([], { FIRESTORE_EMULATOR_HOST: 'h:1' }), /--project/);
  });

  for (const value of ['0', '-1', '1.5', 'abc', '', ' ', '1e999']) {
    it(`rejects --limit=${JSON.stringify(value)}`, () => {
      assert.throws(() => parseConfig([`--limit=${value}`], emulator), /--limit must be a positive integer/);
    });
  }

  it('rejects a bad concurrency, an unknown flag, a stray argument and an empty --out', () => {
    assert.throws(() => parseConfig(['--concurrency=0'], emulator), /--concurrency/);
    assert.throws(() => parseConfig(['--nope'], emulator), /nope/);
    assert.throws(() => parseConfig(['extra'], emulator), /extra/);
    assert.throws(() => parseConfig(['--out='], emulator), /--out/);
  });
});
