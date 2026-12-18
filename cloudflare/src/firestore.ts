/**
 * Minimal Firestore REST client (v1) for the Worker: read documents and
 * commit a batch of writes atomically, with optional updateTime
 * preconditions for optimistic concurrency (what a transaction gave us
 * in Cloud Functions).
 */
import type { Env } from './env';
import { googleAccessToken } from './google';

type Value =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Record<string, Value> } }
  | { timestampValue: string };

export function toValue(v: unknown): Value {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v as Record<string, unknown>) } };
  throw new Error(`Unsupported Firestore value: ${typeof v}`);
}

export function toFields(obj: Record<string, unknown>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = toValue(v);
  return out;
}

export function fromValue(v: any): unknown {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields ?? {});
  return null;
}

export function fromFields(fields: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromValue(v);
  return out;
}

export interface Snapshot {
  exists: boolean;
  data: Record<string, any>;
  /** For updateTime preconditions; null when the doc does not exist. */
  updateTime: string | null;
}

export type Write =
  /** Full replace (set without merge). */
  | { set: string; data: Record<string, unknown>; ifUpdateTime?: string | null }
  /** Only the given top-level fields (set with merge / update). */
  | { merge: string; data: Record<string, unknown>; ifUpdateTime?: string | null; mustExist?: boolean; transforms?: Transform[] }
  /** Delete (no error when the doc is already gone). */
  | { remove: string };

/** Server-side field transforms (applied after the write's data). */
export type Transform =
  | { field: string; increment: number }
  | { field: string; arrayUnion: unknown[] }
  | { field: string; serverTime: true };

export interface QueryFilter {
  field: string;
  op: 'EQUAL' | 'GREATER_THAN_OR_EQUAL' | 'LESS_THAN' | 'IN' | 'ARRAY_CONTAINS';
  value: unknown;
}

export interface FindDoc {
  id: string;
  path: string;
  data: Record<string, any>;
}

export interface QueryDoc {
  /** Path under /documents, e.g. users/u1/fcmTokens/abc. */
  path: string;
  data: Record<string, any>;
  updateTime: string;
}

export interface QueryOptions {
  /** Search every collection with this id (collection group query). */
  allDescendants?: boolean;
  /** Equality filters (field == value), combined with AND. */
  where?: [string, unknown][];
  limit?: number;
  /** Only these fields (fewer bytes; still one read per document). */
  select?: string[];
  /** Continue after this document path (ordering is by document name). */
  startAfter?: string;
}

/** Random 20-char id, like Firestore's auto ids. */
export function autoId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export class Firestore {
  constructor(private readonly env: Env) {}

  private get root(): string {
    return `projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await googleAccessToken(this.env);
    return fetch(`https://firestore.googleapis.com/v1/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
  }

  async get(docPath: string): Promise<Snapshot> {
    const res = await this.call(`${this.root}/${docPath}`);
    if (res.status === 404) return { exists: false, data: {}, updateTime: null };
    if (!res.ok) throw new Error(`Firestore get ${docPath}: ${res.status} ${await res.text()}`);
    const doc = (await res.json()) as { fields?: Record<string, any>; updateTime: string };
    return { exists: true, data: fromFields(doc.fields ?? {}), updateTime: doc.updateTime };
  }

  /**
   * Atomic batch. Returns false when a precondition failed (someone else
   * changed the doc first), so the caller can re-read and retry.
   */
  async commit(writes: Write[]): Promise<boolean> {
    const body = {
      writes: writes.map((w) => {
        if ('remove' in w) return { delete: `${this.root}/${w.remove}` };
        const docPath = 'set' in w ? w.set : w.merge;
        const out: Record<string, unknown> = {
          update: { name: `${this.root}/${docPath}`, fields: toFields(w.data) },
        };
        if ('merge' in w) out.updateMask = { fieldPaths: Object.keys(w.data).map(quoteField) };
        if ('merge' in w && w.transforms?.length) {
          out.updateTransforms = w.transforms.map((t) => {
            const fieldPath = t.field.split('.').map(quoteField).join('.');
            if ('increment' in t) return { fieldPath, increment: toValue(t.increment) };
            if ('arrayUnion' in t) return { fieldPath, appendMissingElements: { values: t.arrayUnion.map(toValue) } };
            return { fieldPath, setToServerValue: 'REQUEST_TIME' };
          });
        }
        if (w.ifUpdateTime) out.currentDocument = { updateTime: w.ifUpdateTime };
        else if (w.ifUpdateTime === null) out.currentDocument = { exists: false };
        else if ('merge' in w && w.mustExist) out.currentDocument = { exists: true };
        return out;
      }),
    };
    const res = await this.call(`${this.root}:commit`, { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) return true;
    const text = await res.text();
    if (res.status === 409 || /FAILED_PRECONDITION|ABORTED/.test(text)) return false;
    throw new Error(`Firestore commit: ${res.status} ${text}`);
  }

  /** Runs a structured query (each returned document counts as one read). */
  async find(o: FindOptions): Promise<FindDoc[]> {
    const parent = o.parent ? `${this.root}/${o.parent}` : this.root;
    const filters = (o.where ?? []).map((f) => ({
      fieldFilter: { field: { fieldPath: f.field }, op: f.op, value: toValue(f.value) },
    }));
    const structuredQuery: Record<string, unknown> = { from: [{ collectionId: o.collection }] };
    if (filters.length === 1) structuredQuery.where = filters[0];
    else if (filters.length > 1) structuredQuery.where = { compositeFilter: { op: 'AND', filters } };
    if (o.orderBy?.length) {
      structuredQuery.orderBy = o.orderBy.map((x) => ({ field: { fieldPath: x.field }, direction: x.direction ?? 'ASCENDING' }));
    }
    if (o.startAtId) {
      structuredQuery.orderBy = [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }];
      structuredQuery.startAt = { values: [{ referenceValue: `${parent}/${o.collection}/${o.startAtId}` }], before: true };
    }
    if (o.limit) structuredQuery.limit = o.limit;
    const res: Response = await this.call(`${parent}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    if (!res.ok) throw new Error(`Firestore query ${o.collection}: ${res.status} ${await res.text()}`);
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, any> } }[];
    return rows
      .filter((r) => r.document)
      .map((r) => {
        const name = r.document!.name;
        const path = name.split('/documents/')[1] ?? name;
        return { id: path.split('/').pop()!, path, data: fromFields(r.document!.fields ?? {}) };
      });
  }

  /**
   * Structured query on a collection (or collection group). Results come in
   * document-name order, so `startAfter` pages through a large set.
   */
  async query(collectionId: string, opts: QueryOptions = {}): Promise<QueryDoc[]> {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId, allDescendants: !!opts.allDescendants }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
    };
    const filters = (opts.where ?? []).map(([field, value]) => ({
      fieldFilter: { field: { fieldPath: quoteField(field) }, op: 'EQUAL', value: toValue(value) },
    }));
    if (filters.length === 1) structuredQuery.where = filters[0];
    else if (filters.length > 1) structuredQuery.where = { compositeFilter: { op: 'AND', filters } };
    if (opts.select) structuredQuery.select = { fields: opts.select.map((f) => ({ fieldPath: quoteField(f) })) };
    if (opts.limit) structuredQuery.limit = opts.limit;
    if (opts.startAfter) {
      structuredQuery.startAt = { values: [{ referenceValue: `${this.root}/${opts.startAfter}` }], before: false };
    }
    const res = await this.call(`${this.root}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    if (!res.ok) throw new Error(`Firestore query ${collectionId}: ${res.status} ${await res.text()}`);
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, any>; updateTime: string } }[];
    const prefix = `${this.root}/`;
    return rows
      .filter((r) => r.document)
      .map((r) => ({
        path: r.document!.name.startsWith(prefix) ? r.document!.name.slice(prefix.length) : r.document!.name,
        data: fromFields(r.document!.fields ?? {}),
        updateTime: r.document!.updateTime,
      }));
  }
}

export interface FindOptions {
  /** Parent document path for a subcollection query ('' = root). */
  parent?: string;
  collection: string;
  where?: QueryFilter[];
  orderBy?: { field: string; direction?: 'ASCENDING' | 'DESCENDING' }[];
  /** Start at this document id (with orderBy __name__). */
  startAtId?: string;
  limit?: number;
}

/** Field paths with characters outside [A-Za-z_0-9] must be back-quoted. */
function quoteField(name: string): string {
  return /^[A-Za-z_][A-Za-z_0-9]*$/.test(name) ? name : `\`${name.replace(/[`\\]/g, (c) => `\\${c}`)}\``;
}
