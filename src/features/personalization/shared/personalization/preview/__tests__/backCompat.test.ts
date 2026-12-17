/**
 * Phase 22: backward compatibility.
 *
 * `fixtures/backcompat/corpus.json` and `registries.json` were produced by running the code of commit `088da9c5^` (the commit before the
 * measured text layout engine) from `git archive`: 199 settings objects built with that commit's own `createDefaultPreviewSettings`,
 * `createLayoutLayers`, `captionPreset`, registered design ids, and its `normalizePreviewSettings` / `toBox` output. They are never
 * regenerated from the current code, so they pin what old saved projects looked like.
 */
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import corpus from './fixtures/backcompat/corpus.json'
import registries from './fixtures/backcompat/registries.json'
import { normalizePreviewSettings, toBox, PREVIEW_LAYOUTS, PREVIEW_ANIMATIONS, PREVIEW_FONTS, LAYER_IDS_BY_LAYOUT } from '../presets'
import { ALL_CAPTION_PRESETS, CAPTION_ANIMATIONS } from '../captions'
import { listRemotionDesignTemplates } from '../../templates/registry'
import '../../templates/index'
import { listVariables, resolveTemplate } from '../../registry/variableRegistry'

type Json = Record<string, any>
const cases = corpus as unknown as { name: string; saved: Json; oldNormalized: Json; geometry: Record<string, Json> }[]
const reg = registries as unknown as Json

/** Every key the old normalizer produced on `oldValue` must still be there and equal; new optional keys may be added. */
function expectOldSubset(oldValue: unknown, now: unknown, where: string) {
  if (Array.isArray(oldValue)) {
    expect(Array.isArray(now), where).toBe(true)
    expect((now as unknown[]).length, `${where}.length`).toBe(oldValue.length)
    oldValue.forEach((v, i) => expectOldSubset(v, (now as unknown[])[i], `${where}[${i}]`))
  } else if (oldValue && typeof oldValue === 'object') {
    expect(now && typeof now === 'object', where).toBeTruthy()
    for (const [k, v] of Object.entries(oldValue)) expectOldSubset(v, (now as Json)[k], `${where}.${k}`)
  } else {
    expect(now, where).toEqual(oldValue)
  }
}

describe('old saved settings corpus (commit before 088da9c5)', () => {
  it('has the expected corpus size', () => {
    expect(cases.length).toBe(199)
  })

  it('normalizes deterministically and idempotently', () => {
    for (const c of cases) {
      const a = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved)))
      const b = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved)))
      expect(JSON.stringify(a), c.name).toBe(JSON.stringify(b))
      const again = normalizePreviewSettings(JSON.parse(JSON.stringify(a)))
      expect(JSON.stringify(again), `${c.name} idempotent`).toBe(JSON.stringify(a))
    }
  })

  it('keeps layout, aspect, size, design id, layer ids and every old layer value', () => {
    for (const c of cases) {
      const now = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved))) as unknown as Json
      expect(now.layout, c.name).toBe(c.oldNormalized.layout)
      expect(now.aspectRatio, c.name).toBe(c.oldNormalized.aspectRatio)
      expect([now.width, now.height], c.name).toEqual([c.oldNormalized.width, c.oldNormalized.height])
      expect(now.remotionDesignId ?? null, c.name).toBe(c.oldNormalized.remotionDesignId ?? null)
      expect(now.layers.map((l: Json) => l.id), c.name).toEqual(c.oldNormalized.layers.map((l: Json) => l.id))
      expectOldSubset(c.oldNormalized.layers, now.layers, `${c.name}.layers`)
      expectOldSubset(c.oldNormalized.brandColors, now.brandColors, `${c.name}.brandColors`)
    }
  })

  it('keeps animation ids on layers', () => {
    const animCases = cases.filter((c) => c.name.startsWith('animation-'))
    expect(animCases.length).toBe(reg.animationIds.length)
    for (const c of animCases) {
      const id = c.name.slice('animation-'.length)
      const now = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved))) as unknown as Json
      expect(now.layers.map((l: Json) => l.animation), c.name).toEqual(c.oldNormalized.layers.map((l: Json) => l.animation))
      expect(now.layers.some((l: Json) => l.animation === id), c.name).toBe(c.oldNormalized.layers.some((l: Json) => l.animation === id))
    }
  })

  it('keeps caption ids, preset ids, cue ids and style values', () => {
    const capCases = cases.filter((c) => c.name.startsWith('caption-'))
    expect(capCases.length).toBe(reg.captionPresetIds.length)
    for (const c of capCases) {
      const now = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved))) as unknown as Json
      expect(now.captions?.style?.preset, c.name).toBe(c.oldNormalized.captions?.style?.preset)
      expect(now.captions?.cues?.map((q: Json) => q.id), c.name).toEqual(c.oldNormalized.captions?.cues?.map((q: Json) => q.id))
      expectOldSubset(c.oldNormalized.captions, now.captions, `${c.name}.captions`)
    }
  })

  it('keeps brand tokens, brand fonts, look and audio', () => {
    for (const name of ['brand-tokens', 'look-audio']) {
      const c = cases.find((x) => x.name === name)!
      const now = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved))) as unknown as Json
      for (const k of ['brandColors', 'brandFonts', 'look', 'audioTracks', 'videoVolume', 'videoTrimStart', 'videoRate']) {
        if (c.oldNormalized[k] !== undefined) expectOldSubset(c.oldNormalized[k], now[k], `${name}.${k}`)
      }
    }
  })

  it('renders the same measured geometry for non-text layers', () => {
    let checked = 0
    for (const c of cases) {
      const now = normalizePreviewSettings(JSON.parse(JSON.stringify(c.saved))) as unknown as Json
      for (const [id, box] of Object.entries(c.geometry)) {
        const layer = now.layers.find((l: Json) => l.id === id)
        expect(layer, `${c.name}/${id}`).toBeTruthy()
        expect(toBox(layer, now.width, now.height), `${c.name}/${id}`).toEqual(box)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(150)
  })
})

describe('old ids still exist in the current registries', () => {
  it('layouts, animations, fonts, layer ids per layout', () => {
    const has = (list: { id: string }[], ids: string[]) => ids.filter((i) => !list.some((x) => x.id === i))
    expect(has(PREVIEW_LAYOUTS, reg.layoutIds)).toEqual([])
    expect(has(PREVIEW_ANIMATIONS, reg.animationIds)).toEqual([])
    expect(has(PREVIEW_FONTS, reg.fontIds)).toEqual([])
    expect(LAYER_IDS_BY_LAYOUT).toEqual(reg.layerIdsByLayout)
  })

  it('design template ids', () => {
    const now = new Set(listRemotionDesignTemplates().map((t) => t.id))
    expect((reg.designIds as string[]).filter((i) => !now.has(i))).toEqual([])
    expect(reg.designIds.length).toBeGreaterThan(100)
  })

  it('caption preset ids and animations', () => {
    const now = new Set(ALL_CAPTION_PRESETS.map((p) => p.id))
    expect((reg.captionPresetIds as string[]).filter((i) => !now.has(i))).toEqual([])
    expect((reg.captionAnimations as string[]).filter((i) => !(CAPTION_ANIMATIONS as string[]).includes(i))).toEqual([])
  })

  it('personalization token keys and their resolution', () => {
    const keys = new Set(listVariables().map((v) => v.key))
    expect((reg.tokenKeys as string[]).filter((k) => !keys.has(k))).toEqual([])
    expect(resolveTemplate('Hi {{firstName}} at {{company}} / {{businessName}} {{nope}}', reg.tokenProfile, {})).toEqual(reg.tokenResolution)
  })
})

describe('entitlement / feature gating code was not modified', () => {
  const root = path.resolve(__dirname, '../../../../../../..')
  const script = path.join(root, 'docs/remotion-upgrade/check-compat-scans.mjs')
  const run = () => {
    try {
      return JSON.parse(execFileSync('node', [script, '--no-write'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
    } catch {
      return null // base ref (origin/develop) not available in this checkout
    }
  }
  const scan = fs.existsSync(script) ? run() : null
  it.skipIf(!scan)('no gating file differs from origin/develop and none imports a changed gating module', () => {
    expect(scan.gatingFiles).toBeGreaterThan(5)
    expect(scan.gatingFilesChanged).toEqual([])
    expect(scan.changedFilesImportingGating).toEqual([])
  })
})
