/**
 * Node-only durable store: one JSON file per key under `dir`. NOT exported from the package index (it imports node:fs), so
 * browser bundles never pull it in. Import from `.../muapi/src/fileStore`.
 */
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { sha256Hex } from './hash'
import type { KeyValueStore } from './store'

interface FileRecord {
  key: string
  value: string
}

export function createFileKeyValueStore(dir: string): KeyValueStore {
  const fileFor = (key: string) => join(dir, `${sha256Hex(key)}.json`)
  const ensure = () => fs.mkdir(dir, { recursive: true })
  const tmpFor = () => join(dir, `.tmp-${randomBytes(8).toString('hex')}`)

  async function writeTmp(key: string, value: string): Promise<string> {
    await ensure()
    const tmp = tmpFor()
    await fs.writeFile(tmp, JSON.stringify({ key, value } satisfies FileRecord), 'utf8')
    return tmp
  }

  return {
    async get(key) {
      try {
        const rec = JSON.parse(await fs.readFile(fileFor(key), 'utf8')) as FileRecord
        return rec.key === key ? rec.value : undefined
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw err
      }
    },
    async put(key, value) {
      const tmp = await writeTmp(key, value)
      await fs.rename(tmp, fileFor(key))
    },
    async putIfAbsent(key, value) {
      const tmp = await writeTmp(key, value)
      try {
        // link() fails with EEXIST when the target exists: an atomic create-if-absent, never a half-written file.
        await fs.link(tmp, fileFor(key))
        return true
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false
        throw err
      } finally {
        await fs.unlink(tmp).catch(() => undefined)
      }
    },
    async delete(key) {
      await fs.unlink(fileFor(key)).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err
      })
    },
    async list(prefix) {
      await ensure()
      const keys: string[] = []
      for (const name of await fs.readdir(dir)) {
        if (!name.endsWith('.json') || name.startsWith('.tmp-')) continue
        try {
          const rec = JSON.parse(await fs.readFile(join(dir, name), 'utf8')) as FileRecord
          if (rec.key.startsWith(prefix)) keys.push(rec.key)
        } catch {
          /* a file being replaced; it is picked up on the next list */
        }
      }
      return keys.sort()
    },
  }
}
