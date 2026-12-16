/**
 * Durable key/value storage port. Records (jobs, ledger entries, publish records) are stored as JSON strings so any backend
 * (file, Postgres/Supabase row, KV) can implement it. `putIfAbsent` must be atomic: dedupe depends on it.
 */
export interface KeyValueStore {
  get(key: string): Promise<string | undefined>
  put(key: string, value: string): Promise<void>
  /** Atomically create. Resolves true when created, false when the key already existed. */
  putIfAbsent(key: string, value: string): Promise<boolean>
  delete(key: string): Promise<void>
  /** Keys that start with `prefix`, sorted ascending. */
  list(prefix: string): Promise<string[]>
}

/** Process-local store: correct semantics, but nothing survives a restart. Use `createFileKeyValueStore` (or a DB-backed store) for durability. */
export class InMemoryKeyValueStore implements KeyValueStore {
  private readonly data = new Map<string, string>()
  async get(key: string): Promise<string | undefined> {
    return this.data.get(key)
  }
  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value)
  }
  async putIfAbsent(key: string, value: string): Promise<boolean> {
    if (this.data.has(key)) return false
    this.data.set(key, value)
    return true
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key)
  }
  async list(prefix: string): Promise<string[]> {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort()
  }
}

const TENANT_RE = /^[A-Za-z0-9_.:@-]{1,64}$/
export function assertTenantId(tenantId: unknown): asserts tenantId is string {
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) {
    throw new TypeError('tenantId must be 1-64 characters of letters, digits and _ . : @ -')
  }
}

/** Serialises async work per key inside one process (read-modify-write on a record, budget checks). */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<unknown>>()
  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    const tail = next.catch(() => undefined)
    this.tails.set(key, tail)
    try {
      return await next
    } finally {
      if (this.tails.get(key) === tail) this.tails.delete(key)
    }
  }
}

export interface Clock {
  now(): number
}
export const systemClock: Clock = { now: () => Date.now() }
export const iso = (ms: number): string => new Date(ms).toISOString()
