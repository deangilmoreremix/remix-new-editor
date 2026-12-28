import { describe, expect, it } from 'vitest'
import { CATALOG_SUMMARY, getModelCapability, isPublicHttpsUrl, listModelCapabilities, validateGenerationRequest } from '../src/capabilities'
import { IMG, MODELS } from './helpers'

const ok = (r: ReturnType<typeof validateGenerationRequest>) => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.errors.join(' | ')}`)
  return r.value
}
const errs = (r: ReturnType<typeof validateGenerationRequest>) => {
  if (r.ok) throw new Error('expected errors')
  return r.errors.join(' | ')
}

describe('catalog table', () => {
  it('has all four operations and never claims live verification', () => {
    expect(CATALOG_SUMMARY.total).toBeGreaterThan(300)
    expect(CATALOG_SUMMARY.liveVerified).toBe(0)
    for (const op of ['text-to-image', 'image-to-image', 'text-to-video', 'image-to-video'] as const) {
      expect(listModelCapabilities({ operation: op, includeUnverified: true }).length).toBeGreaterThan(5)
    }
    for (const m of listModelCapabilities({ includeUnverified: true })) {
      expect(m.liveVerified).toBe(false)
      expect(m.unverified).toBe(m.verification !== 'declared-in-both-catalogs')
    }
  })
  it('hides unverified models unless asked and marks them', () => {
    const verified = listModelCapabilities()
    const all = listModelCapabilities({ includeUnverified: true })
    expect(all.length).toBeGreaterThan(verified.length)
    expect(verified.every((m) => !m.unverified)).toBe(true)
    expect(all.some((m) => m.unverified)).toBe(true)
  })
  it('uses the catalog endpoint when it differs from the id', () => {
    const m = getModelCapability('bytedance-seedream-v3', 'text-to-image')!
    expect(m.endpoint).toBe('bytedance-seedream-image')
  })
  it('knows the models the tests rely on', () => {
    for (const [id, op] of [
      [MODELS.t2vEnum, 'text-to-video'],
      [MODELS.i2vPriced, 'image-to-video'],
      [MODELS.i2vPriced2, 'image-to-video'],
      [MODELS.t2i, 'text-to-image'],
      [MODELS.i2i, 'image-to-image'],
      [MODELS.fixedRes, 'image-to-video'],
    ] as const) {
      expect(getModelCapability(id, op)?.unverified, id).toBe(false)
    }
  })
})

describe('validateGenerationRequest', () => {
  it('rejects unknown models and wrong operations', () => {
    expect(errs(validateGenerationRequest({ model: 'no-such-model', prompt: 'x' }))).toMatch(/Unknown model/)
    expect(errs(validateGenerationRequest({ model: MODELS.t2vEnum, operation: 'image-to-video', prompt: 'x' }))).toMatch(/does not support image-to-video/)
    expect(errs(validateGenerationRequest({ model: '' }))).toMatch(/model id/)
  })
  it('refuses unverified models unless explicitly allowed', () => {
    const unverified = listModelCapabilities({ includeUnverified: true }).find((m) => m.unverified && m.operation === 'text-to-image' && m.prompt !== 'none')!
    expect(errs(validateGenerationRequest({ model: unverified.id, operation: unverified.operation, prompt: 'a cat' }))).toMatch(/unverified/)
    const allowed = ok(validateGenerationRequest({ model: unverified.id, operation: unverified.operation, prompt: 'a cat' }, { allowUnverified: true }))
    expect(allowed.warnings.join(' ')).toMatch(/unverified/)
  })
  it('requires a prompt where the model does, and caps its length', () => {
    expect(errs(validateGenerationRequest({ model: MODELS.t2vEnum, durationSeconds: 4 }))).toMatch(/prompt is required/)
    expect(errs(validateGenerationRequest({ model: MODELS.t2vEnum, prompt: 'x'.repeat(10_001) }))).toMatch(/limit/)
  })
  it('validates aspect ratio, resolution and duration against the declared enums', () => {
    const base = { model: MODELS.t2vEnum, prompt: 'a dog' }
    const good = ok(validateGenerationRequest({ ...base, aspectRatio: '16:9', resolution: '720p', durationSeconds: 6 }))
    expect(good.endpoint).toBe(getModelCapability(MODELS.t2vEnum, 'text-to-video')!.endpoint)
    expect(good.payload).toEqual({ prompt: 'a dog', aspect_ratio: '16:9', resolution: '720p', duration: 6 })
    expect(errs(validateGenerationRequest({ ...base, aspectRatio: '5:7' }))).toMatch(/Aspect ratio 5:7/)
    expect(errs(validateGenerationRequest({ ...base, resolution: '99p' }))).toMatch(/Resolution 99p/)
    expect(errs(validateGenerationRequest({ ...base, durationSeconds: 7 }))).toMatch(/one of 4, 6, 8, 10 seconds/)
    expect(errs(validateGenerationRequest({ ...base, durationSeconds: Number.NaN }))).toMatch(/Duration/)
  })
  it('validates duration ranges and steps', () => {
    const base = { model: MODELS.i2vPriced2, prompt: 'p', imageUrls: [IMG] }
    expect(ok(validateGenerationRequest({ ...base, durationSeconds: 15 })).payload.duration).toBe(15)
    expect(errs(validateGenerationRequest({ ...base, durationSeconds: 16 }))).toMatch(/2 to 15 seconds/)
    expect(errs(validateGenerationRequest({ ...base, durationSeconds: 1 }))).toMatch(/Duration 1s/)
    expect(errs(validateGenerationRequest({ ...base, durationSeconds: 2.5 }))).toMatch(/Duration/)
  })
  it('rejects settings a model does not declare, and duration on image models', () => {
    expect(errs(validateGenerationRequest({ model: MODELS.i2vPriced2, prompt: 'p', imageUrls: [IMG], aspectRatio: '16:9' }))).toMatch(/no aspect ratio/)
    expect(errs(validateGenerationRequest({ model: MODELS.t2i, prompt: 'p', durationSeconds: 5 }))).toMatch(/only applies to video/)
  })
  it('requires and validates source images', () => {
    expect(errs(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p' }))).toMatch(/needs a source image/)
    expect(errs(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p', imageUrls: ['http://x.com/a.png'] }))).toMatch(/public https/)
    expect(errs(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p', imageUrls: ['https://localhost/a.png'] }))).toMatch(/public https/)
    expect(errs(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p', imageUrls: [IMG, IMG] }))).toMatch(/at most 1/)
    expect(errs(validateGenerationRequest({ model: MODELS.t2vEnum, prompt: 'p', imageUrls: [IMG] }))).toMatch(/takes no source image/)
    expect(ok(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p', imageUrls: [IMG], durationSeconds: 8 })).payload.image_url).toBe(IMG)
  })
  it('sends array-style image fields as arrays', () => {
    const v = ok(validateGenerationRequest({ model: MODELS.i2i, prompt: 'edit', imageUrls: [IMG] }))
    expect(v.payload.images_list).toEqual([IMG])
  })
  it('accepts a last frame only where the model takes one', () => {
    const last = 'https://cdn.example.com/b.png'
    expect(ok(validateGenerationRequest({ model: MODELS.i2vPriced, prompt: 'p', imageUrls: [IMG], lastImageUrl: last })).payload.last_image).toBe(last)
    expect(errs(validateGenerationRequest({ model: MODELS.i2i, prompt: 'p', imageUrls: [IMG], lastImageUrl: last }))).toMatch(/last frame/)
  })
  it('pins fixed parameters', () => {
    const v = ok(validateGenerationRequest({ model: MODELS.fixedRes, prompt: 'p', imageUrls: [IMG] }))
    expect(v.payload.resolution).toBe('1080p')
    expect(errs(validateGenerationRequest({ model: MODELS.fixedRes, prompt: 'p', imageUrls: [IMG], resolution: '720p' }))).toMatch(/fixed to 1080p/)
  })
  it('only lets plain scalar extras through and never overrides validated fields', () => {
    const base = { model: MODELS.t2i, prompt: 'p' }
    expect(ok(validateGenerationRequest({ ...base, params: { seed: 7, style: 'x' } })).payload).toMatchObject({ seed: 7, style: 'x' })
    expect(errs(validateGenerationRequest({ ...base, params: { prompt: 'evil' } }))).toMatch(/cannot be set/)
    expect(errs(validateGenerationRequest({ ...base, params: { 'a b': 1 } }))).toMatch(/not allowed/)
    expect(errs(validateGenerationRequest({ ...base, params: { x: { nested: 1 } as any } }))).toMatch(/string, number or boolean/)
  })
})

describe('isPublicHttpsUrl', () => {
  it('only accepts public https', () => {
    expect(isPublicHttpsUrl('https://cdn.example.com/a.mp4')).toBe(true)
    for (const bad of ['http://a.com/x', 'blob:https://a.com/1', 'data:image/png;base64,AA', 'https://127.0.0.1/a', 'https://10.0.0.5/a', 'https://192.168.1.2/a', 'https://printer.local/a', 'nope', '']) {
      expect(isPublicHttpsUrl(bad), bad).toBe(false)
    }
  })
})
