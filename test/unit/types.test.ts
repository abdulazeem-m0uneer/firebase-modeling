import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GeoPoint, Timestamp, FieldValue, getFirestore } from 'firebase-admin/firestore';
import { initializeApp } from 'firebase-admin/app';
import { addDocument, newShape, renderFields } from '../../src/types.js';

const db = getFirestore(initializeApp({ projectId: 'demo-schema' }, 'types-test'));

function schemaOf(...docs: Record<string, unknown>[]) {
  const shape = newShape();
  for (const doc of docs) addDocument(shape, doc);
  return renderFields(shape);
}

describe('types', () => {
  it('names every scalar type', () => {
    assert.deepEqual(
      schemaOf({
        s: 'a', n: null, b: false, i: 1n, d: 1, nan: Number.NaN,
        t: Timestamp.fromMillis(0), g: new GeoPoint(1, 2), r: db.doc('a/b'),
        y: Buffer.from('x'), v: FieldValue.vector([1, 2]),
      }),
      {
        b: 'Boolean', d: 'Double', g: 'GeoPoint', i: 'Integer', n: 'Null', nan: 'Double',
        r: 'Reference', s: 'String', t: 'Timestamp', v: 'Vector', y: 'Bytes',
      },
    );
  });

  it('keeps every type of a mixed field, sorted, in any document order', () => {
    const docs = [{ a: 'x' }, { a: null }, { a: 2n }, { a: 'y' }];
    assert.deepEqual(schemaOf(...docs), { a: 'Integer | Null | String' });
    assert.deepEqual(schemaOf(...docs.reverse()), { a: 'Integer | Null | String' });
  });

  it('merges nested maps across documents', () => {
    assert.deepEqual(schemaOf({ m: { a: 'x', deep: { b: 1n } } }, { m: { c: true, deep: { b: null } } }), {
      m: { a: 'String', c: 'Boolean', deep: { b: 'Integer | Null' } },
    });
  });

  it('shows empty maps and arrays by name', () => {
    assert.deepEqual(schemaOf({ m: {}, a: [] }), { a: 'Array', m: 'Map' });
  });

  it('lists array element types', () => {
    assert.deepEqual(schemaOf({ a: [1n, 'x'] }, { a: [] }, { a: [2n] }), { a: 'Array<Integer | String>' });
  });

  it('describes maps mixed with other types', () => {
    assert.deepEqual(schemaOf({ m: { k: 'x' } }, { m: null }, { e: {} }, { e: 'x' }), {
      e: 'Map | String',
      m: { $types: 'Map | Null', $fields: { k: 'String' } },
    });
  });

  it('describes maps inside arrays', () => {
    assert.deepEqual(schemaOf({ a: [{ k: 'x' }, { k: 1n, z: null }] }), {
      a: { $types: 'Array<Map>', $items: { $types: 'Map', $fields: { k: 'Integer | String', z: 'Null' } } },
    });
  });

  it('keeps array items and map fields of one field apart', () => {
    assert.deepEqual(schemaOf({ a: [{ k: 'x' }] }, { a: { j: 1n } }, { a: null }), {
      a: {
        $types: 'Array<Map> | Map | Null',
        $fields: { j: 'Integer' },
        $items: { $types: 'Map', $fields: { k: 'String' } },
      },
    });
  });

  it('keeps field names that collide with object internals', () => {
    const doc = JSON.parse('{"__proto__": "x", "constructor": "y", "toString": "z", "a]b[": "w"}') as Record<string, unknown>;
    assert.equal(
      JSON.stringify(schemaOf(doc)),
      '{"__proto__":"String","a]b[":"String","constructor":"String","toString":"String"}',
    );
  });

  it('renders no fields for no documents or empty documents', () => {
    assert.deepEqual(schemaOf(), {});
    assert.deepEqual(schemaOf({}), {});
  });

  it('rejects a value Firestore cannot hold', () => {
    assert.throws(() => schemaOf({ u: undefined }), /Unsupported Firestore value/);
  });
});
