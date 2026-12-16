import { afterEach, describe, expect, it } from 'vitest'
import { fitNarration, DEFAULT_FIT_ORDER } from '../durationFit'
import { shortenCandidates, keepsProtected } from '../shortenLine'
import { chooseWording } from '../chooseWording'
import { registerStretcher, stretchInput } from '../stretch'

const base = { speechSec: 12, trimmableSilenceSec: 0, sceneSec: 10, sceneLocked: false, maxSpeed: 1.25, maxExtendSec: 0, canFreeze: false, canLoopBroll: false }
afterEach(() => registerStretcher(null))

describe('the configured priority chain', () => {
  it('is shorten > trim > speed > stretch > extend > freeze > loop > flag', () => {
    expect(DEFAULT_FIT_ORDER).toEqual(['shorten', 'trim-silence', 'speed-up', 'stretch', 'extend-scene', 'freeze-frame', 'loop-broll', 'flag'])
  })
  it('uses the shorter wording alone when it fits, and nothing after it', () => {
    const r = fitNarration({ ...base, shorterScriptSec: 9.5, trimmableSilenceSec: 1, maxExtendSec: 3 })
    expect(r.steps.map((s) => s.strategy)).toEqual(['shorten'])
    expect(r.fits).toBe(true)
  })
  it('trims silence only when shortening did not fit', () => {
    const r = fitNarration({ ...base, speechSec: 10.6, trimmableSilenceSec: 0.8 })
    expect(r.steps.map((s) => s.strategy)).toEqual(['trim-silence'])
    expect(r.silenceTrimmedSec).toBeCloseTo(0.6)
  })
  it('speeds up within the natural limit (default 1.25x) and no further', () => {
    const r = fitNarration({ ...base, speechSec: 14 })
    expect(r.playbackRate).toBeCloseTo(1.25)
    expect(r.fits).toBe(false)
    const ok = fitNarration({ ...base, speechSec: 11.5 })
    expect(ok.playbackRate).toBeCloseTo(1.15)
    expect(ok.fits).toBe(true)
  })
  it('skips the stretch step and says so while no stretcher is registered', () => {
    const r = fitNarration({ ...base, speechSec: 14, stretch: stretchInput() })
    expect(r.stretchRate).toBe(1)
    expect(r.skipped.map((s) => s.strategy)).toEqual(['stretch'])
    expect(r.skipped[0].detail).toMatch(/not available/)
  })
  it('uses a registered stretcher after the speed-up, keeping the pitch (rate is for the finished audio)', () => {
    registerStretcher({ id: 'test', maxRate: 1.15, stretch: (s) => s })
    const r = fitNarration({ ...base, speechSec: 14, stretch: stretchInput() })
    expect(r.steps.map((s) => s.strategy)).toEqual(['speed-up', 'stretch'])
    expect(r.stretchRate).toBeGreaterThan(1)
    expect(r.stretchRate).toBeLessThanOrEqual(1.15)
    expect(r.skipped).toEqual([])
  })
  it('extends the eligible scene next, up to the limit', () => {
    const r = fitNarration({ ...base, speechSec: 14, maxExtendSec: 1.5 })
    expect(r.steps.map((s) => s.strategy)).toEqual(['speed-up', 'extend-scene'])
    expect(r.extendSec).toBeGreaterThan(0); expect(r.extendSec).toBeLessThanOrEqual(1.5)
    expect(r.fits).toBe(true)
  })
  it('never extends a locked (fixed-length) scene', () => {
    const r = fitNarration({ ...base, speechSec: 14, sceneLocked: true, maxExtendSec: 5, canFreeze: true })
    expect(r.extendSec).toBe(0)
    expect(r.fits).toBe(false)
  })
  it('freezes the final frame only where freezing is allowed', () => {
    const ok = fitNarration({ ...base, speechSec: 14, maxExtendSec: 0.5, canFreeze: true })
    expect(ok.steps.map((s) => s.strategy)).toEqual(['speed-up', 'extend-scene', 'freeze-frame'])
    expect(ok.fits).toBe(true)
    const talkingHead = fitNarration({ ...base, speechSec: 14, maxExtendSec: 0.5, canFreeze: false })
    expect(talkingHead.steps.map((s) => s.strategy)).not.toContain('freeze-frame')
    expect(talkingHead.fits).toBe(false)
  })
  it('loops approved B-roll only when it is present', () => {
    const none = fitNarration({ ...base, speechSec: 14, canLoopBroll: false })
    expect(none.steps.map((s) => s.strategy)).not.toContain('loop-broll')
    const some = fitNarration({ ...base, speechSec: 14, canLoopBroll: true })
    expect(some.steps.map((s) => s.strategy)).toEqual(['speed-up', 'loop-broll'])
    expect(some.fits).toBe(true)
  })
  it('flags with an actionable message that carries the real numbers and says nothing was cut', () => {
    const r = fitNarration({ ...base, speechSec: 14 })
    expect(r.fits).toBe(false)
    expect(r.warning).toMatch(/Nothing was cut off/)
    expect(r.warning).toMatch(/raise the fastest speech speed to about 1\.40x/)
    expect(r.warning).toMatch(/allow the scene to run at least 1\.2s longer/)
    expect(r.warning).toMatch(/shorten the line by about \d+%/)
    expect(r.warning).toMatch(/approve/)
    expect(r.advice.length).toBeGreaterThanOrEqual(3)
    const locked = fitNarration({ ...base, speechSec: 14, sceneLocked: true })
    expect(locked.warning).toMatch(/unlock the scene/)
  })
})

describe('shorter wording never touches protected items', () => {
  const keep = ['Sarah', 'AcmeDental']
  it('removes a duplicated greeting, a hedge and a trailing "today", and keeps names, price and web address', () => {
    const c = shortenCandidates('Hello Sarah, welcome to AcmeDental, really book your cleaning for $50 at AcmeDental.com today.', { language: 'en', keep })
    expect(c.length).toBeGreaterThan(0)
    const last = c[c.length - 1].text
    expect(last).not.toMatch(/really/); expect(last).not.toMatch(/today/)
    for (const x of c) {
      expect(x.text).toContain('Sarah'); expect(x.text).toContain('AcmeDental.com'); expect(x.text).toContain('$50')
      expect(x.text.split('AcmeDental').length - 1).toBe(2)
      expect(keepsProtected('Hello Sarah, welcome to AcmeDental, really book your cleaning for $50 at AcmeDental.com today.', x.text, keep)).toBe(true)
    }
    // each candidate is shorter than the one before
    for (let i = 1; i < c.length; i++) expect(c[i].text.length).toBeLessThan(c[i - 1].text.length)
  })
  it('drops the earlier of two greetings (Arabic) and a trailing "today", keeping the name, brand, price and address as written', () => {
    const t = 'مرحبا Sarah، مرحبا بكم في AcmeDental، احجز تنظيفك مقابل 50 دولارًا في AcmeDental.com اليوم.'
    const c = shortenCandidates(t, { language: 'ar', keep })
    expect(c.length).toBeGreaterThan(0)
    const last = c[c.length - 1].text
    expect(last).not.toMatch(/اليوم/)
    expect(last.match(/مرحبا/g)?.length).toBe(1)
    expect(last).toContain('Sarah'); expect(last).toContain('50'); expect(last).toContain('AcmeDental.com')
    expect(last.length).toBeLessThan(t.length)
  })
  it('works without spaces (Japanese, Chinese)', () => {
    const ja = shortenCandidates('こんにちは、Sarah、とても素晴らしいAcmeDentalへようこそ。50ドルで今日。', { language: 'ja', keep })
    expect(ja[ja.length - 1].text).not.toMatch(/とても/)
    expect(ja[ja.length - 1].text).toMatch(/Sarah.*AcmeDental.*50/)
    const zh = shortenCandidates('您好 Sarah,非常欢迎来到 AcmeDental,预订清洁50美元 AcmeDental.com 今天。', { language: 'zh', keep })
    expect(zh[zh.length - 1].text).not.toMatch(/非常|今天/)
    expect(zh[zh.length - 1].text).toMatch(/Sarah/); expect(zh[zh.length - 1].text).toMatch(/50/)
  })
  it('keeps personalization tokens, a call to action phrase passed in keep, and every number', () => {
    const t = 'Hi {{firstName}}, hello there, very simply call 555-0100 and book today for 20% off.'
    const c = shortenCandidates(t, { language: 'en', keep: ['book today'] })
    expect(c.length).toBeGreaterThan(0)
    for (const x of c) {
      expect(x.text).toContain('{{firstName}}'); expect(x.text).toContain('555-0100'); expect(x.text).toContain('20%'); expect(x.text).toContain('book today')
    }
  })
  it('keeps politeness words and "now" (they can be part of the call to action)', () => {
    expect(shortenCandidates('Please call now.', { language: 'en' })).toEqual([])
  })
  it('keepsProtected rejects a wording that loses or changes a protected item', () => {
    const t = 'Book for $50 at AcmeDental.com with Sarah.'
    expect(keepsProtected(t, 'Book for $50 at AcmeDental.com.', ['Sarah'])).toBe(false)
    expect(keepsProtected(t, 'Book for $5 at AcmeDental.com with Sarah.', ['Sarah'])).toBe(false)
    expect(keepsProtected(t, 'Book at AcmeDental.com with Sarah.', ['Sarah'])).toBe(false)
    expect(keepsProtected(t, 'Book for $50 at AcmeDental.com with Sarah.', ['Sarah'])).toBe(true)
  })
  it('returns nothing when there is nothing low-value to remove', () => {
    expect(shortenCandidates('Book your cleaning at AcmeDental.com.', { language: 'en', keep })).toEqual([])
  })
})

describe('chooseWording speaks real candidates', () => {
  const measure = (log: string[]) => async (text: string) => { log.push(text); return { sec: text.length * 0.1, trimmableSec: 0, text } }
  it('speaks once when the line fits', async () => {
    const log: string[] = []
    const r = await chooseWording({ text: 'Hello Sarah, welcome. Book today.', language: 'en', roomSec: 99, measure: measure(log) })
    expect(r.shortened).toBe(false); expect(log).toHaveLength(1)
  })
  it('uses the mildest wording that fits on its own', async () => {
    const log: string[] = []
    const text = 'Hello Sarah, hello and welcome, really book it today.'
    const cands = shortenCandidates(text, { language: 'en', keep: ['Sarah'] })
    expect(cands.length).toBeGreaterThan(1)
    const room = cands[0].text.length * 0.1 + 0.01
    const r = await chooseWording({ text, language: 'en', keep: ['Sarah'], roomSec: room, measure: measure(log) })
    expect(r.shortened).toBe(true); expect(r.text).toBe(cands[0].text); expect(r.protectedKept).toBe(true)
  })
  it('keeps the shortest wording when none fits alone, so the rest of the chain works on it', async () => {
    const text = 'Hello Sarah, hello and welcome, really book it today.'
    const r = await chooseWording({ text, language: 'en', keep: ['Sarah'], roomSec: 0.5, measure: measure([]) })
    const cands = shortenCandidates(text, { language: 'en', keep: ['Sarah'] })
    expect(r.text).toBe(cands[cands.length - 1].text)
    expect(r.attempt.sec).toBeGreaterThan(0.5)
  })
  it('can be switched off', async () => {
    const log: string[] = []
    const r = await chooseWording({ text: 'Hello Sarah, hello, really long line today.', language: 'en', roomSec: 0.1, disabled: true, measure: measure(log) })
    expect(r.shortened).toBe(false); expect(log).toHaveLength(1)
  })
})
