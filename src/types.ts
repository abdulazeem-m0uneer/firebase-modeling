import { DocumentReference, FieldValue, GeoPoint, Timestamp } from 'firebase-admin/firestore';

// firebase-admin does not export the VectorValue class, so take it from an instance.
const VectorValue = FieldValue.vector([0]).constructor;

/** Everything seen at one position of a document, merged across documents. */
export interface Shape {
  types: Set<string>;
  fields: Map<string, Shape>;
  items?: Shape;
}

export type SchemaValue = string | SchemaFields | AnnotatedValue;
export type SchemaFields = { [field: string]: SchemaValue };
/** Used when a nested description cannot be told apart from the type names alone. */
export type AnnotatedValue = { $types: string; $fields?: SchemaFields; $items?: AnnotatedValue };

export const newShape = (): Shape => ({ types: new Set(), fields: new Map() });

export function addDocument(shape: Shape, data: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(data)) {
    let field = shape.fields.get(name);
    if (!field) shape.fields.set(name, (field = newShape()));
    addValue(field, value);
  }
}

function addValue(shape: Shape, value: unknown): void {
  const type = typeName(value);
  shape.types.add(type);
  if (type === 'Map') addDocument(shape, value as Record<string, unknown>);
  if (type === 'Array') {
    const items = (shape.items ??= newShape());
    for (const item of value as unknown[]) addValue(items, item);
  }
}

function typeName(value: unknown): string {
  if (value === null) return 'Null';
  switch (typeof value) {
    case 'string':
      return 'String';
    case 'boolean':
      return 'Boolean';
    // The client is configured with useBigInt, so only stored integers arrive as bigint.
    case 'bigint':
      return 'Integer';
    case 'number':
      return 'Double';
    case 'object':
      if (Array.isArray(value)) return 'Array';
      if (value instanceof Timestamp) return 'Timestamp';
      if (value instanceof GeoPoint) return 'GeoPoint';
      if (value instanceof DocumentReference) return 'Reference';
      if (value instanceof VectorValue) return 'Vector';
      if (value instanceof Uint8Array) return 'Bytes';
      if (Object.getPrototypeOf(value) === Object.prototype) return 'Map';
  }
  throw new Error(`Unsupported Firestore value of JavaScript type ${typeof value}`);
}

export function renderFields(shape: Shape): SchemaFields {
  const sorted = [...shape.fields].sort(([a], [b]) => (a < b ? -1 : 1));
  // fromEntries defines own properties, so a field named "__proto__" survives.
  return Object.fromEntries(sorted.map(([name, field]) => [name, renderValue(field)]));
}

function renderValue(shape: Shape): SchemaValue {
  const types = typeLabel(shape);
  const fields = shape.fields.size ? renderFields(shape) : undefined;
  const items = shape.items?.fields.size ? renderItems(shape.items) : undefined;
  if (!items) {
    if (!fields) return types;
    if (types === 'Map') return fields;
  }
  return { $types: types, ...(fields && { $fields: fields }), ...(items && { $items: items }) };
}

/** Firestore arrays cannot hold arrays, so array items only ever nest through maps. */
const renderItems = (items: Shape): AnnotatedValue => ({ $types: typeLabel(items), $fields: renderFields(items) });

function typeLabel(shape: Shape): string {
  return [...shape.types]
    .sort()
    .map((type) => (type === 'Array' && shape.items?.types.size ? `Array<${typeLabel(shape.items)}>` : type))
    .join(' | ');
}
