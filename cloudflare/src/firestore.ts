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
  | { merge: string; data: Record<string, unknown>; ifUpdateTime?: string | null; mustExist?: boolean };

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
        const docPath = 'set' in w ? w.set : w.merge;
        const out: Record<string, unknown> = {
          update: { name: `${this.root}/${docPath}`, fields: toFields(w.data) },
        };
        if ('merge' in w) out.updateMask = { fieldPaths: Object.keys(w.data).map(quoteField) };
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
}

/** Field paths with characters outside [A-Za-z_0-9] must be back-quoted. */
function quoteField(name: string): string {
  return /^[A-Za-z_][A-Za-z_0-9]*$/.test(name) ? name : `\`${name.replace(/[`\\]/g, (c) => `\\${c}`)}\``;
}
