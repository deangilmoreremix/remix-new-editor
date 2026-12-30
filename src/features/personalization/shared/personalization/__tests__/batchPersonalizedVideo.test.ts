// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { Blob as NodeBlob } from 'node:buffer'

// jsdom's Blob has no text(), arrayBuffer() or stream(); the browser's has all three, so use Node's, which matches.
globalThis.Blob = NodeBlob as unknown as typeof Blob

// The test setup stubs indexedDB with an object whose open() never answers, so idb-keyval would wait forever: use a Map.
vi.mock('idb-keyval', () => { const m = new Map<string, unknown>(); return { get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => { m.set(k, v) }, del: async (k: string) => { m.delete(k) }, keys: async () => [...m.keys()] } })
import { CSV_LIMITS, csvCell, looksLikeFormula, parseCsv, toCsv } from '../localAI/batch/csvSafe'
import { applyPronunciations, autoMapColumns, checkRecipients, normalizeLanguage, parsePronunciationPairs, recipientsFromCsv, recipientFingerprint, type Recipient } from '../localAI/batch/recipients'
import { SpeechCache, memorySpeechKv, speechCacheKey, type SpeechKeyParts } from '../localAI/batch/speechIsolationCache'
import { Lane, personalizeInputProps, personalizedVideoProcessor, type BatchDeps, type VideoBatchConfig } from '../localAI/batch/personalizedVideoBatch'
import { VideoBatchRun } from '../localAI/batch/videoBatchRun'
import { memoryBlobStore } from '../localAI/batch/speechBatch'
import { memoryQueueStore } from '../localAI/batch/BatchPersonalizationQueue'
import { blobSink, crc32Update, writeZip, zipNames } from '../localAI/batch/zipStore'
import type { PreviewInputProps } from '../preview/types'

const CSV = 'First Name,Business,Email,Offer,CTA,Language,Voice,Pronunciation\nAda,Ada Roofing,ada@a.test,10% off,Call now,en,,Ada = ayda\nBo,"Bo, Plumbing",bo@b.test,Free quote,Book today,es,,\n'

describe('safe CSV', () => {
  it('reads quotes, commas inside quotes, a BOM and CRLF', () => {
    const p = parseCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n')
    expect(p.errors).toEqual([])
    expect(p.headers).toEqual(['a', 'b'])
    expect(p.rows).toEqual([['x, y', 'he said "hi"']])
  })
  it('detects semicolons and tabs', () => {
    expect(parseCsv('a;b\n1;2').rows).toEqual([['1', '2']])
    expect(parseCsv('a\tb\n1\t2').rows).toEqual([['1', '2']])
  })
  it('refuses too many rows, too large text, an unclosed quote and empty input; never throws', () => {
    const many = 'a\n' + Array.from({ length: CSV_LIMITS.maxRows + 5 }, (_, i) => `r${i}`).join('\n')
    expect(parseCsv(many).errors[0]).toMatch(/more than/)
    expect(parseCsv('a\n' + 'x'.repeat(100), { maxBytes: 10 }).errors[0]).toMatch(/larger/)
    expect(parseCsv('a,b\n"open,1').errors[0]).toMatch(/never closed/)
    expect(parseCsv('').errors.length).toBe(1)
    expect(parseCsv('a,b\n').errors[0]).toMatch(/no recipients/)
  })
  it('shortens long cells, drops invisible and direction-override characters, pads short rows', () => {
    const p = parseCsv(`a,b\n${'z'.repeat(900)},x\u202Ey\u200B\n1`)
    expect(p.rows[0][0].length).toBe(CSV_LIMITS.maxCellChars)
    expect(p.rows[0][1]).toBe('xy')
    expect(p.rows[1]).toEqual(['1', ''])
    expect(p.warnings.join(' ')).toMatch(/shortened/)
  })
  it('flags formula cells and writes them back with an apostrophe, but leaves phone numbers alone', () => {
    const p = parseCsv('name,x\n=HYPERLINK("http://e.test"),+1 555 0100\n@cmd,-5')
    expect(p.formulaCells).toEqual(['0:0', '1:0'])
    expect(looksLikeFormula('+1 555 0100')).toBe(false)
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(toCsv([['x', '=2']])).toBe("x,'=2\r\n")
  })
})

describe('recipients from CSV', () => {
  const p = parseCsv(CSV)
  const map = autoMapColumns(p.headers)
  it('maps language, voice, pronunciation, offer and CTA columns by header', () => {
    expect(Object.values(map)).toEqual(['firstName', 'businessName', 'email', 'offer', 'callToAction', '@language', '@voice', '@pronunciation'])
  })
  it('builds recipients with their own values and control fields', () => {
    const { recipients } = recipientsFromCsv(p.headers, p.rows, map)
    expect(recipients.map((r) => r.variables.businessName)).toEqual(['Ada Roofing', 'Bo, Plumbing'])
    expect(recipients[1].language).toBe('es')
    expect(recipients[0].pronunciation).toBe('Ada = ayda')
  })
  it('strips braces so a cell cannot inject a token', () => {
    const { recipients } = recipientsFromCsv(['n', 'b'], [['{{email}} x', 'B']], { 0: 'firstName', 1: 'businessName' })
    expect(recipients[0].variables.firstName).toBe('email x')
  })
  it('normalises language names and reports unknown ones', () => {
    expect(normalizeLanguage('Spanish')).toBe('es')
    expect(normalizeLanguage('pt-BR')).toBe('pt')
    expect(normalizeLanguage('klingon!')).toBeUndefined()
  })
  it('validates missing tokens and duplicates before anything runs; two people at one business are not duplicates', () => {
    const rows = [['Ada', 'Ada Roofing', 'ada@a.test'], ['Ada', 'Ada Roofing', 'ADA@a.test'], ['Cy', '', ''], ['Dee', 'Same Co', ''], ['Eve', 'Same Co', '']]
    const { recipients } = recipientsFromCsv(['f', 'b', 'e'], rows, { 0: 'firstName', 1: 'businessName', 2: 'email' })
    const checks = checkRecipients(recipients, { script: 'Hi {{firstName}}, this is for {{businessName}}.', visualTemplates: [], maxChars: 300, defaultLanguage: 'en' })
    expect(checks[1].duplicateOf).toBe(recipients[0].id)
    expect(checks[2].missing).toEqual(['businessName'])
    expect(checks[2].spokenText).toBe('')
    expect(checks[4].duplicateOf).toBeUndefined()
    expect(checks[0].spokenText).toBe('Hi Ada, this is for Ada Roofing.')
  })
  it('flags a language the voice cannot speak', () => {
    const { recipients } = recipientsFromCsv(['f', 'l'], [['Ada', 'ja']], { 0: 'firstName', 1: '@language' })
    const [c] = checkRecipients(recipients, { script: 'Hi {{firstName}}', visualTemplates: [], maxChars: 300, defaultLanguage: 'en', languages: ['en', 'es'] })
    expect(c.problems.join()).toMatch(/cannot speak/)
  })
  it('respells names for the voice only', () => {
    const pairs = parsePronunciationPairs('Nguyen = win; Siobhan=shivawn')
    expect(applyPronunciations('Hi Nguyen and Siobhan, Nguyens', pairs)).toBe('Hi win and shivawn, Nguyens')
  })
  it('fingerprints by email first', () => {
    const a = { id: '1', label: 'a', variables: { email: 'X@y.z' }, source: 'csv' } as Recipient
    expect(recipientFingerprint(a)).toBe('email:x@y.z')
  })
})

const parts = (o: Partial<SpeechKeyParts> = {}): SpeechKeyParts => ({ recipientId: 'r1', provider: 'piper', modelRevision: 'm1', voice: 'v', language: 'en', speed: 1, pronunciation: '', text: 'Hello Ada', ...o })

describe('speech isolation cache key', () => {
  it('changes with every field that changes the sound, including the recipient', async () => {
    const base = await speechCacheKey(parts())
    for (const o of [{ recipientId: 'r2' }, { provider: 'head' }, { modelRevision: 'm2' }, { voice: 'w' }, { language: 'es' }, { speed: 1.1 }, { pronunciation: 'A=b' }, { text: 'Hello Bo' }]) {
      expect(await speechCacheKey(parts(o as Partial<SpeechKeyParts>))).not.toBe(base)
    }
    expect(await speechCacheKey(parts())).toBe(base)
  })
  it('never hands one recipient the audio stored for another, even with the same text', async () => {
    const cache = new SpeechCache(memorySpeechKv())
    const a = await cache.get(parts({ recipientId: 'a' }))
    await cache.put(a.key, { wav: new Blob(['A-audio']), durationSec: 1, parts: parts({ recipientId: 'a' }) })
    expect((await cache.get(parts({ recipientId: 'a' }))).hit).not.toBeNull()
    expect((await cache.get(parts({ recipientId: 'b' }))).hit).toBeNull()
    expect(cache.snapshot().hitRate).toBeCloseTo(1 / 3, 5)
  })
  it('purges the lines spoken for the recipients of a cleared batch and keeps everyone else\'s', async () => {
    const cache = new SpeechCache(memorySpeechKv())
    for (const id of ['a', 'b', 'c']) { const g = await cache.get(parts({ recipientId: id })); await cache.put(g.key, { wav: new Blob([`${id}-audio`]), durationSec: 1, parts: parts({ recipientId: id }) }) }
    expect(await cache.purgeRecipients(new Set(['a', 'b']))).toBe(2)
    expect((await cache.get(parts({ recipientId: 'a' }))).hit).toBeNull()
    expect((await cache.get(parts({ recipientId: 'b' }))).hit).toBeNull()
    expect((await cache.get(parts({ recipientId: 'c' }))).hit).not.toBeNull()
  })
})

describe('zip writer', () => {
  it('writes a valid stored archive (checked with fflate-free parsing of the central directory)', async () => {
    const sink = blobSink()
    const r = await writeZip([{ name: 'a.mp4', blob: new Blob(['hello']) }, { name: '../b.txt', blob: new Blob(['world!']) }], sink)
    const buf = new Uint8Array(await sink.blob().arrayBuffer())
    const dv = new DataView(buf.buffer)
    expect(r.files).toBe(2)
    expect(dv.getUint32(buf.length - 22, true)).toBe(0x06054b50)
    expect(dv.getUint16(buf.length - 22 + 10, true)).toBe(2)
    const cd = dv.getUint32(buf.length - 22 + 16, true)
    expect(dv.getUint32(cd, true)).toBe(0x02014b50)
    expect(dv.getUint32(cd + 16, true)).toBe(crc32Update(0, new TextEncoder().encode('hello')))
    expect(new TextDecoder().decode(buf)).not.toContain('../')
  })
  it('makes names unique and safe', () => { expect(zipNames(['a.mp4', 'A.mp4', '../x'])).toEqual(['a.mp4', 'A-2.mp4', '__x']) })
})

// ---- composition per recipient ----
const baseProps = (): PreviewInputProps => ({
  videoUrl: 'https://example.test/v.mp4', posterUrl: null, isImageSource: false, audioUrl: null,
  brand: { businessName: 'Sample Co', headline: 'Sample Co', offer: 'Sample offer', cta: 'Sample cta', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  settings: {
    layout: 'business-introduction', aspectRatio: '16:9', fps: 30, durationInFrames: 150, showEndCard: false, width: 640, height: 360, audio: null,
    brandColors: { primary: '#fff', accent: '#fff', text: '#fff', backgroundDim: 0.1 },
    layers: [
      { id: 'businessName', kind: 'businessName', visible: true, x: 0, y: 0, scale: 1, animation: 'none', animationDelay: 0, startFrame: 0, opacity: 1, text: 'Sample Co' },
      { id: 'offer', kind: 'offer', visible: true, x: 0, y: 0.5, scale: 1, animation: 'none', animationDelay: 0, startFrame: 0, opacity: 1 },
      { id: 'cta', kind: 'cta', visible: true, x: 0, y: 0.8, scale: 1, animation: 'none', animationDelay: 0, startFrame: 0, opacity: 1, text: 'Hello {{firstName}}' },
    ],
    captions: { enabled: true, cues: [{ id: 'c', start: 0, end: 1, text: 'OTHER PERSON WORDS' }], style: {} as never },
  },
} as unknown as PreviewInputProps)

describe('personalizeInputProps', () => {
  it('gives each recipient their own text and never changes the template', () => {
    const t = baseProps(); const snap = JSON.stringify(t)
    const a = personalizeInputProps(t, { variables: { businessName: 'Ada Roofing', offer: '10% off', firstName: 'Ada' } }, { visual: { businessName: '{{businessName}}', offer: '{{offer}}' } })
    const b = personalizeInputProps(t, { variables: { businessName: 'Bo Plumbing', offer: 'Free quote', firstName: 'Bo' } }, { visual: { businessName: '{{businessName}}', offer: '{{offer}}' } })
    expect(JSON.stringify(t)).toBe(snap)
    const text = (p: PreviewInputProps, id: string) => p.settings.layers.find((l) => l.id === id)?.text
    expect(text(a.props, 'businessName')).toBe('Ada Roofing')
    expect(text(b.props, 'businessName')).toBe('Bo Plumbing')
    expect(text(a.props, 'cta')).toBe('Hello Ada')
    expect(text(b.props, 'cta')).toBe('Hello Bo')
    expect(JSON.stringify(a.props)).not.toContain('Bo')
    expect(JSON.stringify(b.props)).not.toContain('Ada')
    expect(a.props.brand.offer).toBe('10% off')
  })
  it('swaps a literal copy of the sample business name on a layer', () => {
    const r = personalizeInputProps(baseProps(), { variables: { businessName: 'Zed' } }, { visual: { businessName: '{{businessName}}' } })
    expect(r.props.settings.layers[0].text).toBe('Zed')
  })
  it('reports missing values and drops captions that belong to other words when timing is not measured', () => {
    const r = personalizeInputProps(baseProps(), { variables: { businessName: 'Zed' } }, { visual: {} })
    expect(r.missing).toEqual(['firstName'])
    const track = { id: 't', url: 'blob:x', name: 's', kind: 'voiceover' as const, volume: 1, fadeIn: 0, fadeOut: 0, start: 0, trimStart: 0, muted: false }
    const withSpeech = personalizeInputProps(baseProps(), { variables: { businessName: 'Zed', firstName: 'Z' } }, { visual: {}, speech: { track, info: null, extendSec: 1, startSec: 0 } })
    expect(withSpeech.props.settings.captions?.cues).toEqual([])
    expect(withSpeech.props.settings.audioTracks?.map((x) => x.id)).toEqual(['t'])
    expect(withSpeech.props.settings.durationInFrames).toBe(180)
  })
})

// ---- the processor and the run, with the heavy steps replaced ----
const wavOf = (name: string) => new Blob([name], { type: 'audio/wav' })
function fakeDeps(over: Partial<BatchDeps> = {}) {
  const spoken: string[] = []
  const renders: PreviewInputProps[] = []
  const deps: BatchDeps = {
    async speak(req) { spoken.push(req.text); return { wav: wavOf(req.text) } },
    async decode(w) { const n = 8000; const s = new Float32Array(n).fill(0.2); return { samples: s, sampleRate: 8000, durationSec: 1 + (w.size % 3) / 10 } },
    async timing() { return { source: 'estimated' as const, verified: false, confidence: 0.4, words: [{ word: 'hi', startSec: 0, endSec: 0.5 }], speechStartSec: 0, speechEndSec: 1 } },
    async render(props) { renders.push(props); return { ok: true as const, blob: new Blob([JSON.stringify(props.settings.layers.map((l) => l.text))], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null, probe: { hasVideo: true, hasAudio: true, durationSec: props.settings.durationInFrames / 30, videoCodec: 'avc', audioCodec: 'aac' } } },
    async measureOutputAudio() { return { rms: 0.1, peak: 0.5 } },
    now: () => Date.now(),
    ...over,
  }
  return { deps, spoken, renders }
}
const config = (o: Partial<VideoBatchConfig> = {}): VideoBatchConfig => ({ batchId: 'b1', provider: 'piper', voice: 'en_US-lessac-medium', language: 'en', speed: 1, script: 'Hi {{firstName}}, welcome {{businessName}}.', visual: { businessName: '{{businessName}}' }, startSec: 0.2, allowExtendSec: 10, ...o })
const people = (n: number): Recipient[] => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, label: `Person ${i}`, variables: { firstName: `First${i}`, businessName: `Biz${i}`, email: `p${i}@x.test` }, source: 'csv' as const }))

describe('per-recipient language (translation in the processor)', () => {
  it('translates the line and on-screen text for a recipient of another language, protects values, uses a voice of that language, and leaves the script-language recipient alone', async () => {
    const calls: Array<{ text: string; to: string; terms: string[] }> = []
    const f = fakeDeps({ async translate(r) { calls.push({ text: r.text, to: r.to, terms: r.terms }); return { text: `[${r.to}] ${r.text}`, engine: 'fake-opus' } } })
    const rs: Recipient[] = [
      { id: 'en1', label: 'En', variables: { firstName: 'Ann', businessName: 'Ann Co', offer: 'Free quote' }, source: 'csv' },
      { id: 'es1', label: 'Es', variables: { firstName: 'Eva', businessName: 'Eva SA', offer: 'Free quote' }, source: 'csv', language: 'es' },
    ]
    const { run } = await VideoBatchRun.create({ config: config({ translate: true, protectedTerms: ['SmartBrace'], script: 'Hi {{firstName}}, try SmartBrace.', visual: { businessName: '{{businessName}}', offer: '{{offer}}' } }), recipients: rs, template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start()
    await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    const [en, es] = run.jobs().map((j) => j.result!)
    expect(en.spokenText).toBe('Hi Ann, try SmartBrace.')
    expect(en.translation).toBeUndefined()
    expect(es.spokenText).toBe('[es] Hi Eva, try SmartBrace.')
    expect(es.translation).toMatchObject({ from: 'en', to: 'es', engines: ['fake-opus'] })
    expect(es.voice).toMatch(/^es_/)
    expect(es.onScreen.offer).toBe('[es] Free quote')
    expect(es.onScreen.businessName).toBe('Eva SA')
    expect(calls.every((c) => c.terms.includes('SmartBrace') && c.terms.includes('Eva'))).toBe(true)
    expect(f.spoken).toEqual(['Hi Ann, try SmartBrace.', '[es] Hi Eva, try SmartBrace.'])
  })
  it('without the translate switch a recipient of another language is not translated (and has no voice match)', async () => {
    const f = fakeDeps({ async translate() { throw new Error('must not translate') } })
    const rs: Recipient[] = [{ id: 'es1', label: 'Es', variables: { firstName: 'Eva', businessName: 'Eva SA' }, source: 'csv', language: 'es' }]
    const { run } = await VideoBatchRun.create({ config: config(), recipients: rs, template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start()
    await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(run.jobs()[0].status).toBe('failed')
  })
})

describe('batch run', () => {
  it('makes a different video per recipient, each with its own speech and text, none leaking', async () => {
    const f = fakeDeps()
    const { run } = await VideoBatchRun.create({ config: config(), recipients: people(4), template: baseProps(), approvedSignature: 's', concurrency: 2 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start()
    await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    const jobs = run.jobs()
    expect(jobs.every((j) => j.status === 'done')).toBe(true)
    for (const [i, j] of jobs.entries()) {
      const video = await run.videoOf(j)
      const layerText = JSON.parse(await video!.text()) as string[]
      expect(layerText[0]).toBe(`Biz${i}`)
      for (let k = 0; k < 4; k++) if (k !== i) { expect(JSON.stringify(layerText)).not.toContain(`Biz${k}`); expect(j.result!.spokenText).not.toContain(`First${k}`) }
      expect(j.result!.spokenText).toBe(`Hi First${i}, welcome Biz${i}.`)
    }
    expect(new Set(f.spoken).size).toBe(4)
    expect(run.summary().speechCacheHits).toBe(0)
    const m = await run.buildManifest() as { items: Array<{ recipientId: string; file: string }> }
    expect(m.items.map((x) => x.recipientId)).toEqual(['r0', 'r1', 'r2', 'r3'])
    expect(new Set(m.items.map((x) => x.file)).size).toBe(4)
  })

  it('fails a recipient with a missing value before speaking, and retry only redoes failures', async () => {
    const f = fakeDeps()
    const rs = people(3); delete rs[1].variables.firstName
    const { run } = await VideoBatchRun.create({ config: config(), recipients: rs, template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start()
    await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(run.jobs().map((j) => j.status)).toEqual(['done', 'failed', 'done'])
    expect(run.jobs()[1].error).toMatch(/Missing firstName/)
    expect(f.spoken.every((t) => !t.includes('{{'))).toBe(true)
    expect(f.spoken.length).toBe(2)
    rs[1].variables.firstName = 'Fixed'
    expect(run.retryFailed()).toBe(1)
    await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(run.jobs().every((j) => j.status === 'done')).toBe(true)
    expect(f.spoken.length).toBe(3)
  })

  it('rejects a silent voice and a finished file without audio', async () => {
    const silent = fakeDeps({ async decode() { return { samples: new Float32Array(800), sampleRate: 8000, durationSec: 1 } } })
    const a = await VideoBatchRun.create({ config: config({ batchId: 's1' }), recipients: people(1), template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: silent.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    a.run.start(); await vi.waitFor(() => expect(a.run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(a.run.jobs()[0].status).toBe('failed'); expect(a.run.jobs()[0].error).toMatch(/no audible sound/)
    const noAudio = fakeDeps({ async render(p) { return { ok: true as const, blob: new Blob(['x']), mimeType: 'video/mp4', extension: 'mp4', warning: null, probe: { hasVideo: true, hasAudio: false, durationSec: p.settings.durationInFrames / 30 } } } })
    const b = await VideoBatchRun.create({ config: config({ batchId: 's2' }), recipients: people(1), template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: noAudio.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    b.run.start(); await vi.waitFor(() => expect(b.run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(b.run.jobs()[0].status).toBe('failed'); expect(b.run.jobs()[0].error).toMatch(/no audio track/)
  })

  it('keeps finished videos after a reload and renders only the remainder; speech of finished recipients is not regenerated', async () => {
    const store = memoryQueueStore<never>(); const blobs = memoryBlobStore(); const kv = memorySpeechKv()
    let n = 0
    const first = fakeDeps({ async render(p) { n++; if (n === 3) return new Promise(() => {}) /* the page is closed here: this render never finishes */; return fakeDeps().deps.render(p, { signal: new AbortController().signal, onProgress: () => {} }) } })
    const { run } = await VideoBatchRun.create({ config: config({ batchId: 'resume1' }), recipients: people(4), template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: first.deps, blobs, store: store as never, cache: new SpeechCache(kv) })
    run.start()
    await vi.waitFor(() => expect(run.queue.counts().done === 2 && run.queue.counts().running === 1).toBe(true), { timeout: 5000 })
    await run.queue.flush()
    // "reload": a new run object from the saved checkpoint
    const second = fakeDeps()
    const { run: again, problem } = await VideoBatchRun.restore('resume1', baseProps(), { deps: second.deps, blobs, store: store as never, cache: new SpeechCache(kv) })
    expect(problem).toBeUndefined()
    const before = again!.jobs().filter((j) => j.status === 'done').map((j) => j.recordId)
    expect(before).toEqual(['r0', 'r1'])
    again!.resume()
    await vi.waitFor(() => expect(again!.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(again!.jobs().every((j) => j.status === 'done')).toBe(true)
    expect(second.renders.length).toBe(2)
    expect(second.spoken.join('|')).not.toMatch(/First0|First1/)
  })

  it('skips duplicates and reports them, never rendering twice', async () => {
    const f = fakeDeps()
    const rs = people(3); rs[2].variables.email = rs[0].variables.email
    const { run, duplicates } = await VideoBatchRun.create({ config: config(), recipients: rs, template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    expect(duplicates).toEqual([{ id: 'r2', of: 'r0' }])
    run.start(); await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    expect(f.renders.length).toBe(2)
  })

  it('refuses a paid provider outright', async () => {
    const f = fakeDeps()
    const p = personalizedVideoProcessor({ config: config({ provider: 'minimax' as never }), analysis: { template: baseProps(), plannedSec: 5, width: 640, height: 360, fps: 30 }, recipients: new Map(people(1).map((r) => [r.id, r])), blobs: memoryBlobStore(), cache: new SpeechCache(memorySpeechKv()), deps: f.deps, speechLane: new Lane(), renderLane: new Lane() })
    await expect(p({ id: 'r0', profile: { variables: {} }, label: 'x' }, { signal: new AbortController().signal, attempt: 1, onProgress: () => {} })).rejects.toThrow(/free local voices/)
    expect(f.spoken.length).toBe(0)
  })

  it('downloads a ZIP with every finished MP4 and a manifest that maps recipients to files', async () => {
    const f = fakeDeps()
    const { run } = await VideoBatchRun.create({ config: config({ batchId: 'zip1' }), recipients: people(3), template: baseProps(), approvedSignature: 's', concurrency: 2 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start(); await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    const z = await run.downloadZip()
    expect(z.files).toBe(5)
    const text = new TextDecoder('latin1').decode(new Uint8Array(await z.blob!.arrayBuffer()))
    expect(text).toContain('manifest.json'); expect(text).toContain('r0__Person_0.mp4'); expect(text).toContain('"sha256"')
  })
})

describe('quality check per recipient, connected to the batch', () => {
  it('every finished video carries its own quality check, shown in the job and written to the manifest', async () => {
    const f = fakeDeps()
    const { run } = await VideoBatchRun.create({ config: config({ batchId: 'qa1' }), recipients: people(3), template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start(); await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    for (const j of run.jobs()) {
      expect(j.result!.qa.checks.map((c) => c.id)).toContain('tokens')
      expect(j.result!.qa.checks.map((c) => c.id)).toContain('recipientBusiness')
      expect(j.result!.qa.summary.fail).toBe(0)
    }
    const m = await run.buildManifest() as { items: Array<{ qa: { ok: boolean; checks: Array<{ id: string }> } }> }
    expect(m.items.every((x) => x.qa.ok && x.qa.checks.length > 3)).toBe(true)
    const z = await run.downloadZip()
    const text = new TextDecoder('latin1').decode(new Uint8Array(await z.blob!.arrayBuffer()))
    expect(text).toContain('qa_first_problem')
  })
  it('a recipient whose business name never reaches the video text is marked to fix, the others are not', async () => {
    const f = fakeDeps()
    const rs = people(2)
    rs[1].variables.businessName = 'Zed Plumbing'
    // the on-screen template shows the business of recipient 0 only: a deliberately wrong template for recipient 1
    const { run } = await VideoBatchRun.create({ config: config({ batchId: 'qa2', script: 'Hi {{firstName}}.', visual: { businessName: 'Biz0' } }), recipients: rs, template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
    run.start(); await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
    const [a, b] = run.jobs()
    expect(a.result!.qa.ok).toBe(true)
    expect(b.result!.qa.ok).toBe(false)
    expect(b.result!.qa.firstProblem).toMatch(/Zed Plumbing/)
  })
})

describe('privacy and file safety', () => {
  it('writes nothing about a recipient to the console while a batch runs', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    try {
      const f = fakeDeps()
      const { run } = await VideoBatchRun.create({ config: config({ batchId: 'priv1' }), recipients: people(3), template: baseProps(), approvedSignature: 's', concurrency: 1 }, { deps: f.deps, blobs: memoryBlobStore(), store: memoryQueueStore(), cache: new SpeechCache(memorySpeechKv()) })
      run.start(); await vi.waitFor(() => expect(run.queue.getState()).toBe('finished'), { timeout: 5000 })
      await run.buildManifest({ hashes: true }); await run.downloadZip()
      const out = spies.flatMap((s) => s.mock.calls).map((c) => c.map(String).join(' ')).join('\n')
      for (const needle of ['First0', 'Biz1', 'p2@x.test', 'welcome']) expect(out).not.toContain(needle)
    } finally { spies.forEach((s) => s.mockRestore()) }
  })
  it('file names made from hostile recipient names cannot leave the folder or break the ZIP', () => {
    const names = zipNames(['../../etc/passwd', '..\\..\\win.ini', 'C:\\Windows\\x.mp4', 'a/b.mp4', '.hidden', 'x\u0000y.mp4', 'same.mp4', 'same.mp4', 'e'.repeat(300) + '.mp4'])
    for (const n of names) { expect(n).not.toMatch(/[\\/:*?"<>|]/); expect(n.startsWith('.')).toBe(false); expect(n.length).toBeLessThanOrEqual(130); expect(n).not.toContain('\u0000') }
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length)
  })
  it('a hostile CSV never throws, never keeps control or direction characters, and cannot inject a token', () => {
    const hostile = ["=cmd|' /C calc'!A0,+1+1,@SUM(1),-2+3", '\u202Egpj.exe,{{email}},\u0000,\u200B', '"""",",",\r\n\r', 'a'.repeat(5000)]
    for (let i = 0; i < 50; i++) {
      const text = 'name,b,c,d\n' + Array.from({ length: 6 }, () => hostile[Math.floor(Math.random() * hostile.length)]).join('\n')
      const p = parseCsv(text)
      expect(Array.isArray(p.rows)).toBe(true)
    // eslint-disable-next-line no-control-regex
      for (const row of p.rows) for (const cell of row) { expect(cell.length).toBeLessThanOrEqual(CSV_LIMITS.maxCellChars); expect(cell).not.toMatch(/[\u0000\u202E\u200B]/) }
    }
    expect(toCsv([['=1+1', '@x', '+9 9', 'ok']])).toBe("'=1+1,'@x,+9 9,ok\r\n")
  })
})
