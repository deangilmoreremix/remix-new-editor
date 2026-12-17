/**
 * The capability table is generated from the in-repo model catalog copies. This checks the generated data against THIS repo's
 * catalog (remix: src/lib/models.js; OpenHiggsBolt: re-exported from packages/studio), so the table cannot silently drift.
 * It proves consistency with the repo's catalog, not with live MuAPI.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getModelCapability, listModelCapabilities, type GenerationOperation } from '../src/capabilities'
import { REPO_ROOT, importFile } from './helpers'

const modelsPath = join(REPO_ROOT, 'src/lib/models.js')
const LISTS: Array<[string, GenerationOperation]> = [
  ['t2iModels', 'text-to-image'],
  ['i2iModels', 'image-to-image'],
  ['t2vModels', 'text-to-video'],
  ['i2vModels', 'image-to-video'],
]

describe.skipIf(!existsSync(modelsPath))('capability table vs this repo\'s model catalog', () => {
  it('every model in the repo catalog is in the table, and every "declared in both" entry matches it exactly', async () => {
    const catalog = await importFile(modelsPath)
    let checked = 0
    for (const [list, op] of LISTS) {
      for (const m of catalog[list] as any[]) {
        const cap = getModelCapability(m.id, op)
        expect(cap, `${op}:${m.id} missing from the table`).toBeDefined()
        if (cap!.unverified) continue
        checked++
        expect(cap!.endpoint, m.id).toBe(m.endpoint ?? m.id)
        const ar = m.inputs?.aspect_ratio?.enum
        expect(cap!.aspectRatios, `${m.id} aspect`).toEqual(Array.isArray(ar) && ar.length ? ar.map(String) : undefined)
        const res = m.inputs?.resolution?.enum
        expect(cap!.resolutions, `${m.id} resolution`).toEqual(Array.isArray(res) && res.length ? res.map(String) : undefined)
        const d = m.inputs?.duration
        if (!d) expect(cap!.durations, `${m.id} duration`).toBeUndefined()
        else if (Array.isArray(d.enum) && d.enum.length) expect(cap!.durations).toEqual({ kind: 'enum', values: d.enum.map(Number).sort((a: number, b: number) => a - b) })
        else if (Number.isFinite(d.minValue ?? d.minimum) && Number.isFinite(d.maxValue ?? d.maximum)) {
          expect(cap!.durations).toMatchObject({ kind: 'range', min: d.minValue ?? d.minimum, max: d.maxValue ?? d.maximum })
        } else expect(cap!.durations).toBeUndefined()
        if (m.imageField && (op === 'image-to-image' || op === 'image-to-video')) expect(cap!.image?.field, m.id).toBe(m.imageField)
      }
    }
    expect(checked).toBeGreaterThan(200)
  })
  it('the table contains no verified model that this repo\'s catalog does not have', async () => {
    const catalog = await importFile(modelsPath)
    const ids = new Set(LISTS.flatMap(([list, op]) => (catalog[list] as any[]).map((m) => `${op}:${m.id}`)))
    for (const cap of listModelCapabilities({ includeUnverified: false })) expect(ids.has(`${cap.operation}:${cap.id}`), cap.id).toBe(true)
  })
})
