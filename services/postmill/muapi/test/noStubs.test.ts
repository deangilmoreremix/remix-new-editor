import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HERE } from './helpers'

const SRC = join(HERE, '..', 'src')
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith('.ts') ? [join(dir, n)] : []))

describe('production code carries no fakes', () => {
  const src = files(SRC)
  it('never imports from test/, vitest or a fake/stub/mock module', () => {
    for (const f of src) {
      const text = readFileSync(f, 'utf8')
      expect(text, f).not.toMatch(/from ['"][^'"]*(\/test\/|vitest|helpers|fake|stub|mock)[^'"]*['"]/i)
      expect(text, f).not.toMatch(/\b(FakeTransport|vi\.fn|vi\.mock|jest\.fn)\b/)
    }
  })
  it('only the Node file store and the server-side native approval verifier import node: modules (the verifier is carried into the Postmill backend and is never imported by host code)', () => {
    for (const f of src) {
      const uses = /from ['"]node:/.test(readFileSync(f, 'utf8'))
      expect(uses, f).toBe(f.endsWith('fileStore.ts') || f.endsWith('nativeApproval.ts') || f.endsWith('nativeActionApproval.ts'))
    }
  })
  it('nothing in the browser-bundled packages imports the Node-only native approval verifier', () => {
    for (const f of [...src, ...files(join(SRC, '..', '..', 'host-core', 'src')), ...files(join(SRC, '..', '..', 'bridge', 'src'))]) {
      if (f.endsWith('nativeApproval.ts') || f.endsWith('nativeActionApproval.ts')) continue
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/nativeApproval|nativeActionApproval/)
    }
  })
  it('the package index does not export the Node-only store', () => {
    expect(readFileSync(join(SRC, 'index.ts'), 'utf8')).not.toMatch(/export .*fileStore/)
  })
})
