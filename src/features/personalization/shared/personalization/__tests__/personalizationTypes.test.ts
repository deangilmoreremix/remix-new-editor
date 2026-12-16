import { describe, it, expect } from 'vitest'
import { PERSONALIZATION_CATEGORIES, featureAvailability, searchFeatures, getCategory } from '../registry/personalizationTypes'
import { MODEL_CAPABILITIES, experimentalEngines, usableEngines, verifiedLanguages } from '../registry/modelCapabilityRegistry'

const device = { hasWasm: true, hasWebGpu: false, hasIndexedDb: true }
const all = PERSONALIZATION_CATEGORIES.flatMap((c) => c.features)

describe('personalization type registry', () => {
  it('has the 13 categories from the brief, in order', () => {
    expect(PERSONALIZATION_CATEGORIES.map((c) => c.label)).toEqual([
      'Business & Branding', 'Prospect Information', 'Products & Services', 'Marketing & Offers', 'Visual Personalization',
      'Person & Recast', 'Scene Personalization', 'Voice Personalization', 'Lip Sync Personalization', 'Language & Dubbing',
      'Talking Photo & Spokesperson', 'Interactive Personalization', 'Batch Personalization',
    ])
  })

  it('has unique feature ids and a tooltip on every feature', () => {
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length)
    for (const x of all) expect(x.tooltip.length).toBeGreaterThan(5)
  })

  it('never makes a planned feature selectable', () => {
    for (const x of all.filter((y) => y.status === 'planned')) expect(featureAvailability(x, device).selectable).toBe(false)
  })

  it('keeps free local lip sync, cloning, translation and talking photo off', () => {
    for (const id of ['lipsync-local', 'voice-clone', 'avatar', 'dubbing']) {
      const feat = all.find((x) => x.id === id)!
      expect(feat, id).toBeTruthy()
      expect(featureAvailability(feat, device).selectable, id).toBe(false)
    }
  })

  it('keeps premium lip sync and Recast as premium, never local', () => {
    expect(all.find((x) => x.id === 'lipsync-premium')!.processing).toBe('premium')
    expect(all.find((x) => x.id === 'recast')!.processing).toBe('premium')
  })

  it('enables local voice features when WebAssembly exists and disables them otherwise', () => {
    const spoken = all.find((x) => x.id === 'spoken-variables')!
    expect(featureAvailability(spoken, device).selectable).toBe(true)
    const off = featureAvailability(spoken, { ...device, hasWasm: false })
    expect(off.selectable).toBe(false)
    expect(off.reason).toMatch(/WebAssembly/)
  })

  it('lets the experimental talking photo be turned on (it has an experimental engine) but never as production', () => {
    const tp = all.find((x) => x.id === 'talking-photo')!
    expect(tp.status).toBe('experimental')
    expect(featureAvailability(tp, device).selectable).toBe(true)
    expect(experimentalEngines('talking-photo').map((m) => m.id)).toEqual(['audio2face-lam'])
    expect(experimentalEngines('lip-sync-local')).toEqual([]) // free real-person lip sync stays off
    expect(featureAvailability(tp, { ...device, hasWasm: false }).selectable).toBe(false)
  })

  it('keeps model-free local features working on a browser without WebAssembly (unsupported-browser handling)', () => {
    const noWasm = { hasWasm: false, hasWebGpu: false, hasIndexedDb: false }
    for (const id of ['business-name', 'business-logo', 'text-overlays', 'cta', 'prospect-fields', 'overlays']) {
      expect(featureAvailability(all.find((x) => x.id === id)!, noWasm).selectable, id).toBe(true)
    }
    for (const id of ['spoken-variables', 'transcribe', 'bg-removal']) {
      expect(featureAvailability(all.find((x) => x.id === id)!, noWasm).selectable, id).toBe(false)
    }
    // premium features are never blocked by the local-AI capability check
    expect(featureAvailability(all.find((x) => x.id === 'recast')!, noWasm).selectable).toBe(true)
  })

  it('searches by label, tooltip and category', () => {
    expect(searchFeatures('pronunciation').some((r) => r.feature.id === 'pronunciation')).toBe(true)
    expect(searchFeatures('lip sync').some((r) => r.category.id === 'lipsync')).toBe(true)
    expect(searchFeatures('').length).toBe(all.length)
    expect(getCategory('voice')!.features.length).toBeGreaterThan(3)
  })
})

describe('model capability registry', () => {
  it('only marks a licence verified where it was actually read', () => {
    expect(MODEL_CAPABILITIES.find((m) => m.id === 'kokoro-82m')!.license.verified).toBe(true)
    // licences actually read from the Hugging Face model cards / tags during this work
    const read = new Set(['kokoro-82m', 'opus-mt', 'chatterbox-browser', 'pocket-tts', 'audio2face-lam', 'musetalk-onnx'])
    for (const m of MODEL_CAPABILITIES.filter((x) => (x.status === 'research' || x.status === 'blocked') && !read.has(x.id))) expect(m.license.verified, m.id).toBe(false)
    // and nothing that was only read may be called production unless it ran in a browser
    for (const id of ['chatterbox-browser', 'pocket-tts']) expect(MODEL_CAPABILITIES.find((m) => m.id === id)!.status).toBe('research')
  })

  it('has no production lip sync, cloning, talking-photo or avatar engine (translation is the one verified addition), and blocks original Wav2Lip', () => {
    for (const cap of ['lip-sync-local', 'voice-cloning', 'talking-photo', 'avatar-3d'] as const) expect(usableEngines(cap)).toEqual([]) // nothing here is production
    expect(usableEngines('translation').map((m) => m.id)).toEqual(['opus-mt'])
    expect(MODEL_CAPABILITIES.find((m) => m.id === 'wav2lip-original')!.status).toBe('blocked')
  })

  it('advertises only the verified translation languages and the verified TTS language', () => {
    expect(verifiedLanguages('translation').sort()).toEqual(['de', 'en', 'es', 'fr'])
    expect(verifiedLanguages('tts')).toEqual(['en'])
  })
})
