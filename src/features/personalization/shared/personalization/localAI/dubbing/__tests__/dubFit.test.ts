import { afterEach, describe, expect, it } from 'vitest'
import { analyzeVideo, dubInto, type DubDeps } from '../pipeline'
import { defaultDubVoice } from '../voices'
import { registerStretcher } from '../../fitting/stretch'

const SR = 16000
const EN = 'Hi Sarah, welcome to AcmeDental, book your cleaning for $50 at AcmeDental.com today.'
const AR = 'مرحبا Sarah، مرحبا بكم في AcmeDental، احجز تنظيفك مقابل 50 دولارًا في AcmeDental.com اليوم.'
/** A 10 s file with speech from 0.4 s to 7.4 s, then 2.6 s of free picture (the shape of the real Arabic run). */
function recording(): Float32Array {
  const s = new Float32Array(10 * SR)
  for (let i = 0; i < s.length; i++) { const t = i / SR; s[i] = 0.03 * Math.sin(2 * Math.PI * 220 * t); if (t >= 0.4 && t < 7.4) s[i] += 0.4 * Math.sin(2 * Math.PI * 180 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) }
  return s
}
const words = EN.split(' ')
const captions = words.map((w, i) => ({ text: (i ? ' ' : '') + w, startMs: Math.round(400 + (i * 7000) / words.length), endMs: Math.round(400 + ((i + 1) * 7000) / words.length - 40) }))
const tone = (sec: number, rate = 22050) => { const x = new Float32Array(Math.round(sec * rate)); for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin(2 * Math.PI * 300 * (i / rate)); return x }
const spoken: string[] = []
const deps = (translated: string): DubDeps => ({
  decode: async () => { const a = recording(); return { channels: [a, a.slice()], sampleRate: SR } },
  transcribe: async () => ({ text: EN, captions }),
  translate: async () => ({ text: translated, engine: 'm2m100' }),
  // the voice speaks 0.115 s per character: the Arabic line is about 10.4 s at 1.0 and 8.3 s at 1.25
  speak: async ({ text, speed }) => { spoken.push(`${speed}:${text}`); return { samples: tone((text.length * 0.115) / speed + 0.2), sampleRate: 22050 } },
})
const opts = { from: 'en', target: 'ar', voice: defaultDubVoice('ar')!, confirmDownload: { translation: async () => true, voice: async () => true } }
const run = async (extra: Record<string, unknown> = {}, translated = AR) => {
  const d = deps(translated); const a = await analyzeVideo(d, { whisperModel: 'm', language: 'en' })
  return dubInto(d, a, a.segments, { ...opts, ...extra })
}
afterEach(() => { registerStretcher(null); spoken.length = 0 })

describe('dub duration fitting', () => {
  it('shortens the wording first, keeping the name, brand, price and web address, and uses the shortened text for the dub and the captions', async () => {
    const r = await run()
    const s = r.segments[0]
    expect(s.shortenedFrom).toBe(AR)
    expect(s.text.length).toBeLessThan(AR.length)
    for (const keep of ['Sarah', 'AcmeDental.com', '50']) expect(s.text).toContain(keep)
    expect(s.text.split('AcmeDental').length - 1).toBe(2)
    expect(s.steps[0].strategy).toBe('shorten')
    expect(r.captions.cues[0].text).toBe(s.text)
    expect(spoken.some((x) => x.endsWith(AR))).toBe(true) // the full wording was spoken and measured first
    expect(spoken.some((x) => x.endsWith(s.text))).toBe(true)
  })
  it('shortens before it extends: a line that would fit only by running on is still shortened first', async () => {
    const r = await run({ maxExtendSec: 3 })
    expect(r.segments[0].shortenedFrom).toBe(AR)
    const order = r.segments[0].steps.map((x) => x.strategy)
    expect(order[0]).toBe('shorten')
    if (order.includes('extend-scene')) expect(order.indexOf('shorten')).toBeLessThan(order.indexOf('extend-scene'))
  })
  it('does not change the wording when shortening is switched off', async () => {
    const r = await run({ shorten: false })
    expect(r.segments[0].text).toBe(AR); expect(r.segments[0].shortenedFrom).toBeUndefined()
  })
  it('speeds up within the natural limit and never beyond it', async () => {
    const r = await run({ maxSpeed: 1.25 })
    expect(r.segments[0].speed).toBeLessThanOrEqual(1.25)
    expect(spoken.every((x) => Number(x.split(':')[0]) <= 1.25)).toBe(true)
  })
  it('flags an overflow with an actionable message (real numbers, what to change) and cuts nothing', async () => {
    const r = await run({ maxExtendSec: 0.5 }, 'مرحبا Sarah، ' + 'كلمة '.repeat(30) + 'في AcmeDental.com مقابل 50 دولارًا')
    const s = r.segments[0]
    expect(s.status).toBe('overflow')
    const w = s.warnings.join(' ')
    expect(w).toMatch(/Nothing was cut and no name, price or web address was changed/)
    expect(w).toMatch(/shorten the English line by about \d+%/)
    expect(w).toMatch(/approve the overrun by hand/)
    expect(s.text).toContain('Sarah'); expect(s.text).toContain('AcmeDental.com'); expect(s.text).toContain('50')
    expect(r.timing.overflowCount).toBe(1)
  })
  it('tells the person which setting would make it fit (free room after the line)', async () => {
    const r = await run({ maxExtendSec: 0.5, shorten: false })
    const s = r.segments[0]
    expect(s.status).toBe('overflow')
    expect(s.warnings.join(' ')).toMatch(/raise "Let a dub run past its line" to \d(\.5)? s or more: 2\.\d s of free picture follows this line to the end of the video/)
  })
  it('extends into the free room when the person allows it, and says the speaker has stopped', async () => {
    const r = await run({ maxExtendSec: 3, shorten: false })
    const s = r.segments[0]
    expect(s.status).toBe('extended')
    expect(s.placedEnd).toBeLessThanOrEqual(10 - 0.1)
    expect(s.warnings.join(' ')).toMatch(/mouth has stopped/)
  })
  it('keeps a fixed length when extension is 0 (nothing runs past the line)', async () => {
    const r = await run({ maxExtendSec: 0, shorten: false })
    expect(r.segments[0].status).toBe('overflow')
  })
  it('skips the stretch step until a stretcher is registered, then uses it after the speed-up', async () => {
    const r1 = await run({ maxExtendSec: 0, shorten: false })
    expect(r1.segments[0].steps.map((x) => x.strategy)).not.toContain('stretch')
    let stretched = 0
    registerStretcher({ id: 't', maxRate: 1.2, stretch: (x, rate) => { stretched++; return x.subarray(0, Math.round(x.length / rate)) } })
    const r2 = await run({ maxExtendSec: 0, shorten: false })
    expect(stretched).toBe(1)
    expect(r2.segments[0].steps.map((x) => x.strategy)).toContain('stretch')
    expect(r2.segments[0].clipSec).toBeLessThan(r1.segments[0].clipSec)
  })
})
