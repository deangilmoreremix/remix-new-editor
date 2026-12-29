import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isPngOfSize } from '../preview-screenshot'

const SRC = join(__dirname, '../..')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? (f.name === '__tests__' ? [] : files(join(dir, f.name))) : /\.(ts|tsx)$/.test(f.name) ? [join(dir, f.name)] : [])

describe('project code never gets this site\'s origin', () => {
  it('no frame in the builder combines a sandbox with allow-same-origin, and every srcDoc frame is sandboxed', () => {
    for (const file of files(SRC)) {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
      expect(code.includes('allow-same-origin'), file).toBe(false)
      for (const tag of code.match(/<iframe[\s\S]*?\/?>/g) ?? []) if (/srcDoc/.test(tag)) expect(tag, file).toMatch(/sandbox="allow-scripts/)
    }
  })
})

describe('isPngOfSize', () => {
  const png = (w: number, h: number, size = 64) => {
    const v = new DataView(new ArrayBuffer(size))
    v.setUint32(0, 0x89504e47); v.setUint32(4, 0x0d0a1a0a); v.setUint32(8, 13); v.setUint32(12, 0x49484452); v.setUint32(16, w); v.setUint32(20, h)
    return v.buffer
  }
  it('accepts a PNG of exactly that size and nothing else', () => {
    expect(isPngOfSize(png(640, 400), 640, 400)).toBe(true)
    for (const bad of [png(641, 400), png(640, 40000), png(640, 400, 24), png(640, 400, 5 * 1024 * 1024), new TextEncoder().encode('<script>alert(1)</script>'.repeat(4)).buffer, 'data:text/html,x', new Uint8Array(64), null, undefined, {}]) {
      expect(isPngOfSize(bad, 640, 400)).toBe(false)
    }
  })
})
