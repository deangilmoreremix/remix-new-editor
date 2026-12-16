import { describe, expect, it, vi } from 'vitest'
import { buildSegments, detectSpeechWindows, wordsFromCaptions } from '../segments'
import { detectTextLanguage, dubPairStatus, dubSources, dubTargets } from '../languages'
import { renderDubMix } from '../mix'
import { toSrt, toVtt, wrapCue } from '../captions'
import { analyzeVideo, dubInto, downmix, toWhisperInput, type DubDeps } from '../pipeline'
import { defaultDubVoice, dubVoicesFor } from '../voices'
import { downloadPlan, dubFileName, channelsToWav } from '../plan'

const SR = 16000
/** Synthetic "recording": a quiet music bed all the way through and loud voice-like bursts at the given windows. */
function recording(total: number, bursts: Array<[number, number]>, music = 0.05, voice = 0.4) {
  const s = new Float32Array(Math.round(total * SR))
  for (let i = 0; i < s.length; i++) {
    const t = i / SR
    s[i] = music * Math.sin(2 * Math.PI * 220 * t)
    if (bursts.some(([a, b]) => t >= a && t < b)) s[i] += voice * Math.sin(2 * Math.PI * 180 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t))
  }
  return s
}
const tone = (sec: number, rate = 22050, amp = 0.3) => { const x = new Float32Array(Math.round(sec * rate)); for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin(2 * Math.PI * 300 * (i / rate)); return x }
const rmsOf = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)) }

describe('speech windows', () => {
  it('finds the loud stretches over a steady music bed and ignores the bed', () => {
    const { windows } = detectSpeechWindows(recording(10, [[1, 3], [5, 7.5]]), SR)
    expect(windows).toHaveLength(2)
    expect(windows[0].start).toBeGreaterThan(0.8); expect(windows[0].start).toBeLessThan(1.1)
    expect(windows[0].end).toBeGreaterThan(2.9); expect(windows[0].end).toBeLessThan(3.3)
    expect(windows[1].start).toBeGreaterThan(4.8)
  })
  it('finds nothing in silence or in a constant tone', () => {
    expect(detectSpeechWindows(new Float32Array(SR * 3), SR).windows).toEqual([])
    expect(detectSpeechWindows(recording(4, [], 0.2), SR).windows).toEqual([])
  })
  it('does not split a sentence at a short dip', () => {
    const { windows } = detectSpeechWindows(recording(6, [[1, 2], [2.15, 3.5]]), SR)
    expect(windows).toHaveLength(1)
  })
})

describe('segments from words', () => {
  const words = wordsFromCaptions([
    { text: 'Hello', startMs: 1000, endMs: 1300 }, { text: ' there.', startMs: 1350, endMs: 1900 },
    { text: ' Welcome', startMs: 5000, endMs: 5400 }, { text: ' to', startMs: 5450, endMs: 5600 }, { text: ' Acme', startMs: 5650, endMs: 6000 },
  ])
  it('drops a loud stretch with no words (music) and keeps the words of the rest', () => {
    const segs = buildSegments([{ start: 0.9, end: 2 }, { start: 3, end: 4 }, { start: 4.9, end: 6.1 }], words, { totalSec: 10 })
    expect(segs.map((s) => s.text)).toEqual(['Hello there.', 'Welcome to Acme'])
    expect(segs.every((s) => s.origin === 'vad')).toBe(true)
  })
  it('makes a window from words the detector missed and says so', () => {
    const segs = buildSegments([], words, { totalSec: 10 })
    expect(segs).toHaveLength(2)
    expect(segs.every((s) => s.origin === 'words')).toBe(true)
  })
  it('cuts one long window into sentences at a long gap', () => {
    const segs = buildSegments([{ start: 0.9, end: 6.1 }], words, { totalSec: 10 })
    expect(segs).toHaveLength(2)
    expect(segs[0].end).toBeLessThanOrEqual(segs[1].start)
  })
  it('joins a sentence the detector cut at a breath, but not two sentences', () => {
    const w = wordsFromCaptions([{ text: 'Welcome', startMs: 1000, endMs: 1400 }, { text: ' to', startMs: 1450, endMs: 1600 }, { text: ' Acme,', startMs: 1650, endMs: 2300 }, { text: ' we', startMs: 2700, endMs: 2900 }, { text: ' are', startMs: 2950, endMs: 3100 }, { text: ' glad.', startMs: 3150, endMs: 3600 }, { text: 'Call', startMs: 4000, endMs: 4300 }, { text: ' us.', startMs: 4350, endMs: 4700 }])
    const segs = buildSegments([{ start: 0.9, end: 2.5 }, { start: 2.6, end: 3.8 }, { start: 3.9, end: 4.9 }], w, { totalSec: 8 })
    expect(segs.map((s) => s.text)).toEqual(['Welcome to Acme, we are glad.', 'Call us.'])
  })
  it('takes the first sound from the energy detector (Whisper starts run late), so the dub starts where the speech really starts', () => {
    const segs = buildSegments([{ start: 0.9, end: 2 }], wordsFromCaptions([{ text: 'Hello', startMs: 1250, endMs: 1500 }, { text: ' there.', startMs: 1550, endMs: 1900 }]), { totalSec: 10 })
    expect(segs[0].onset).toBeCloseTo(0.96, 2)
    expect(segs[0].start).toBeLessThanOrEqual(segs[0].onset!)
  })
  it('keeps every word of every segment exactly once and the segments in order and apart', () => {
    const segs = buildSegments([{ start: 0.9, end: 6.1 }], words, { totalSec: 10 })
    expect(segs.flatMap((s) => s.words.map((w) => w.text)).join(' ')).toBe(words.map((w) => w.text).join(' '))
    for (let i = 1; i < segs.length; i++) expect(segs[i].start).toBeGreaterThanOrEqual(segs[i - 1].end)
  })
})

describe('language pairs', () => {
  it('offers the pairs this project verified, without a warning', () => {
    for (const to of ['es', 'fr', 'de']) expect(dubPairStatus('en', to)).toMatchObject({ supported: true, verified: true })
    expect(dubPairStatus('en', 'es').note).toBeUndefined()
  })
  it('offers other OPUS pairs with the standing human-read warning', () => {
    const it = dubPairStatus('en', 'it')
    expect(it.supported).toBe(true); expect(it.verified).toBe(false); expect(it.note).toMatch(/not been read by a person/)
  })
  it('offers English to Arabic, Chinese and Japanese through the large translator, with the standing warning and never as verified', () => {
    for (const to of ['ar', 'zh', 'ja']) { const s = dubPairStatus('en', to); expect(s).toMatchObject({ supported: true, verified: false, large: true }); expect(s.note).toMatch(/not been read by a person/) }
  })
  it('does not offer Arabic, Chinese or Japanese from any other language, and says why', () => {
    for (const to of ['ar', 'zh', 'ja']) { const s = dubPairStatus('es', to); expect(s.supported).toBe(false); expect(s.reason).toMatch(/only English to/) }
  })
  it('leaves the large-translator pairs out on a device that reports under 8 GB', () => {
    vi.stubGlobal('navigator', { deviceMemory: 4 })
    try { const s = dubPairStatus('en', 'ja'); expect(s.supported).toBe(false); expect(s.reason).toMatch(/less than 8 GB/); expect(dubPairStatus('en', 'es').supported).toBe(true) } finally { vi.unstubAllGlobals() }
    vi.stubGlobal('navigator', { deviceMemory: 8 })
    try { expect(dubPairStatus('en', 'ja').supported).toBe(true) } finally { vi.unstubAllGlobals() }
  })
  it('says clearly when no translator covers a pair, or the language is the same', () => {
    expect(dubPairStatus('es', 'fr')).toMatchObject({ supported: false, reason: expect.stringMatching(/No free on-device translator/) })
    expect(dubPairStatus('en', 'en').reason).toMatch(/already in English/)
    expect(dubPairStatus('', 'es').supported).toBe(false)
  })
  it('lists supported targets first and keeps the rejected ones visible but off', () => {
    const t = dubTargets('en')
    expect(t[0].status.supported).toBe(true)
    expect(t.find((x) => x.code === 'ja')?.status).toMatchObject({ supported: true, verified: false })
    expect(t.find((x) => x.code === 'ko')).toBeUndefined()
    expect(t.find((x) => x.code === 'es')?.status.verified).toBe(true)
    expect(t.some((x) => x.code === 'en')).toBe(false)
    expect(dubSources()).toContain('en')
  })
  it('guesses a transcript language from script and common words, and admits when it cannot', () => {
    expect(detectTextLanguage('Hello Sarah, welcome to our shop and thank you for visiting today')?.lang).toBe('en')
    expect(detectTextLanguage('Hola Sarah, bienvenida a nuestra tienda, gracias por tu visita de hoy')?.lang).toBe('es')
    expect(detectTextLanguage('Bonjour Sarah, bienvenue dans notre boutique et merci pour votre visite')?.lang).toBe('fr')
    expect(detectTextLanguage('Hallo Sarah, willkommen in unserem Geschäft und danke für Ihren Besuch')?.lang).toBe('de')
    expect(detectTextLanguage('こんにちは、ようこそ')?.lang).toBe('ja')
    expect(detectTextLanguage('ok')).toBeNull()
    expect(detectTextLanguage('zzz qqq xxx www vvv')).toBeNull()
  })
})

describe('voices follow the target language', () => {
  it('offers Piper first (smaller download) and the multilingual voices after, never a paid voice', () => {
    const es = dubVoicesFor('es')
    expect(es[0].engine).toBe('piper'); expect(es.some((v) => v.engine === 'multi')).toBe(true)
    expect(es.every((v) => v.language === 'es')).toBe(true)
    expect(es.find((v) => v.engine === 'multi')?.sizeMB).toBe(398)
    expect(defaultDubVoice('es')?.voice).toMatch(/^es_/)
  })
  it('has no voice for a language no free engine speaks', () => { expect(dubVoicesFor('xx')).toEqual([]); expect(defaultDubVoice('xx')).toBeNull() })
})

describe('the mix', () => {
  const total = 8
  const music = recording(total, [], 0.1, 0)
  const win = { windowStart: 2, windowEnd: 4 }
  it('leaves everything outside the speech windows identical to the original', () => {
    const r = renderDubMix([music], SR, [{ id: 'a', ...win, startSec: 2, clip: tone(1.5), clipRate: 22050 }])
    for (const [a, b] of [[0, 1.5], [4.6, 8]]) { const i0 = Math.round(a * SR), i1 = Math.round(b * SR); let same = true; for (let i = i0; i < i1; i++) if (r.channels[0][i] !== music[i]) { same = false; break } ; expect(same).toBe(true) }
    expect(r.report.untouchedPct).toBeGreaterThan(60)
  })
  it('mutes the original inside the window and the dub is what is heard there', () => {
    const r = renderDubMix([music], SR, [{ id: 'a', ...win, startSec: 2, clip: tone(1.5, 22050, 0), clipRate: 22050 }], { matchLevel: false })
    expect(rmsOf(r.channels[0], Math.round(2.2 * SR), Math.round(3.8 * SR))).toBeLessThan(1e-6)
    expect(r.report.originalDropDb).toBeLessThan(-40)
    expect(r.report.bedLoweredWithVoice).toBe(true)
  })
  it('"reduce" keeps a quiet trace of the original, about 16 dB down', () => {
    const r = renderDubMix([music], SR, [{ id: 'a', ...win, startSec: 2, clip: tone(1.5, 22050, 0), clipRate: 22050 }], { mode: 'reduce', matchLevel: false })
    const before = rmsOf(music, Math.round(2.5 * SR), Math.round(3.5 * SR)), after = rmsOf(r.channels[0], Math.round(2.5 * SR), Math.round(3.5 * SR))
    const db = 20 * Math.log10(after / before)
    expect(db).toBeGreaterThan(-18); expect(db).toBeLessThan(-14)
  })
  it('ramps the original down and up instead of cutting it (no click)', () => {
    const r = renderDubMix([music], SR, [{ id: 'a', ...win, startSec: 2, clip: tone(1.5, 22050, 0), clipRate: 22050 }], { matchLevel: false })
    let maxStep = 0
    for (let i = Math.round(1.5 * SR); i < Math.round(4.8 * SR); i++) maxStep = Math.max(maxStep, Math.abs(r.channels[0][i] - r.channels[0][i - 1]))
    expect(maxStep).toBeLessThan(0.05)
  })
  it('places the dub where asked, levels it to the original speech, and keeps both channels', () => {
    const voice = recording(total, [[2, 4]], 0.1, 0.4)
    const r = renderDubMix([voice, voice.slice()], SR, [{ id: 'a', ...win, startSec: 2.3, clip: tone(1.2, 22050, 0.1), clipRate: 22050 }])
    expect(r.channels).toHaveLength(2)
    expect(r.placed[0].startSec).toBe(2.3); expect(r.placed[0].endSec).toBeCloseTo(3.5, 2)
    expect(r.report.dubGain).toBeGreaterThan(1)
    expect(rmsOf(r.channels[1], Math.round(2.5 * SR), Math.round(3.3 * SR))).toBeGreaterThan(0.05)
    expect(rmsOf(r.channels[0], Math.round(3.8 * SR), Math.round(3.9 * SR))).toBeLessThan(1e-3) // after the dub ends: still muted inside the window, never the old voice
  })
  it('never clips: a hot mix is scaled down and the scale is reported', () => {
    const r = renderDubMix([recording(4, [], 0.9, 0)], SR, [{ id: 'a', windowStart: 1, windowEnd: 3, startSec: 1, clip: tone(1, 22050, 0.9), clipRate: 22050 }], { mode: 'reduce', matchLevel: false })
    let peak = 0; for (const v of r.channels[0]) peak = Math.max(peak, Math.abs(v))
    expect(peak).toBeLessThanOrEqual(0.98 + 1e-6)
  })
  it('refuses to mix nothing', () => { expect(() => renderDubMix([], SR, [])).toThrow(/no audio/) })
})

describe('captions', () => {
  const cues = [{ start: 0.5, end: 2.25, text: 'Hola Sarah, bienvenida a Acme Dental, programa tu cita hoy mismo' }, { start: 3, end: 3, text: 'empty span' }, { start: 4, end: 5.001, text: '  ' }, { start: 3.1, end: 4, text: 'Gracias.' }]
  it('writes SRT with comma times, wrapped lines, numbered cues in time order, skipping empty or zero-length ones', () => {
    const srt = toSrt(cues)
    expect(srt.startsWith('1\n00:00:00,500 --> 00:00:02,250\n')).toBe(true)
    expect(srt).toContain('2\n00:00:03,100 --> 00:00:04,000\nGracias.')
    expect(srt).not.toContain('empty span')
    for (const line of srt.split('\n')) expect(line.length).toBeLessThanOrEqual(45)
  })
  it('writes WebVTT with a header and dot times', () => { const v = toVtt(cues); expect(v.startsWith('WEBVTT\n\n00:00:00.500 --> 00:00:02.250')).toBe(true); expect(v).not.toMatch(/,\d{3} -->/) })
  it('wraps at spaces', () => { expect(wrapCue('aaaa bbbb cccc', 9)).toBe('aaaa bbbb\ncccc') })
})

describe('plan and files', () => {
  it('lists every download with its size and counts only what is not already on the device', () => {
    const es = defaultDubVoice('es')!
    const p = downloadPlan({ whisperModel: 'onnx-community/whisper-base_timestamped', whisperCached: false, from: 'en', targets: [{ code: 'es', voice: es }, { code: 'fr', voice: defaultDubVoice('fr') }] })
    expect(p.items.map((i) => i.id)).toEqual(['whisper', 'tr-en-es', `voice-${es.voice}`, 'tr-en-fr', `voice-${defaultDubVoice('fr')!.voice}`])
    expect(p.totalMB).toBe(80 + 120 + es.sizeMB + 120 + defaultDubVoice('fr')!.sizeMB)
    const cached = downloadPlan({ whisperModel: 'onnx-community/whisper-base_timestamped', whisperCached: true, from: 'en', targets: [{ code: 'es', voice: es }], translationCached: () => true })
    expect(cached.totalMB).toBe(es.sizeMB)
  })
  it('shares the multilingual model between languages', () => {
    const multi = (c: string) => dubVoicesFor(c).find((v) => v.engine === 'multi')!
    const p = downloadPlan({ whisperModel: 'x', whisperCached: true, from: 'en', targets: [{ code: 'es', voice: multi('es') }, { code: 'fr', voice: multi('fr') }] })
    expect(p.items.filter((i) => i.id === 'voice-multi')).toHaveLength(1)
  })
  it('names files safely', () => { expect(dubFileName('My Clip (final).mp4', 'es', 'srt')).toBe('My-Clip-final-dub-es.srt'); expect(dubFileName('', 'fr', 'mp4')).toBe('video-dub-fr.mp4') })
  it('writes a valid stereo WAV', async () => { const b = channelsToWav([new Float32Array(100), new Float32Array(100)], 16000); expect(b.size).toBe(44 + 400); const buf = await new Promise<ArrayBuffer>((res) => { const r = new FileReader(); r.onload = () => res(r.result as ArrayBuffer); r.readAsArrayBuffer(b) }); expect(new DataView(buf).getUint16(22, true)).toBe(2) })
  it('downmixes and resamples for Whisper without touching the source', () => {
    const st = [new Float32Array([1, 1, 1, 1]), new Float32Array([0, 0, 0, 0])]; expect(Array.from(downmix(st))).toEqual([0.5, 0.5, 0.5, 0.5])
    const mono = recording(1, [[0, 1]], 0, 0.5); const w = toWhisperInput(mono, 16000); expect(w).not.toBe(mono); expect(w.length).toBe(mono.length)
    expect(toWhisperInput(new Float32Array(48000), 48000).length).toBe(16000)
  })
})

// ---------- the pipeline, with fakes for everything that needs a browser ----------
const TEXT: Record<string, string> = { 'Hello there, welcome to our shop.': 'Hola, bienvenido a nuestra tienda.', 'Call us today for a free quote.': 'Llámenos hoy para un presupuesto gratuito.' }
function fakeDeps(over: Partial<DubDeps> = {}, audio = recording(10, [[1, 3.5], [5, 7]])): DubDeps & { calls: Record<string, number> } {
  const calls = { translate: 0, speak: 0, speeds: [] as number[] } as unknown as Record<string, number>
  const speeds: number[] = []
  return {
    calls,
    decode: async () => ({ channels: [audio, audio.slice()], sampleRate: SR }),
    transcribe: async () => ({ text: 'Hello there, welcome to our shop. Call us today for a free quote.', captions: [
      { text: 'Hello', startMs: 1000, endMs: 1300 }, { text: ' there,', startMs: 1350, endMs: 1700 }, { text: ' welcome', startMs: 1800, endMs: 2200 }, { text: ' to', startMs: 2250, endMs: 2400 }, { text: ' our', startMs: 2450, endMs: 2600 }, { text: ' shop.', startMs: 2650, endMs: 3300 },
      { text: 'Call', startMs: 5000, endMs: 5300 }, { text: ' us', startMs: 5350, endMs: 5500 }, { text: ' today', startMs: 5550, endMs: 5900 }, { text: ' for', startMs: 5950, endMs: 6100 }, { text: ' a', startMs: 6150, endMs: 6250 }, { text: ' free', startMs: 6300, endMs: 6600 }, { text: ' quote.', startMs: 6650, endMs: 6900 },
    ] }),
    translate: async (text, _from, to) => { calls.translate++; if (!(text in TEXT)) throw new Error('The translation was rejected so nothing is spoken wrongly: test'); return { text: TEXT[text], engine: 'opus-mt', warnings: to === 'it' ? ['unread'] : undefined } },
    speak: async ({ text, speed }) => { calls.speak++; speeds.push(speed); const sec = (text.length / 15) / speed; const t = tone(sec + 0.3); const pad = Math.round(0.15 * 22050); const out = new Float32Array(t.length); out.set(t.subarray(0, t.length - 2 * pad), pad); return { samples: out, sampleRate: 22050 } },
    ...over,
  } as DubDeps & { calls: Record<string, number> }
}
const base = { from: 'en', target: 'es', voice: defaultDubVoice('es')!, confirmDownload: { translation: async () => true, voice: async () => true } }

describe('analyzeVideo', () => {
  it('finds segments, drops nothing that was said, and guesses the language', async () => {
    const stages: string[] = []
    const a = await analyzeVideo(fakeDeps(), { whisperModel: 'm', onStage: (s) => stages.push(s.stage) })
    expect(a.segments.map((s) => s.text)).toEqual(['Hello there, welcome to our shop.', 'Call us today for a free quote.'])
    expect(a.sourceLanguage).toMatchObject({ lang: 'en', how: 'detected-from-transcript' })
    expect(a.durationSec).toBeCloseTo(10, 1)
    expect(stages).toEqual(expect.arrayContaining(['decode', 'detect', 'transcribe']))
  })
  it('uses the language the person chose and passes it to Whisper', async () => {
    const transcribe = vi.fn(async () => ({ text: 'x', captions: [{ text: 'Hola', startMs: 1000, endMs: 1500 }] }))
    const a = await analyzeVideo(fakeDeps({ transcribe }), { whisperModel: 'm', language: 'es' })
    expect(transcribe.mock.calls[0][1]).toMatchObject({ language: 'es', model: 'm' })
    expect(a.sourceLanguage).toMatchObject({ lang: 'es', how: 'chosen' })
  })
  it('says so when there is no speech, rather than inventing a segment', async () => {
    await expect(analyzeVideo(fakeDeps({ transcribe: async () => ({ text: '', captions: [] }) }), { whisperModel: 'm' })).rejects.toThrow(/No speech was found/)
  })
  it('notes loud stretches that had no words and a language it could not tell', async () => {
    const a = await analyzeVideo(fakeDeps({ transcribe: async () => ({ text: 'zzz', captions: [{ text: 'zzz', startMs: 1000, endMs: 3000 }] }) }, recording(10, [[1, 3.5], [5, 7]])), { whisperModel: 'm' })
    expect(a.notes.join(' ')).toMatch(/no spoken words/)
    expect(a.notes.join(' ')).toMatch(/could not be told/)
    expect(a.sourceLanguage).toBeNull()
  })
  it('can be cancelled', async () => { const c = new AbortController(); c.abort(); await expect(analyzeVideo(fakeDeps(), { whisperModel: 'm', signal: c.signal })).rejects.toMatchObject({ name: 'AbortError' }) })
})

describe('dubInto', () => {
  it('translates, speaks, fits and mixes; the original outside the speech windows is untouched', async () => {
    const audio = recording(10, [[1, 3.5], [5, 7]])
    const deps = fakeDeps({}, audio)
    const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const r = await dubInto(deps, a, a.segments, base)
    expect(r.segments).toHaveLength(2)
    expect(r.segments[0].text).toBe('Hola, bienvenido a nuestra tienda.')
    expect(r.captions.srt).toContain('Hola, bienvenido a nuestra tienda.')
    expect(r.captions.vtt.startsWith('WEBVTT')).toBe(true)
    expect(r.translator).toBe('opus-mt')
    expect(r.pairNote).toBeUndefined()
    // untouched far from the windows
    for (let i = Math.round(8 * SR); i < Math.round(9.5 * SR); i += 97) expect(r.channels[0][i]).toBe(audio[i])
    // the original voice is gone in the window where the dub is not speaking
    expect(r.mix.originalDropDb).toBeLessThan(-30)
    expect(r.mix.bedLoweredWithVoice).toBe(true)
    // dub starts on its window
    expect(r.segments[0].startDriftSec).toBeLessThan(0.3)
  })
  it('speeds a too-long line up within the limit and re-speaks it, never cutting it', async () => {
    const deps = fakeDeps(); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const spy = vi.spyOn(deps, 'speak')
    const r = await dubInto(deps, a, a.segments, { ...base, maxSpeed: 1.4 })
    const long = r.segments[1]
    expect(long.speed).toBeGreaterThan(1); expect(long.speed).toBeLessThanOrEqual(1.4)
    expect(long.steps.some((s) => s.strategy === 'speed-up')).toBe(true)
    expect(spy.mock.calls.some(([q]) => q.speed > 1)).toBe(true)
    // nothing was cut: the clip is as long as the voice produced it
    expect(long.placedEnd - long.placedStart).toBeCloseTo(long.clipSec, 3)
  })
  it('flags overflow honestly and pushes the next line instead of cutting', async () => {
    const deps = fakeDeps({ translate: async () => ({ text: 'una frase extremadamente larga que no cabe de ninguna manera en la ventana original del video', engine: 'opus-mt' }) })
    const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const r = await dubInto(deps, a, a.segments, { ...base, maxSpeed: 1 })
    expect(r.timing.overflowCount).toBeGreaterThan(0)
    expect(r.segments.find((s) => s.status === 'overflow')?.warnings.join(' ')).toMatch(/Nothing was cut/)
    expect(r.segments[1].placedStart).toBeGreaterThanOrEqual(r.segments[0].placedEnd)
    expect(r.timing.maxOverflowSec).toBeGreaterThan(0)
  })
  it('keeps the original sound for a line whose translation was rejected, and says so', async () => {
    const deps = fakeDeps({ translate: async (t) => { if (t.startsWith('Call')) throw new Error('The translation was rejected so nothing is spoken wrongly: a word is repeated.'); return { text: 'Hola, bienvenido a nuestra tienda.', engine: 'opus-mt' } } })
    const audio = recording(10, [[1, 3.5], [5, 7]])
    const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const r = await dubInto(deps, a, a.segments, base)
    expect(r.segments[1].status).toBe('kept-original')
    expect(r.warnings.join(' ')).toMatch(/left in the original language/)
    expect(r.captions.cues).toHaveLength(1)
    // the rejected line's window is not touched
    for (let i = Math.round(5.3 * SR); i < Math.round(6.6 * SR); i += 101) expect(r.channels[0][i]).toBe(audio[i])
    expect(r.timing.keptOriginal).toBe(1)
  })
  it('refuses a pair that is not supported before anything is translated or downloaded', async () => {
    const deps = fakeDeps(); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    await expect(dubInto(deps, a, a.segments, { ...base, from: 'es', target: 'ar' })).rejects.toThrow(/only English to Arabic/)
    expect(deps.calls.translate).toBe(0)
  })
  it('lists the large translator once, at 480 MB, however many of its languages are picked', () => {
    const p = downloadPlan({ whisperModel: 'onnx-community/whisper-base_timestamped', whisperCached: true, from: 'en', targets: [{ code: 'ja', voice: defaultDubVoice('ja') }, { code: 'zh', voice: defaultDubVoice('zh') }] })
    expect(p.items.filter((i) => i.id === 'tr-m2m100')).toHaveLength(1)
    expect(p.items.find((i) => i.id === 'tr-m2m100')?.sizeMB).toBe(480)
    expect(p.totalMB).toBe(480 + (defaultDubVoice('ja')?.sizeMB ?? 0) + (defaultDubVoice('zh')?.sizeMB ?? 0))
    expect(downloadPlan({ whisperModel: 'x', whisperCached: true, from: 'en', targets: [{ code: 'ja', voice: null }], translationCached: () => true }).totalMB).toBe(0)
  })
  it('hands the download questions to the caller and stops when they say no', async () => {
    const asked: string[] = []
    const deps = fakeDeps({ translate: async (_t, _f, _to, o) => { if (!(await o.confirmDownload({ sizeMB: 120, provider: 'opus-mt', label: 'OPUS-MT' }))) throw Object.assign(new Error('The translation model was not downloaded.'), { name: 'AbortError' }); return { text: 'Hola', engine: 'opus-mt' } } })
    const a = await analyzeVideo(deps, { whisperModel: 'm' })
    await expect(dubInto(deps, a, a.segments, { ...base, confirmDownload: { translation: async (i) => { asked.push(`${i.provider}:${i.sizeMB}`); return false }, voice: async () => false } })).rejects.toMatchObject({ name: 'AbortError' })
    expect(asked).toEqual(['opus-mt:120'])
  })
  it('does not translate the same text twice', async () => {
    const deps = fakeDeps(); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const dup = [a.segments[0], { ...a.segments[0], id: 'dup', start: a.segments[0].end + 0.5, end: a.segments[0].end + 1.5 }]
    await dubInto(deps, a, dup, base)
    expect(deps.calls.translate).toBe(1)
  })
  it('rejects silent speech instead of adding silence as a "dub"', async () => {
    const deps = fakeDeps({ speak: async () => ({ samples: new Float32Array(22050), sampleRate: 22050 }) }); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    await expect(dubInto(deps, a, a.segments, base)).rejects.toThrow(/silence/)
  })
  it('carries the pair warning for an unread pair', async () => {
    const deps = fakeDeps(); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const r = await dubInto(deps, a, a.segments, { ...base, target: 'it', voice: defaultDubVoice('it')! })
    expect(r.pairNote).toMatch(/not been read by a person/)
    expect(r.warnings).toContain('unread')
  })
  it('makes several languages from one analysis, each independent', async () => {
    const deps = fakeDeps(); const a = await analyzeVideo(deps, { whisperModel: 'm' })
    const out = await Promise.all(['es', 'fr', 'de'].map((t) => dubInto(deps, a, a.segments, { ...base, target: t, voice: defaultDubVoice(t)! })))
    expect(out.map((r) => r.target)).toEqual(['es', 'fr', 'de'])
    expect(a.channels[0]).toBeInstanceOf(Float32Array)
  })
})
