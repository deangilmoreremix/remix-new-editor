/**
 * SmartSales AI: per-customer browser storage on IndexedDB.
 *
 * Every signed-in customer gets their own database, named `smartsales:${customerId}`. Nothing is ever written to a
 * shared database, so two customers on the same browser cannot read each other's data. Callers must pass the
 * authenticated user id; an empty id is refused. Call `clearStorageCaches()` on sign-out.
 */
export const STORES = ['sessions', 'transcripts', 'scores', 'recordings', 'progress', 'settings'] as const;
export type StoreName = (typeof STORES)[number];
const DB_VERSION = 1;
export const EXPORT_FORMAT = 'smartsales-export';

export class StorageError extends Error {
  code: 'no-customer' | 'unavailable' | 'wrong-customer' | 'bad-import' | 'quota';
  constructor(code: StorageError['code'], message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

export interface StoredSession {
  id: string;
  startedAt: number;
  endedAt?: number;
  mode: 'free' | 'advanced' | string;
  industryId?: string;
  objectionId?: string;
  difficulty?: string;
  lessonId?: string;
  businessName?: string;
  customerName?: string;
  outcome?: 'booked' | 'followup' | 'lost' | string;
  overall?: number;
  hasRecording?: boolean;
  [k: string]: unknown;
}
export interface StoredTranscriptTurn { speaker: 'rep' | 'customer'; text: string; startMs: number; endMs: number; source?: 'voice' | 'typed' }
export interface RecordingMeta { mimeType: string; size: number; durationMs?: number; savedAt: number }
export interface LessonProgress {
  completed?: boolean;
  quiz?: { answer: string; correct: boolean; attempts: number; bestCorrect: boolean; at: number };
  exercise?: { answer: string; savedAt: number };
}
export interface QuotaEstimate { usage: number | null; quota: number | null; ratio: number | null; warning: string | null }
export interface ExportBundle {
  format: typeof EXPORT_FORMAT;
  version: 1;
  customerId: string;
  exportedAt: number;
  stores: Record<string, Array<{ key: string; value: unknown }>>;
  recordings: Array<{ key: string; mimeType: string; size: number; base64: string; meta?: RecordingMeta }>;
}

export const QUOTA_WARN_RATIO = 0.8;

export function dbNameFor(customerId: string): string {
  return `smartsales:${requireCustomerId(customerId)}`;
}
export function requireCustomerId(customerId: unknown): string {
  const id = typeof customerId === 'string' ? customerId.trim() : '';
  if (!id) throw new StorageError('no-customer', 'SmartSales storage needs a signed-in customer.');
  return id;
}

function idb(): IDBFactory {
  const f = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!f) throw new StorageError('unavailable', 'This browser does not allow saving data on this device.');
  return f;
}
const req = <T,>(r: IDBRequest<T>): Promise<T> => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = idb().open(name, DB_VERSION);
    r.onupgradeneeded = () => { STORES.forEach((s) => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(new StorageError('unavailable', 'Could not open local storage.'));
    r.onblocked = () => reject(new StorageError('unavailable', 'Local storage is blocked by another tab.'));
  });
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result as ArrayBuffer); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(blob); });
}

export class SmartSalesStorage {
  readonly customerId: string;
  readonly dbName: string;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private closed = false;
  private writeQueue: Promise<void> = Promise.resolve();
  /** In-memory read cache. Cleared on sign-out together with the connection. */
  private cache = new Map<string, unknown>();

  constructor(customerId: string) {
    this.customerId = requireCustomerId(customerId);
    this.dbName = dbNameFor(this.customerId);
  }

  private db(): Promise<IDBDatabase> {
    if (this.closed) throw new StorageError('unavailable', 'This storage handle was closed on sign-out.');
    if (!this.dbPromise) this.dbPromise = openDb(this.dbName);
    return this.dbPromise;
  }

  private async tx(stores: StoreName | StoreName[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    return (await this.db()).transaction(stores, mode);
  }

  async get<T = unknown>(store: StoreName, key: string): Promise<T | undefined> {
    const ck = `${store}/${key}`;
    if (this.cache.has(ck)) return this.cache.get(ck) as T;
    const tx = await this.tx(store, 'readonly');
    const v = await req<T | undefined>(tx.objectStore(store).get(key));
    if (v !== undefined && store !== 'recordings') this.cache.set(ck, v);
    return v;
  }

  async put(store: StoreName, key: string, value: unknown): Promise<void> {
    const tx = await this.tx(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    try { await done(tx); } catch (e) { throw this.mapWriteError(e); }
    this.cache.delete(`${store}/${key}`);
  }

  async delete(store: StoreName, key: string): Promise<void> {
    const tx = await this.tx(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await done(tx);
    this.cache.delete(`${store}/${key}`);
  }

  async list<T = unknown>(store: StoreName): Promise<Array<{ key: string; value: T }>> {
    const tx = await this.tx(store, 'readonly');
    const os = tx.objectStore(store);
    const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
    return keys.map((k, i) => ({ key: String(k), value: vals[i] as T }));
  }

  private mapWriteError(e: unknown): Error {
    const name = (e as { name?: string } | null)?.name;
    if (name === 'QuotaExceededError') return new StorageError('quota', 'Your browser storage is full. Delete old recordings or export and clear data.');
    return e instanceof Error ? e : new Error('Write failed');
  }

  // ---- sessions -------------------------------------------------------------------------------------------------
  async saveSession(session: StoredSession): Promise<void> { await this.put('sessions', session.id, session); }
  getSession(id: string) { return this.get<StoredSession>('sessions', id); }
  async listSessions(): Promise<StoredSession[]> {
    return (await this.list<StoredSession>('sessions')).map((r) => r.value).sort((a, b) => b.startedAt - a.startedAt);
  }
  /** Deletes the session and everything attached to it (transcript, score, recording). */
  async deleteSession(id: string): Promise<void> {
    const tx = await this.tx(['sessions', 'transcripts', 'scores', 'recordings'], 'readwrite');
    (['sessions', 'transcripts', 'scores', 'recordings'] as StoreName[]).forEach((s) => tx.objectStore(s).delete(id));
    await done(tx);
    (['sessions', 'transcripts', 'scores', 'recordings'] as StoreName[]).forEach((s) => this.cache.delete(`${s}/${id}`));
  }

  // ---- transcripts & scores ----------------------------------------------------------------------------------------
  async saveTranscript(sessionId: string, turns: StoredTranscriptTurn[]) { await this.put('transcripts', sessionId, turns); }
  getTranscript(sessionId: string) { return this.get<StoredTranscriptTurn[]>('transcripts', sessionId); }
  async saveScore(sessionId: string, report: unknown) { await this.put('scores', sessionId, report); }
  getScore<T = unknown>(sessionId: string) { return this.get<T>('scores', sessionId); }
  listScores<T = unknown>() { return this.list<T>('scores'); }

  // ---- recordings -----------------------------------------------------------------------------------------------
  async saveRecording(sessionId: string, blob: Blob, meta: Partial<RecordingMeta> = {}): Promise<void> {
    const est = await this.estimateQuota();
    if (est.ratio != null && est.ratio >= 0.98) throw new StorageError('quota', 'Not enough browser storage left to keep this recording.');
    // Stored as bytes + mime type rather than a Blob: it round-trips identically in every browser's IndexedDB.
    const mimeType = blob.type || meta.mimeType || 'audio/webm';
    const record = { data: await blobBytes(blob), meta: { mimeType, size: blob.size, durationMs: meta.durationMs, savedAt: Date.now() } as RecordingMeta };
    await this.put('recordings', sessionId, record);
    const s = await this.getSession(sessionId);
    if (s && !s.hasRecording) await this.saveSession({ ...s, hasRecording: true });
  }
  async getRecording(sessionId: string): Promise<{ blob: Blob; meta: RecordingMeta } | undefined> {
    const r = await this.get<{ data: ArrayBuffer; meta: RecordingMeta }>('recordings', sessionId);
    return r ? { blob: new Blob([r.data], { type: r.meta.mimeType }), meta: r.meta } : undefined;
  }

  /**
   * The adapter AudioRecorder's `persistence` prop expects, scoped to this customer. `save` accepts either
   * (sessionId, blob, meta) or (blob, meta) with the session id bound here, so it works with either call style.
   */
  persistenceAdapter(boundSessionId?: string) {
    // The recorder hands over one payload per take ({blob, durationMs, mimeType, createdAt}). The first take of a
    // practice session is stored under the session id (what the dashboard plays back); further takes get a suffix.
    const prefix = boundSessionId || '';
    const own = (key: string) => !!prefix && (key === prefix || key.startsWith(`${prefix}:`));
    return {
      save: async (r: { blob: Blob; durationMs?: number; mimeType?: string; createdAt?: number } | Blob, ...rest: unknown[]): Promise<string> => {
        // Back-compat with the earlier (sessionId, blob, meta) call shape.
        if (typeof r === 'string') { const [blob, meta] = rest as [Blob, Partial<RecordingMeta>?]; await this.saveRecording(r, blob, meta || {}); return r; }
        if (!prefix) throw new StorageError('bad-import', 'No session to attach this recording to.');
        const payload = r instanceof Blob ? { blob: r } as { blob: Blob; durationMs?: number; mimeType?: string; createdAt?: number } : r;
        const taken = await this.get('recordings', prefix);
        const id = taken ? `${prefix}:${payload.createdAt ?? Date.now()}` : prefix;
        await this.saveRecording(id, payload.blob, { durationMs: payload.durationMs, mimeType: payload.mimeType });
        return id;
      },
      list: async () => {
        const rows = await this.list<{ meta: RecordingMeta }>('recordings');
        return rows.filter((row) => own(row.key)).map((row) => ({
          id: row.key, durationMs: row.value.meta.durationMs ?? 0, mimeType: row.value.meta.mimeType, createdAt: row.value.meta.savedAt, size: row.value.meta.size,
        }));
      },
      load: async (id?: string) => (await this.getRecording(id || prefix))?.blob ?? null,
      get: async (id?: string) => (await this.getRecording(id || prefix))?.blob ?? null,
      remove: (id?: string) => this.delete('recordings', id || prefix),
      delete: (id?: string) => this.delete('recordings', id || prefix),
    };
  }

  // ---- progress (academy lessons, quizzes, exercises) -----------------------------------------------------------
  async getLessonProgress(lessonId: string): Promise<LessonProgress> { return (await this.get<LessonProgress>('progress', `lesson:${lessonId}`)) || {}; }
  /** Read-modify-write, serialised per handle so two quick saves (answer, then "complete") never overwrite each other. */
  saveLessonProgress(lessonId: string, patch: Partial<LessonProgress>): Promise<LessonProgress> {
    const run = this.writeQueue.then(async () => {
      const next = { ...(await this.getLessonProgress(lessonId)), ...patch };
      await this.put('progress', `lesson:${lessonId}`, next);
      return next;
    });
    this.writeQueue = run.then(() => undefined, () => undefined);
    return run;
  }
  async allProgress(): Promise<Record<string, LessonProgress>> {
    const out: Record<string, LessonProgress> = {};
    for (const r of await this.list<LessonProgress>('progress')) if (r.key.startsWith('lesson:')) out[r.key.slice(7)] = r.value;
    return out;
  }
  async resetProgress(): Promise<void> {
    const tx = await this.tx('progress', 'readwrite');
    tx.objectStore('progress').clear();
    await done(tx);
    [...this.cache.keys()].filter((k) => k.startsWith('progress/')).forEach((k) => this.cache.delete(k));
  }

  // ---- settings -------------------------------------------------------------------------------------------------
  async getSetting<T = unknown>(key: string, fallback?: T): Promise<T | undefined> { return (await this.get<T>('settings', key)) ?? fallback; }
  setSetting(key: string, value: unknown) { return this.put('settings', key, value); }

  // ---- bulk -----------------------------------------------------------------------------------------------------
  async clearAll(): Promise<void> {
    const tx = await this.tx([...STORES], 'readwrite');
    STORES.forEach((s) => tx.objectStore(s).clear());
    await done(tx);
    this.cache.clear();
  }

  async exportAll(opts: { includeRecordings?: boolean } = {}): Promise<ExportBundle> {
    const includeRecordings = opts.includeRecordings !== false;
    const stores: ExportBundle['stores'] = {};
    for (const s of STORES) if (s !== 'recordings') stores[s] = await this.list(s);
    const recordings: ExportBundle['recordings'] = [];
    if (includeRecordings) {
      for (const r of await this.list<{ data: ArrayBuffer; meta: RecordingMeta }>('recordings')) {
        recordings.push({ key: r.key, mimeType: r.value.meta.mimeType, size: r.value.meta.size, base64: toBase64(r.value.data), meta: r.value.meta });
      }
    }
    return { format: EXPORT_FORMAT, version: 1, customerId: this.customerId, exportedAt: Date.now(), stores, recordings };
  }
  async exportJson(opts?: { includeRecordings?: boolean }): Promise<string> { return JSON.stringify(await this.exportAll(opts)); }

  /** Imports a bundle exported from the SAME customer. Bundles from another account are refused. */
  async importAll(input: string | ExportBundle, opts: { replace?: boolean } = {}): Promise<{ imported: number }> {
    let b: ExportBundle;
    try { b = typeof input === 'string' ? JSON.parse(input) : input; } catch { throw new StorageError('bad-import', 'That file is not a SmartSales export.'); }
    if (!b || b.format !== EXPORT_FORMAT || typeof b.stores !== 'object') throw new StorageError('bad-import', 'That file is not a SmartSales export.');
    if (b.customerId !== this.customerId) throw new StorageError('wrong-customer', 'This export belongs to a different account and cannot be imported here.');
    if (opts.replace) await this.clearAll();
    let imported = 0;
    for (const s of STORES) {
      if (s === 'recordings') continue;
      for (const row of b.stores[s] || []) { await this.put(s, row.key, row.value); imported++; }
    }
    for (const r of b.recordings || []) {
      const bytes = fromBase64(r.base64);
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      await this.put('recordings', r.key, { data, meta: r.meta || { mimeType: r.mimeType, size: r.size, savedAt: Date.now() } });
      imported++;
    }
    this.cache.clear();
    return { imported };
  }

  async estimateQuota(): Promise<QuotaEstimate> {
    try {
      const est = await (navigator as Navigator & { storage?: StorageManager }).storage?.estimate?.();
      if (!est || !est.quota) return { usage: est?.usage ?? null, quota: null, ratio: null, warning: null };
      const usage = est.usage ?? 0;
      const ratio = usage / est.quota;
      return { usage, quota: est.quota, ratio, warning: ratio >= QUOTA_WARN_RATIO ? `Your browser storage is ${Math.round(ratio * 100)}% full. Export your data and delete old recordings to free space.` : null };
    } catch {
      return { usage: null, quota: null, ratio: null, warning: null };
    }
  }

  close(): void {
    this.cache.clear();
    this.closed = true;
    const p = this.dbPromise;
    this.dbPromise = null;
    p?.then((d) => d.close()).catch(() => undefined);
  }
}

// ---- one handle per customer ---------------------------------------------------------------------------------------
const handles = new Map<string, SmartSalesStorage>();

/** The storage for this customer. Switching customerId yields a different database and a different handle. */
export function getStorage(customerId: string): SmartSalesStorage {
  const id = requireCustomerId(customerId);
  let h = handles.get(id);
  if (!h) { h = new SmartSalesStorage(id); handles.set(id, h); }
  return h;
}
/** Sign-out: close every connection and drop every in-memory cache. Data on disk stays with its owner. */
export function clearStorageCaches(): void {
  handles.forEach((h) => h.close());
  handles.clear();
}
/** Permanently remove one customer's database from this device. */
export async function deleteCustomerDatabase(customerId: string): Promise<void> {
  const id = requireCustomerId(customerId);
  handles.get(id)?.close();
  handles.delete(id);
  await new Promise<void>((res, rej) => { const r = idb().deleteDatabase(dbNameFor(id)); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res(); });
}
export const storageStats = { openHandles: () => handles.size };
