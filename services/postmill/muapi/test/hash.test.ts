import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashOf, sha256Hex, stableStringify } from '../src/hash'

describe('sha256Hex', () => {
  it('matches the standard vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('agrees with node:crypto on many lengths (padding edge cases) and unicode', () => {
    for (const n of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 121, 1000]) {
      const s = 'x'.repeat(n)
      expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'))
    }
    const u = 'héllo wörld \u{1F600} 日本語'
    expect(sha256Hex(u)).toBe(createHash('sha256').update(u, 'utf8').digest('hex'))
  })
})

describe('stableStringify', () => {
  it('is key-order independent and drops undefined object values', () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: [1, { z: 1, y: undefined }] } })).toBe('{"a":{"c":[1,{"z":1}],"d":1},"b":1}')
    expect(hashOf({ a: 1, b: 2 })).toBe(hashOf({ b: 2, a: 1 }))
  })
  it('rejects values that cannot be hashed stably', () => {
    expect(() => stableStringify({ a: Number.NaN })).toThrow()
    expect(() => stableStringify({ f: () => 1 })).toThrow()
    const cyc: any = {}
    cyc.self = cyc
    expect(() => stableStringify(cyc)).toThrow(/cyclic/)
  })
})
