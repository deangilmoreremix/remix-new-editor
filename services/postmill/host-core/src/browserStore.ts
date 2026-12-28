/**
 * Browser `KeyValueStore` for MuAPI's publish / job records (duplicate prevention must survive a reload). `putIfAbsent` is
 * check-then-set in one synchronous step, so it is atomic within a tab; across tabs it is best effort (a Web Lock around the
 * whole publish is the host's job where available).
 */
import type { KeyValueStore } from '../../muapi/src/store'

export interface StorageLike {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function createStorageKeyValueStore(storage: StorageLike, namespace = 'postmill:muapi:'): KeyValueStore {
  const k = (key: string) => namespace + key
  return {
    async get(key) {
      return storage.getItem(k(key)) ?? undefined
    },
    async put(key, value) {
      storage.setItem(k(key), value)
    },
    async putIfAbsent(key, value) {
      if (storage.getItem(k(key)) !== null) return false
      storage.setItem(k(key), value)
      return true
    },
    async delete(key) {
      storage.removeItem(k(key))
    },
    async list(prefix) {
      const out: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const full = storage.key(i)
        if (full && full.startsWith(namespace + prefix)) out.push(full.slice(namespace.length))
      }
      return out.sort()
    },
  }
}
