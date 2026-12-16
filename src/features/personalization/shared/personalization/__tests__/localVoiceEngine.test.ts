import { describe, it, expect, vi } from 'vitest'
import { LocalVoiceEngine, VoiceError, type VoiceModelManager } from '../localAI/voice/LocalVoiceEngine'
import { applyPronunciations } from '../localAI/voice/pronunciation'
import { cacheKey, memoryStore } from '../localAI/voice/voiceCache'
import { recordConsent, assertCanClone, VOICE_ATTESTATION, VoiceAuthorizationError } from '../localAI/voice/VoiceAuthorizationService'
import { profileFromLead } from '../registry/variableRegistry'

const tone = (sec: number, sr = 24000, amp = 0.3) => Float32Array.from({ length: Math.round(sec * sr) }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / sr))

function fakeManager(over: Partial<VoiceModelManager> = {}) {
  const generate = vi.fn((_id: string, req: { text: string }) => ({
    promise: Promise.resolve({ samples: tone(req.text.length * 0.05), sampleRate: 24000 }),
    cancel: vi.fn(),
  }))
  const m: VoiceModelManager = {
    getState: vi.fn(() => ({ status: 'absent', consent: false, cached: false, progress: 0, message: '' })),
    grantConsent: vi.fn(),
    install: vi.fn(async () => undefined),
    generate: generate as unknown as VoiceModelManager['generate'],
    ...over,
  }
  return { m, generate }
}
const lead = profileFromLead({ businessName: 'ABC Roofing', contactName: 'John Smith' })

describe('LocalVoiceEngine', () => {
  it('speaks a personalized script, measures duration and labels the audio as AI generated', async () => {
    const { m, generate } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m })
    const r = await e.synthesize({ script: 'Hi {{first_name}}, this is for {{business_name}}.', profile: lead, voice: 'am_michael', speed: 1.1 })
    expect(r.spokenText).toBe('Hi John, this is for ABC Roofing.')
    expect(generate).toHaveBeenCalledWith('kokoro-82m-q8', { kind: 'tts', text: 'Hi John, this is for ABC Roofing.', voice: 'am_michael', speed: 1.1 }, undefined)
    expect(r.durationSec).toBeCloseTo(r.samples.length / r.sampleRate)
    expect(r.label).toMatchObject({ aiGenerated: true, voice: 'am_michael' })
    expect(e.toWav(r).size).toBe(44 + r.samples.length * 2)
  })

  it('refuses to speak an unresolved variable and never calls the model', async () => {
    const { m, generate } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m })
    await expect(e.synthesize({ script: 'Hi {{first_name}} from {{city}}', profile: { variables: { firstName: 'Sam' } } })).rejects.toMatchObject({ code: 'missing-variables', detail: ['location'] })
    expect(generate).not.toHaveBeenCalled()
  })

  it('applies pronunciation overrides to the spoken text only', async () => {
    const { m, generate } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m })
    const r = await e.synthesize({ script: 'Call {{business_name}}', profile: { variables: { businessName: 'Nguyen Cleaners' } }, pronunciations: { Nguyen: 'win' } })
    expect(r.spokenText).toBe('Call win Cleaners')
    expect(generate.mock.calls[0][1].text).toBe('Call win Cleaners')
  })

  it('caches identical requests and does not regenerate', async () => {
    const { m, generate } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m, cache: memoryStore() })
    const req = { script: 'Hello {{first_name}}', profile: lead }
    const a = await e.synthesize(req)
    const b = await e.synthesize(req)
    expect(generate).toHaveBeenCalledTimes(1)
    expect(a.fromCache).toBe(false)
    expect(b.fromCache).toBe(true)
    await e.synthesize({ ...req, speed: 0.8 })
    expect(generate).toHaveBeenCalledTimes(2)
  })

  it('previews with sample data only when asked, and flags it', async () => {
    const { m } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m })
    await expect(e.synthesize({ script: 'Hi {{first_name}}', profile: {} })).rejects.toBeInstanceOf(VoiceError)
    const p = await e.synthesize({ script: 'Hi {{first_name}}', profile: {}, preview: true })
    expect(p.preview).toBe(true)
    expect(p.spokenText).toBe('Hi Alex')
  })

  it('rejects silent output', async () => {
    const { m } = fakeManager({ generate: (() => ({ promise: Promise.resolve({ samples: new Float32Array(2400), sampleRate: 24000 }), cancel: () => undefined })) as unknown as VoiceModelManager['generate'] })
    await expect(new LocalVoiceEngine({ manager: m }).synthesize({ script: 'Hi there', profile: {} })).rejects.toMatchObject({ code: 'silent-output' })
  })

  it('declares what Kokoro can and cannot do', () => {
    const e = new LocalVoiceEngine({ manager: fakeManager().m })
    expect(e.supports('voiceSelection')).toBe(true)
    expect(e.supports('speed')).toBe(true)
    expect(e.supports('cloning')).toBe(false)
    expect(e.supports('expressiveness')).toBe(false)
  })

  it('refuses cloning: unsupported engine, and consent is checked first-class', async () => {
    const e = new LocalVoiceEngine({ manager: fakeManager().m })
    await expect(e.synthesize({ script: 'Hi', profile: {}, referenceVoice: { consent: null } })).rejects.toMatchObject({ code: 'cloning-unsupported' })
    expect(() => assertCanClone(true, null)).toThrow(VoiceAuthorizationError)
    const consent = recordConsent({ sampleLabel: 'me.wav', speaker: 'Me', accepted: true }, 1)
    expect(consent.attestation).toBe(VOICE_ATTESTATION)
    expect(() => assertCanClone(true, consent)).not.toThrow()
    expect(() => recordConsent({ sampleLabel: 'me.wav', speaker: 'Me', accepted: false })).toThrow(/permission/)
  })

  it('downloads nothing until prepare(), then grants consent and installs', async () => {
    const { m } = fakeManager()
    const e = new LocalVoiceEngine({ manager: m })
    expect(m.install).not.toHaveBeenCalled()
    await e.prepare()
    expect(m.grantConsent).toHaveBeenCalledWith('kokoro-82m-q8')
    expect(m.install).toHaveBeenCalledWith('kokoro-82m-q8', {})
  })

  it('cancelAll cancels running jobs', async () => {
    const cancel = vi.fn()
    let resolve!: (v: { samples: Float32Array; sampleRate: number }) => void
    const { m } = fakeManager({ generate: (() => ({ promise: new Promise((r) => { resolve = r }), cancel })) as unknown as VoiceModelManager['generate'] })
    const e = new LocalVoiceEngine({ manager: m })
    const p = e.synthesize({ script: 'Hello there friend', profile: {} })
    await Promise.resolve(); await Promise.resolve()
    e.cancelAll()
    expect(cancel).toHaveBeenCalled()
    resolve({ samples: tone(0.5), sampleRate: 24000 })
    await p
  })
})

describe('pronunciation + cache key', () => {
  it('matches whole words, case-insensitively, longest first', () => {
    expect(applyPronunciations('nguyen and Nguyens', { Nguyen: 'win' })).toBe('win and Nguyens')
    expect(applyPronunciations('San Jose', { San: 'sahn', 'San Jose': 'sahn ho-zay' })).toBe('sahn ho-zay')
    expect(applyPronunciations('x', undefined)).toBe('x')
  })
  it('keys by model, voice, speed and text', () => {
    const k = cacheKey({ model: 'm', voice: 'v', speed: 1, text: 't' })
    expect(cacheKey({ model: 'm', voice: 'v', speed: 1, text: 't' })).toBe(k)
    expect(cacheKey({ model: 'm', voice: 'v2', speed: 1, text: 't' })).not.toBe(k)
    expect(cacheKey({ model: 'm', voice: 'v', speed: 1.1, text: 't' })).not.toBe(k)
  })
})
