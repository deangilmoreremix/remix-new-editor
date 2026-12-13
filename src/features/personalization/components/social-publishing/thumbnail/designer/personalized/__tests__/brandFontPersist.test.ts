// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

class FakeFace { constructor(public family: string, public data: unknown) {} async load() { return this } }

beforeEach(() => {
  vi.resetModules()
  if (!File.prototype.arrayBuffer) (File.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = async () => new ArrayBuffer(4)
  ;(globalThis as unknown as { FontFace: unknown }).FontFace = FakeFace
})

describe('uploaded brand fonts in saved designs', () => {
  it('saves the font with the design and registers it again after a reload', async () => {
    const added: string[] = []
    const doc = { fonts: { add: (f: FakeFace) => added.push(f.family) } } as unknown as Document
    const { loadBrandFont, applyBrandFont } = await import('../brandFont')
    const { saveDesign, listDesigns } = await import('../savedDesigns')
    const { memoryHistoryKV } = await import('../exportHistory')
    const { createProject, makeTextLayer } = await import('../../model')

    const family = await loadBrandFont(new File([new Uint8Array([1, 2, 3, 4])], 'Acme Sans.woff2'), doc)
    const base = createProject(1280, 720)
    const project = applyBrandFont({ ...base, layers: [makeTextLayer(base, 'headline', 'Hello')] }, family)
    const kv = memoryHistoryKV()
    const saved = await saveDesign('With font', project, kv, 1)
    expect(saved.ok).toBe(true)
    const [d] = await listDesigns(kv)
    expect(Object.keys(d.fonts ?? {})).toEqual([family])
    expect(d.fonts![family]).toMatch(/^data:/)

    // A new page load: nothing is registered yet.
    vi.resetModules()
    const fresh = await import('../brandFont')
    added.length = 0
    await fresh.restoreBrandFonts(d.fonts, doc)
    expect(added).toEqual([family])
    await fresh.restoreBrandFonts(d.fonts, doc)
    expect(added).toEqual([family])
  })
  it('stores no fonts for a design that uses none', async () => {
    const { saveDesign, listDesigns } = await import('../savedDesigns')
    const { memoryHistoryKV } = await import('../exportHistory')
    const { createProject } = await import('../../model')
    const kv = memoryHistoryKV()
    await saveDesign('Plain', createProject(1280, 720), kv, 1)
    expect((await listDesigns(kv))[0].fonts).toBeUndefined()
  })
})
